// Walks Google Drive keeping in the browser app, against a Google, a token service and a
// Drive that live in this script, and reports what a teacher would see at each step.
//
// jsdom covers the rules; this covers what only a browser has: the page leaving for
// Google's sign-in and coming back with a code, the screen before editing, the banner, a
// relaunch that needs no sign-in because the refresh token was kept, and a token lapsing
// in the middle of a session being refreshed on the next beat with no click.
//
// Google's sign-in page is a redirect straight back with a code. The token service is a
// route that issues numbered tokens, keeps the refresh tokens it issued, and answers
// invalid_grant for one it has withdrawn. Drive is a file in memory with a revision that
// moves on every upload, and it refuses any token it did not hand out or has since
// withdrawn.
//
// config.ts names the deployed token service, so the module Vite serves is rewritten on
// its way to the page to point at the routed one instead. The app reads a constant; only
// this walk sees anything else.
//
//   pnpm vite --port 5199 --strictPort       (in another terminal)
//   node scripts/drive-sync-walk.mjs [url] [screenshot-prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5199/'
const shots = process.argv[3] ?? 'drive-sync-walk'

const SERVICE = 'https://tokens.test'
const FILE_ID = 'walk-file-1'
const drive = {
  text: '',
  revision: 0,
  uploads: [],
  valid: new Set(),
  refreshValid: new Set(),
  issued: 0,
  exchanges: [],
  signIns: 0,
  asked: [],
  configRewritten: 0,
}
const meta = () => ({
  id: FILE_ID,
  name: 'Walk.greatbook.json',
  headRevisionId: drive.revision === 0 ? '' : `rev-${String(drive.revision)}`,
  size: String(drive.text.length),
  trashed: false,
  modifiedTime: new Date(Date.UTC(2026, 9, 16, 9, drive.revision)).toISOString(),
  appProperties: { app: 'greatbook' },
})

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
const problems = []
const report = { url, problems }

