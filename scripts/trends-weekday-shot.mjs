// Opens the app on the sample class, goes to Trends and the Behaviors source, and saves a
// screenshot of the day-of-the-week card beside the time-of-day card, with the hover open,
// in both scopes and at several widths. Needs `pnpm dev` running.
//
// Three things here a green suite cannot see: whether the two cards sit level and read as a
// pair, whether the hover card fits its width with five names in it, and whether a weekday
// with nothing on it is still pointable.
//
//   node scripts/trends-weekday-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const widths = [1920, 1440, 1180, 1024]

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
await page.getByRole('tab', { name: 'Behaviors', exact: true }).first().click()
await page.waitForTimeout(500)

// The whole year, so the bars have every Monday in them rather than one quarter's worth.
await page.getByRole('button', { name: 'Dates' }).first().click()
await page.getByRole('radio', { name: 'All dates' }).first().click()
await page.waitForTimeout(400)

async function shoot(label, width) {
  await page.setViewportSize({ width, height: 900 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(outDir, `weekday-${label}-${String(width)}.png`) })

  // The hover on a day that has something, then on the Friday that has nothing: the second
  // is the one that proves the track catches the pointer where there is no bar.
  for (const day of ['Monday', 'Friday']) {
    const bar = page.getByRole('img', { name: new RegExp(`^${day}: `) }).first()
    await bar.hover()
    await page.waitForTimeout(400)
    await page.screenshot({
      path: join(outDir, `weekday-${label}-${day.toLowerCase()}-${String(width)}.png`),
    })
  }
}

for (const width of widths) {
  await page.getByRole('tab', { name: 'Whole class' }).first().click()
  await page.waitForTimeout(300)
  await shoot('class', width)

  await page.getByRole('tab', { name: 'One student' }).first().click()
  await page.waitForTimeout(300)
  await page.getByRole('combobox', { name: 'Student' }).first().click()
  await page.getByRole('option', { name: 'Okafor, Maya' }).first().click()
  await page.waitForTimeout(300)
  await shoot('student', width)
  console.log(`shot ${String(width)}`)
}

// What the card actually drew, so a green suite and an empty chart cannot be confused.
const seen = await page.evaluate(() => {
  const days = [...document.querySelectorAll('[role="img"]')]
    .map((el) => el.getAttribute('aria-label') ?? '')
    .filter((label) => /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day: /.test(label))
  return { days, cards: document.querySelectorAll('section').length }
})
console.log(JSON.stringify(seen, null, 2))
console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)

await browser.close()
