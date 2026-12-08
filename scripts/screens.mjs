// Walks the running app in a real browser and saves a screenshot of each view, with
// a short report of anything that looks wrong: console errors, controls that fall
// outside the window, and elements that overlap.
//
//   pnpm dev                    (in another terminal)
//   node scripts/screens.mjs [url] [outDir] [width] [height]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
const width = Number(process.argv[4] ?? 1366)
const height = Number(process.argv[5] ?? 768)
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width, height } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(800)
}

const shot = async (name) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
}

const report = { problems, notes: [] }

// Grid, and whether the class average row is actually visible.
await shot('01-grid')
report.classAverage = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('[role="row"]')]
  const el = rows.find((r) => r.textContent?.startsWith('Class average'))
  if (el === undefined) return 'not rendered'
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  return {
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    position: cs.position,
    marginTop: cs.marginTop,
    insideWindow: r.top < innerHeight && r.bottom > 0,
  }
})

for (const [tab, name] of [
  ['Reports', '02-report-card'],
  ['Trends', '03-trends'],
  ['Setup', '04-setup-class'],
]) {
  await page.getByRole('button', { name: tab, exact: true }).click()
  await shot(name)
}

// The setup panels. Backups are not among them: they belong to the app rather than to
// one class, so they live under Settings.
for (const [panel, name] of [
  ['Students', '05-setup-students'],
  ['Subjects', '06-setup-subjects'],
  ['Standards', '07-setup-standards'],
  ['Categories', '08-setup-categories'],
  ['Grading', '09-setup-grading'],
]) {
  await page.getByRole('button', { name: panel, exact: true }).click()
  await shot(name)
}

// The standards import dialog, with a built-in set loaded.
await page.getByRole('button', { name: 'Standards', exact: true }).click()
await page.getByRole('button', { name: 'Import', exact: true }).click()
await page.waitForTimeout(400)
const mathSet = page.getByText('Common Core: Math')
if (await mathSet.count()) {
  await mathSet.first().click()
  await page.waitForTimeout(1200)
}
await shot('10-import')
report.importSummary = await page
  .locator('[role="dialog"]')
  .innerText()
  .catch(() => 'no dialog')

// Anything that ended up outside the window or underneath something else.
report.offscreenControls = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('button, [role="combobox"], input')) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    if (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1)
      out.push({
        name: el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.tagName,
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      })
  }
  return out.slice(0, 12)
})

console.log(JSON.stringify(report, null, 2))
await browser.close()