// The app's config, with the token service pointed at the routed one.
await context.route('**/src/premium/config.ts*', async (route) => {
  const response = await route.fetch()
  const body = await response.text()
  const rewritten = body.replace(
    /(function tokenServiceUrl\(\)\s*\{\s*return\s*)(['"])[^'"]*\2/,
    `$1"${SERVICE}"`,
  )
  if (rewritten === body)
    problems.push('config.ts was served but tokenServiceUrl was not rewritten')
  else drive.configRewritten += 1
  return route.fulfill({ response, body: rewritten })
})

// Google's sign-in page: straight back to the app with a code, the way a teacher who is
// already signed in to Google and has consented before comes back.
await context.route('https://accounts.google.com/o/oauth2/v2/auth*', (route) => {
  const asked = new URL(route.request().url()).searchParams
  drive.signIns += 1
  const back = new URL(asked.get('redirect_uri') ?? url)
  back.searchParams.set('code', 'walk-code')
  back.searchParams.set('state', asked.get('state') ?? '')
  return route.fulfill({ status: 302, headers: { location: back.href } })
})

// The token service: numbered access tokens, remembered refresh tokens.
await context.route(`${SERVICE}/token`, (route) => {
  const request = route.request()
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
  }
  if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  const json = (status, body) =>
    route.fulfill({
      status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const sent = new URLSearchParams(request.postData() ?? '')
  const grant = sent.get('grant_type')
  drive.exchanges.push(grant)
  const issue = (refresh) => {
    drive.issued += 1
    const token = `token-${String(drive.issued)}`
    drive.valid.add(token)
    const answer = { access_token: token, expires_in: 3600 }
    if (refresh) {
      const refreshToken = `refresh-${String(drive.issued)}`
      drive.refreshValid.add(refreshToken)
      answer.refresh_token = refreshToken
    }
    return json(200, answer)
  }
  if (grant === 'refresh_token') {
    return drive.refreshValid.has(sent.get('refresh_token'))
      ? issue(false)
      : json(400, { error: 'invalid_grant' })
  }
  if (grant === 'authorization_code') {
    if (
      sent.get('code') !== 'walk-code' ||
      !sent.get('code_verifier') ||
      !sent.get('redirect_uri')
    ) {
      return json(400, { error: 'invalid_grant' })
    }
    return issue(true)
  }
  return json(400, { error: 'unsupported_grant_type' })
})
// The shop is never asked: the license below was confirmed a moment ago.
await context.route('https://api.polar.sh/**', (route) => route.abort())
await context.route('https://www.googleapis.com/**', async (route) => {
  const request = route.request()
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  }
  if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  const auth = request.headers()['authorization'] ?? ''
  const token = auth.replace('Bearer ', '')
  const at = new URL(request.url())
  drive.asked.push(
    `${request.method()} ${at.pathname}${at.search.includes('alt=media') ? ' media' : ''}`,
  )
  if (!drive.valid.has(token)) {
    return route.fulfill({ status: 401, headers: cors, body: '{"error":"unauthorized"}' })
  }
  const json = (body) =>
    route.fulfill({
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  if (at.pathname === '/drive/v3/files' && request.method() === 'GET')
    return json({ files: [meta()] })
  if (at.pathname === `/drive/v3/files/${FILE_ID}` && at.searchParams.get('alt') === 'media') {
    return route.fulfill({ headers: cors, body: drive.text })
  }
  if (at.pathname === `/drive/v3/files/${FILE_ID}` && request.method() === 'GET') {
    return json(at.searchParams.get('fields') === 'parents' ? {} : meta())
  }
  // A rename, which renaming the gradebook in Settings does to the file too.
  if (at.pathname === `/drive/v3/files/${FILE_ID}` && request.method() === 'PATCH') {
    return json(meta())
  }
  // Every revision the file has had, which the app asks for to tell whether one it has not
  // seen came from another computer. Only the current text is kept here, so an old
  // revision reads back as that.
  if (at.pathname === `/drive/v3/files/${FILE_ID}/revisions`) {
    return json({
      revisions: Array.from({ length: drive.revision }, (_, i) => ({ id: `rev-${String(i + 1)}` })),
    })
  }
  if (at.pathname.startsWith(`/drive/v3/files/${FILE_ID}/revisions/`)) {
    return route.fulfill({ headers: cors, body: drive.text })
  }
  if (at.pathname === `/upload/drive/v3/files/${FILE_ID}` && request.method() === 'PATCH') {
    // Seconds, the way an upload over a school's network is, so that closing the page
    // lands while one is on its way.
    await new Promise((resolve) => setTimeout(resolve, 2000))
    drive.text = request.postData() ?? ''
    drive.revision += 1
    drive.uploads.push(Date.now())
    return json(meta())
  }
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})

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
page.on('response', (r) => {
  if (r.status() === 404) problems.push(`404: ${r.url()}`)
})
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('401')) problems.push(`console error: ${m.text()}`)
})

// A check that lands while the page is on its way to Google and back is not an answer.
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
const shellUp = async () =>
  (await page.getByRole('button', { name: 'Settings', exact: true }).count()) > 0

// A gradebook of this teacher's own, through the wizard, so there is something kept.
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

// The Drive copy this browser remembers, as a teacher who turned it on yesterday has,
// and no refresh token kept: the first launch after this change, or after a sign-out.
await page.evaluate((fileId) => {
  localStorage.setItem(
    'greatbook-drive-file',
    JSON.stringify({ fileId, name: 'Walk.greatbook.json' }),
  )
  localStorage.removeItem('greatbook-google-refresh')
  sessionStorage.clear()
}, FILE_ID)

// 1. A launch with nothing to refresh from: the screen before editing, and nothing left
// the page for Google on its own.
await page.reload({ waitUntil: 'domcontentloaded' })
report.launch = {
  gateShown: await waitFor('the screen before editing', gateUp),
  signInsBeforeClick: drive.signIns,
  configRewritten: drive.configRewritten > 0,
}
await page.screenshot({ path: `${shots}-1-gate.png` })

// The click leaves for Google and comes straight back with a code; the sign-in finishes on
// the way in, and the copy is brought in with no further click.
await page.getByRole('button', { name: 'Bring in my Google Drive copy' }).click()
report.broughtIn = {
  gateGone: await waitFor('the screen to go', async () => !(await gateUp()), 30000),
  seededDrive: await waitFor('the copy to reach Drive', async () => drive.text.length > 0),
  signIns: drive.signIns,
  exchanges: [...drive.exchanges],
  codeLeftInAddress: page.url().includes('code='),
}

// Past the tour, if it is offered.
const notNow = page.getByRole('button', { name: /Not now|No thanks/ })
if (await notNow.count()) await notNow.first().click()

// 2. A relaunch: the refresh token was kept, so no screen and no sign-in, and Drive is
// read on the way in.
const requestsBeforeRelaunch = drive.asked.length
const exchangesBeforeRelaunch = drive.exchanges.length
const signInsBeforeRelaunch = drive.signIns
await page.reload({ waitUntil: 'domcontentloaded' })
report.relaunch = {
  shellShown: await waitFor('the app after a relaunch', shellUp, 30000),
  gateShown: await gateUp(),
  signIns: drive.signIns - signInsBeforeRelaunch,
  refreshedAtStartup: drive.exchanges.slice(exchangesBeforeRelaunch),
  driveReadAtStartup: await waitFor('a Drive read at startup', async () =>
    drive.asked.slice(requestsBeforeRelaunch).some((one) => one.startsWith('GET')),
  ),
}
await page.screenshot({ path: `${shots}-2-relaunch.png` })
if (await notNow.count()) await notNow.first().click()

// 3. An edit reaches Drive within seconds, not minutes.
const rename = async (name) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.waitForTimeout(400)
  const box = page.getByLabel('Gradebook name')
  await box.fill(name)
  await page.getByRole('button', { name: 'Rename' }).first().click()
}
const beforeEdit = drive.uploads.length
const editedAt = Date.now()
await rename('Walk One')
await waitFor('the rename to reach Drive', async () => drive.text.includes('Walk One'), 20000)
report.edit = {
  uploadsForOneEdit: drive.uploads.length - beforeEdit,
  secondsToReachDrive:
    drive.uploads.length > beforeEdit ? (drive.uploads.at(-1) - editedAt) / 1000 : null,
}

// Nothing changed, so nothing more is sent however long the app is left.
const settled = drive.uploads.length
await page.waitForTimeout(35000)
report.idle = { uploadsWhileIdle: drive.uploads.length - settled }

// 4. The other computer re-sends what Drive already holds, which used to leave this one
// unable to write anything for the rest of the day.
drive.revision += 1
await rename('Walk Two')
report.afterResend = {
  reachedDrive: await waitFor(
    'an edit after a re-send to reach Drive',
    async () => drive.text.includes('Walk Two'),
    45000,
  ),
}

// 5. The access token stops being accepted mid-session. The refresh token is still good,
// so the next beat gets a new one and the edit goes through with nobody clicking.
drive.valid.clear()
const exchangesBeforeLapse = drive.exchanges.length
const signInsBeforeLapse = drive.signIns
await rename('Walk Three')
report.lapse = {
  reachedDriveWithoutAClick: await waitFor(
    'the edit to reach Drive after the lapse',
    async () => drive.text.includes('Walk Three'),
    90000,
  ),
  refreshed: drive.exchanges.slice(exchangesBeforeLapse),
  signIns: drive.signIns - signInsBeforeLapse,
  bannerGone: await waitFor(
    'the banner to go',
    async () => (await page.getByRole('alert').count()) === 0,
    20000,
  ),
}
await page.screenshot({ path: `${shots}-3-after-lapse.png` })

// 6. Leaving with a change not sent yet asks first.
const uploadsBeforeLeaving = drive.uploads.length
await rename('Walk Four')
// Until the rename has finished -- the button is busy while the file in Drive is renamed,
// and the gradebook takes the name after that -- and before the upload has landed.
await waitFor(
  'the rename to finish',
  async () =>
    // The button says Rename only while the box holds a name the gradebook does not have.
    (await page.getByRole('button', { name: 'Rename' }).count()) === 0,
)
// The app's own answer first, asked directly: whether its handler holds the page. The
// browser's dialog on top of it depends on rules of its own about when to show one.
const held = await page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
})
let asked = false
page.on('dialog', async (dialog) => {
  if (dialog.type() === 'beforeunload') asked = true
  await dialog.dismiss()
})
await page.close({ runBeforeUnload: true })
await new Promise((resolve) => setTimeout(resolve, 1000))
report.leaving = {
  pageHeldWithWorkUnsent: held,
  browserAsked: asked,
  stillUnsentAtClose: drive.uploads.length === uploadsBeforeLeaving,
}

// One sign-in in the whole walk, and every other token from the refresh token.
report.signIns = drive.signIns
report.exchanges = drive.exchanges
report.driveRequests = drive.asked.length
console.log(JSON.stringify(report, null, 2))
await browser.close()
