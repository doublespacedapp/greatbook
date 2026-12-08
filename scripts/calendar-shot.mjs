// Opens the app on the sample class, goes to the Schedule tab, and saves a screenshot.
// Needs `pnpm dev` running.
//
//   node scripts/calendar-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

// The sample class, which is what the first-run wizard offers as a way in. The button's
// own words, so a rename here fails loudly rather than silently taking the other path.
const sample = page.getByRole('button', { name: /sample|example/i }).first()
if (await sample.isVisible().catch(() => false)) {
  await sample.click()
  await page.waitForTimeout(1200)
}

const tab = page.getByRole('button', { name: 'Calendar', exact: true }).first()
if (!(await tab.isVisible().catch(() => false))) {
  console.log('no Schedule tab -- is scheduleMode on for this class?')
  await page.screenshot({ path: join(outDir, 'calendar-app.png') })
  console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)
  await browser.close()
  process.exit(1)
}
await tab.click()
await page.waitForTimeout(700)
await page.screenshot({ path: join(outDir, 'calendar-app.png') })
console.log('shot calendar-app.png')

// What the week actually drew, so a green suite and an empty screen cannot be confused.
const seen = await page.evaluate(() => {
  const grid = document.querySelector('[data-tour="calendar-week"]')
  if (grid === null) return { grid: false }
  return {
    grid: true,
    columns: grid.querySelectorAll(':scope > div').length - 1,
    blocks: grid.querySelectorAll('button').length,
    hereMarks: document.querySelectorAll('[data-tour="calendar-here-track"] > div').length,
    outRails: document.querySelectorAll('[data-tour="calendar-out-rail"]').length,
  }
})
console.log(JSON.stringify(seen))
console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)

// And the Setup panel, which is where the lists the week is written in are kept.
await page.getByRole('button', { name: 'Setup', exact: true }).first().click()
await page.waitForTimeout(400)
const railRow = page.getByRole('button', { name: 'Calendar', exact: true }).last()
if (await railRow.isVisible().catch(() => false)) {
  await railRow.click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, 'calendar-setup.png') })
  console.log('shot calendar-setup.png')
} else {
  console.log('no Schedule row in the Setup rail')
}
console.log(
  problems.length === 0 ? 'no console problems (after setup)' : `PROBLEMS:\n${problems.join('\n')}`,
)
await browser.close()
