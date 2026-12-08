// Checks the deployed token service and the registered redirect against the real Google,
// from the app's own sign-in button, as far as a script can go without a person's Google
// password.
//
// Three things only a live run can show: that the sign-in the app builds lands on Google's
// sign-in page rather than on a redirect_uri_mismatch error, that the app's origin reaches
// the worker through CORS and the worker reaches Google with the web client's secret, and
// that a code Google refuses is reported by the app rather than crashing it.
//
//   pnpm vite --host 127.0.0.1 --port 5173 --strictPort   (in another terminal)
//   node scripts/token-service-live-check.mjs [url] [screenshot-prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shots = process.argv[3] ?? 'token-service-live'
const WORKER = 'https://greatbook-token-service.playniteachievements-workshop-worker.workers.dev'
const WEB_CLIENT = '396124150628-b69gu0donpjmbrakvcq7cdcj5r17nr2b.apps.googleusercontent.com'

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
const problems = []
const report = { url, problems }

await context.route('https://api.polar.sh/**', (route) => route.abort())

const now = Date.now()
await context.addInitScript(
  ({ now }) => {
    if (localStorage.getItem('greatbook-premium') === null) {
      localStorage.setItem(
        'greatbook-premium',
        JSON.stringify({
          state: {
            premium: {
              kind: 'licensed',
              entitlement: {
                v: 1,
                key: 'WALK-KEY-0001',
                activationId: 'walk-activation',
                boundTo: { sub: 'not-bound', email: '' },
                activatedAt: now,
                confirmedAt: now,
              },
            },
          },
          version: 2,
        }),
      )
    }
    if (localStorage.getItem('greatbook-ui') === null) {
      localStorage.setItem(
        'greatbook-ui',
        JSON.stringify({ state: { carriedOnWithoutAFile: true }, version: 0 }),
      )
    }
  },
  { now },
)

const page = await context.newPage()
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const waitFor = async (what, check, ms = 15000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      if (await check()) return true
    } catch {
      // The page is between documents.
    }
    await page.waitForTimeout(250)
  }
  problems.push(`timed out waiting for: ${what}`)
  return false
}
const gateUp = async () => (await page.getByText('has not been brought in yet').count()) > 0

// A gradebook through the wizard, then the Drive copy this browser remembers.
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
const start = page.getByRole('button', { name: 'Start a new gradebook' })
if (await start.count()) {
  await start.click()
  for (let step = 0; step < 6; step += 1) {
    await page.waitForTimeout(600)
    const box = page.getByLabel('Class name')
    if (await box.count()) await box.fill('Room 12')
    const go = page.getByRole('button', { name: /^(Next|Open gradebook)$/ })
    if (!(await go.count())) break
    await go.first().click()
  }
  await page.waitForTimeout(1200)
}
await page.evaluate(() => {
  localStorage.setItem(
    'greatbook-drive-file',
    JSON.stringify({ fileId: 'live-check-file', name: 'Live.greatbook.json' }),
  )
  localStorage.removeItem('greatbook-google-refresh')
  sessionStorage.clear()
})
await page.reload({ waitUntil: 'domcontentloaded' })
report.gateShown = await waitFor('the screen before editing', gateUp)
await page.screenshot({ path: `${shots}-1-gate.png` })

// 1. The app's own button leaves for Google. What Google shows is the verdict on the
// redirect address and the client: its sign-in page, or an error page.
await page.getByRole('button', { name: 'Bring in my Google Drive copy' }).click()
const leftForGoogle = await waitFor(
  'the page to reach Google',
  async () => page.url().startsWith('https://accounts.google.com/'),
  20000,
)
await page.waitForTimeout(2500)
const googleText = leftForGoogle ? await page.evaluate(() => document.body.innerText) : ''
const authorize = new URL(
  await page.evaluate(() => {
    const first = performance.getEntriesByType('navigation')[0]
    return first?.name ?? location.href
  }),
)
report.signIn = {
  leftForGoogle,
  landedOn: page.url().slice(0, 80),
  redirectMismatch: /redirect_uri_mismatch/i.test(googleText),
  error400: /Error 400/i.test(googleText),
  signInPage: /Sign in|Choose an account|Use your Google Account/i.test(googleText),
  accessBlocked: /Access blocked|has not completed the Google verification/i.test(googleText),
  asked: Object.fromEntries(
    ['client_id', 'redirect_uri', 'access_type', 'prompt', 'code_challenge_method', 'scope'].map(
      (key) => [key, authorize.searchParams.get(key)],
    ),
  ),
}
await page.screenshot({ path: `${shots}-2-google.png` })
if (!leftForGoogle) problems.push('the sign-in button did not reach Google')
if (report.signIn.redirectMismatch) problems.push('Google reports redirect_uri_mismatch')
if (report.signIn.accessBlocked) problems.push('Google blocks the app: consent screen')

// 2. From the app's origin, through the worker, to Google. A code Google never issued
// must come back as Google's own refusal, which is only possible when the origin passed
// CORS and the worker sent the web client's secret.
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
const pending = await page.evaluate(() => sessionStorage.getItem('greatbook-google-pending'))
const askWorker = (body) =>
  page.evaluate(
    async ({ worker, body }) => {
      const answer = await fetch(`${worker}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      })
      return { status: answer.status, body: await answer.json() }
    },
    { worker: WORKER, body },
  )
report.worker = {
  exchange: await askWorker(
    new URLSearchParams({
      client_id: WEB_CLIENT,
      grant_type: 'authorization_code',
      code: 'not-a-real-code',
      code_verifier: 'not-a-real-verifier',
      redirect_uri: url,
    }).toString(),
  ),
  refresh: await askWorker(
    new URLSearchParams({
      client_id: WEB_CLIENT,
      grant_type: 'refresh_token',
      refresh_token: 'not-a-real-token',
    }).toString(),
  ),
}
for (const [name, answer] of Object.entries(report.worker)) {
  if (answer.body?.error !== 'invalid_grant')
    problems.push(`${name} through the worker did not reach Google: ${JSON.stringify(answer)}`)
}

// 3. Coming back with a code Google refuses: the sign-in is reported, the screen before
// editing returns, and nothing crashes.
const state = pending === null ? '' : JSON.parse(pending).state
const back = new URL(url)
back.searchParams.set('code', 'not-a-real-code')
back.searchParams.set('state', state)
await page.goto(back.href, { waitUntil: 'domcontentloaded' })
report.refusedCode = {
  pendingWasKept: pending !== null,
  gateBack: await waitFor('the screen before editing after a refused code', gateUp, 20000),
  codeLeftInAddress: page.url().includes('code='),
  said: await page.evaluate(
    () => document.body.innerText.match(/[^\n]*(sign|Google)[^\n]*/i)?.[0] ?? '',
  ),
}
await page.screenshot({ path: `${shots}-3-refused.png` })

await browser.close()
console.log(JSON.stringify(report, null, 2))
