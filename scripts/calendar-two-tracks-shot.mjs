// The week split into a room track and an away track, on the sample class.
//
//   pnpm dev                                  (in another terminal)
//   node scripts/calendar-two-tracks-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/two-tracks'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(900)
await page.screenshot({ path: join(outDir, '01-week.png') })

// The day view uses the same two tracks, and has the room to show what the week truncates.
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(500)
// Back to a school day: today may be a weekend, which draws nothing.
for (let i = 0; i < 3; i += 1) {
  if ((await page.getByText('Not a school day').count()) === 0) break
  await page
    .getByRole('button', { name: 'Back', exact: true })
    .click()
    .catch(() => {})
  await page
    .locator('button')
    .first()
    .click()
    .catch(() => {})
  await page.waitForTimeout(400)
}
await page.waitForTimeout(700)
await page.screenshot({ path: join(outDir, '02-day.png') })

// What is actually on screen, so an empty week can be told from a broken one.
const seen = await page.evaluate(() => {
  const text = (el) => (el.textContent ?? '').trim()
  return {
    headings: [...document.querySelectorAll('[data-sandbox] span')]
      .map(text)
      .filter((t) => t === 'In the room' || t === 'Away').length,
    blocks: [...document.querySelectorAll('[data-sandbox] button')].filter((b) =>
      /Math|Reading|Recess|Lunch|Art|Speech/.test(text(b)),
    ).length,
  }
})
console.log(JSON.stringify(seen))
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
