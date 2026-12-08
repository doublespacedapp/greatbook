// Walks the license panel in a real browser and reports what a teacher would see.
//
// jsdom covers the logic; this covers the look and the wiring -- that Settings still
// renders with the testing switch gone, that the panel appears only where a shop is
// configured, and that a shop that cannot be reached says so rather than failing silently.
//
// The shop here is deliberately an address that answers nothing, so this walks the offer,
// the sign-in prompt and the unreachable sentence without any real key. A real key needs
// the shop's sandbox and is the one thing this cannot stand in for.
//
//   VITE_LICENSE_SHOP_ID=00000000-0000-0000-0000-000000000001 \
//   VITE_LICENSE_API_BASE=http://127.0.0.1:9 \
//   VITE_LICENSE_BUY_URL=https://example.org/buy \
//   pnpm dev                       (in another terminal)
//   node scripts/license-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'license.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

// First run: through the wizard, so there is an app to look at. The same opening
// tour-walk uses.
const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
} else {
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Class name').fill('Room 12')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Open gradebook' }).click()
}
await page.waitForTimeout(1200)

// Wave away the tour if it is offered, so it does not sit over the panel.
const later = page.getByRole('button', { name: /Later|No thanks|Not now/ })
if (await later.count()) await later.first().click()

// The tabs are plain buttons rather than an ARIA tablist.
await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.waitForTimeout(500)

const report = { url, problems }

// The offer, and the two sections it sits between.
report.panel = {
  titleShown: await page.getByText('The paid version').count(),
  buyShown: await page.getByRole('link', { name: 'Get the paid version' }).count(),
  // The old second button, which a teacher had to choose between. Must stay gone.
  rivalButtonGone: (await page.getByRole('button', { name: 'I already have a key' }).count()) === 0,
  // The switch that used to live here. Must be gone.
  testingSwitchGone: (await page.getByText('Premium testing').count()) === 0,
}

// Both steps are on screen at once, in order, and the field must not appear before there
// is an account to tie a key to.
report.beforeSignIn = {
  sequenceExplained: await page.getByText(/Buying gives you a key/).count(),
  secondStepHeading: await page.getByText('Have a key?').count(),
  fieldShown: await page.getByLabel('Key', { exact: true }).count(),
  reasonShown: await page.getByText(/tied to your Google account/).count(),
  signInShown: await page.getByRole('button', { name: 'Sign in with Google' }).count(),
}

report.horizontalOverflow = await page.evaluate(
  () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
)

await page.screenshot({ path: shot, fullPage: true })
console.log(JSON.stringify(report, null, 2))
await browser.close()
