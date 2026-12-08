// Opens the app on the sample class, goes to Trends, switches to the Time source, and saves
// a screenshot of each scope at several widths. Needs `pnpm dev` running.
//
//   node scripts/trends-time-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const widths = [1920, 1440, 1366, 1180, 1024]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: widths[0], height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByRole('button', { name: /sample|example/i }).first()
if (await sample.isVisible().catch(() => false)) {
  await sample.click()
  await page.waitForTimeout(1200)
}

await page.getByRole('button', { name: 'Trends', exact: true }).first().click()
await page.waitForTimeout(500)
const time = page.getByRole('tab', { name: 'Time', exact: true }).first()
if (!(await time.isVisible().catch(() => false))) {
  console.log('no Time source -- is scheduleMode on for this class?')
  await page.screenshot({ path: join(outDir, 'trends-app.png') })
  await browser.close()
  process.exit(1)
}
await time.click()
await page.waitForTimeout(500)

for (const width of widths) {
  await page.setViewportSize({ width, height: 900 })
  await page.waitForTimeout(300)

  await page.getByRole('tab', { name: 'Whole class' }).first().click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(outDir, `time-class-${String(width)}.png`) })

  await page.getByRole('tab', { name: 'One student' }).first().click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(outDir, `time-student-${String(width)}.png`) })
  console.log(`shot ${String(width)}`)
}

// What the cards actually drew, so a green suite and an empty screen cannot be confused.
const seen = await page.evaluate(() => ({
  cards: document.querySelectorAll('section').length,
  bars: document.querySelectorAll('li').length,
  weekRows: [...document.querySelectorAll('span')].filter((s) =>
    s.textContent?.startsWith('Week of'),
  ).length,
  verdicts: [...document.querySelectorAll('span,p')]
    .map((s) => s.textContent ?? '')
    .filter((t) => /met \d+ of \d+ full weeks?/.test(t)).length,
}))
console.log(JSON.stringify(seen))
console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)

await browser.close()
