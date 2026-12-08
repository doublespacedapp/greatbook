// Opens the app on the sample class, goes to Data, and saves a screenshot of every source in
// both scopes at each width. Needs a dev server or a preview running.
//
//   node scripts/trends-shot.mjs [url] [outDir] [widths, comma separated]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
const widths = (process.argv[4] ?? '1366,1024').split(',').map(Number)
mkdirSync(outDir, { recursive: true })

const sources = ['Grades', 'Benchmarks', 'Behaviors', 'Time']
const scopes = ['Whole class', 'One student']

const browser = await chromium.launch()
// Tall, so a source's cards are all on the one shot without scrolling its inner pane.
const page = await browser.newPage({ viewport: { width: widths[0], height: 1700 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

// Not networkidle: the dev server's socket never idles.
await page.goto(url, { waitUntil: 'domcontentloaded' })

const sample = page.getByRole('button', { name: /sample/i }).first()
await sample.waitFor({ timeout: 30_000 })
await sample.click()
const notNow = page.getByRole('button', { name: 'Not now' })
if (await notNow.isVisible({ timeout: 3000 }).catch(() => false)) await notNow.click()

await page.getByRole('button', { name: 'Data', exact: true }).first().click()
// The tab's view is a lazy chunk, so wait for something it draws rather than for a while.
await page.getByRole('tab', { name: 'Grades', exact: true }).first().waitFor({ timeout: 30_000 })

// The first child on the roster with something on the card, so the shot is not an empty state.
async function pickChildWith(heading) {
  const picker = page.getByRole('combobox', { name: 'Student' })
  if (!(await picker.isVisible().catch(() => false))) return
  await picker.click()
  const names = await page.getByRole('option').allTextContents()
  await page.keyboard.press('Escape')
  for (const name of names) {
    await picker.click()
    await page.getByRole('option', { name, exact: true }).click()
    const rows = await page
      .locator('section', { has: page.getByRole('heading', { name: heading }) })
      .getByRole('listitem')
      .count()
    if (rows > 0) return name
  }
}

for (const width of widths) {
  await page.setViewportSize({ width, height: 1700 })
  for (const source of sources) {
    const tab = page.getByRole('tab', { name: source, exact: true }).first()
    if (!(await tab.isVisible().catch(() => false))) {
      console.log(`no ${source} source on this class`)
      continue
    }
    await tab.click()
    for (const scope of scopes) {
      const mode = page.getByRole('tab', { name: scope }).first()
      if (!(await mode.isVisible().catch(() => false))) continue
      await mode.click()
      if (source === 'Time' && scope === 'One student') await pickChildWith(/^Teaching missed/)
      await page.waitForTimeout(400)
      const name = `${source}-${scope.replace(' ', '-')}-${String(width)}`.toLowerCase()
      await page.screenshot({ path: join(outDir, `${name}.png`) })
      console.log(`shot ${name}`)
    }
  }
}

console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
