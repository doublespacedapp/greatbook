// Hovering a month cell's strip names the block it stands for.
//
// A strip is a silhouette: a teacher could see that the 14th had a long block in the middle
// of it and had no way to find out what it was short of opening the day. The segments are a
// few pixels wide and three tall, which is small enough that whether a pointer can actually
// land on one is a question for a browser rather than for a test.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-month-hover.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/month-hover'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await page.locator('[data-sandbox] [data-tour="tab-calendar"]').first().click()
await page.waitForTimeout(700)

// The other class on, so both strips are there to hover.
await page.locator('[data-sandbox] [data-tour="calendar-other-classes"]').first().click()
await page.waitForTimeout(400)
const other = page.locator('[role="dialog"] label').first()
if ((await other.count()) > 0) {
  await other.click()
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}

await page.getByRole('button', { name: 'Month', exact: true }).first().click()
await page.waitForTimeout(800)

// A cell with both strips on it, and the segments of each.
const cell = page.locator('[data-sandbox] [aria-label="2026-09-16"]').first()
const own = cell.locator('.h-3 > div')
const borrowed = cell.locator('[data-elsewhere] > div')
console.log(
  `segments: own ${String(await own.count())}, borrowed ${String(await borrowed.count())}`,
)

const hoverSays = async (what, target) => {
  await target.hover()
  await page.waitForTimeout(700)
  const card = page.locator('[role="tooltip"]').first()
  if ((await card.count()) === 0) {
    problems.push(`hovering ${what} said nothing`)
    return
  }
  const said = (await card.innerText()).replace(/\s+/g, ' ').trim()
  console.log(`${what}: ${JSON.stringify(said)}`)
  if (said === '') problems.push(`hovering ${what} opened an empty card`)
  // The time is what makes it an answer rather than a label.
  if (!/\d/.test(said)) problems.push(`hovering ${what} named no time: ${JSON.stringify(said)}`)
  await page.screenshot({ path: join(outDir, `${what}.png`) })
  // Off again, and waited for, before the next hover.
  //
  // Not just a move: the card opens above what it names, so the one for the lower strip
  // covers the upper strip entirely, and a hover aimed there next lands on the card. Which
  // is a fact about tooltips rather than about these strips -- but it makes the order of
  // two checks in this script decide whether the second one passes.
  await page.keyboard.press('Escape')
  await page.mouse.move(5, 5)
  await page.waitForFunction(() => document.querySelectorAll('[role="tooltip"]').length === 0, {
    timeout: 4000,
  })
}

// The borrowed one first, so a failure cannot be blamed on the card before it.
const boxes = await cell.evaluate((el) => ({
  own: [...el.querySelectorAll('.h-3 > div')].map((s) => {
    const b = s.getBoundingClientRect()
    return { w: Math.round(b.width), h: Math.round(b.height) }
  }),
  borrowed: [...el.querySelectorAll('[data-elsewhere] > div')].map((s) => {
    const b = s.getBoundingClientRect()
    return { w: Math.round(b.width), h: Math.round(b.height) }
  }),
}))
console.log(`boxes: ${JSON.stringify(boxes)}`)

if ((await borrowed.count()) > 0) await hoverSays('borrowed-block', borrowed.first())
else problems.push('no borrowed segments to hover')
if ((await own.count()) > 0) await hoverSays('own-block', own.first())
else problems.push('no own-class segments to hover')

// The widest own segment too: the first is whichever block starts earliest and may be the
// narrowest thing in the cell, and a hover that only works on a wide one is worth knowing.
const widest = await cell.evaluate((el) => {
  const segs = [...el.querySelectorAll('.h-3 > div')]
  const boxes = segs.map((s, i) => ({ i, w: s.getBoundingClientRect().width }))
  boxes.sort((a, b) => b.w - a.w)
  return boxes.map((b) => Math.round(b.w))
})
console.log(`own segment widths, widest first: ${JSON.stringify(widest)}`)

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
