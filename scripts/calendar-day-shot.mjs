// The Day view, on the sample class, at a date that has something on it.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-day-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/day'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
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
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(700)
await page.screenshot({ path: join(outDir, '01-day.png') })

// What the day is actually made of, so a broken-looking screen can be told from an empty one.
const seen = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('[data-sandbox] button')]
  return {
    blocks: buttons.filter((b) => /AM|PM/.test(b.textContent ?? '')).length,
    axis: [...document.querySelectorAll('[data-sandbox] [class*=tabular-nums]')].length,
  }
})
console.log(JSON.stringify(seen))
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
