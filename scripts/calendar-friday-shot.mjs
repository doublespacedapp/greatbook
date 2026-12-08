// Friday the 18th of the sample class, in both the week and the day.
//
// The assembly day, which is the one date the fixture rearranges. It is worth its own shot
// because it is where two blocks can land in one minute, and a pile of names in the same
// pixels is the failure that looks most like the app being broken.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-friday-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/friday'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)
await page.screenshot({ path: join(outDir, '01-week.png') })

// Friday the 18th on its own.
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(500)
for (let i = 0; i < 4; i += 1) {
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.waitForTimeout(250)
}
await page.waitForTimeout(500)
await page.screenshot({ path: join(outDir, '02-friday.png') })

// Nothing may sit on top of anything else: every block's box against every other's.
const piles = await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('[data-sandbox] button')]
    .filter((b) => /AM|PM/.test(b.textContent ?? '') || (b.textContent ?? '').length > 2)
    .map((b) => ({ text: (b.textContent ?? '').slice(0, 24), r: b.getBoundingClientRect() }))
    .filter((b) => b.r.width > 30 && b.r.height > 4)
  const over = []
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i].r
      const b = boxes[j].r
      // More than a couple of pixels in both directions: borders touching is not a pile.
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (w > 2 && h > 2) over.push(`${boxes[i].text} over ${boxes[j].text}`)
    }
  }
  return over
})
for (const one of piles) problems.push(`two blocks in the same pixels: ${one}`)

console.log(`overlaps: ${String(piles.length)}`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
