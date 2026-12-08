// Scrolls the week and looks at the sticky day headings.
//
// A sticky row is easy to get almost right: it sticks, but to the wrong edge, and the strip
// it leaves above it shows the day scrolling past behind the headings. That reads as the
// headings floating, and no test that does not scroll can see it.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-scroll-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/scroll'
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
await page.screenshot({ path: join(outDir, '01-top.png') })

const measure = async () =>
  page.evaluate(() => {
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    const head = document.querySelector('[data-sandbox] [aria-label^="Mark "]')
    if (grid === null || head === null) return null
    const g = grid.getBoundingClientRect()
    const h = head.getBoundingClientRect()
    // Anything drawn in the strip between the top of the scrollport and the heading is a
    // block showing through a gap the heading was meant to cover.
    const through = [
      ...document.querySelectorAll('[data-sandbox] [data-tour="calendar-week"] button'),
    ]
      .filter((b) => b.getAttribute('aria-label')?.startsWith('Mark ') !== true)
      .filter((b) => {
        const r = b.getBoundingClientRect()
        return r.top < h.top - 1 && r.bottom > g.top + 1 && r.height > 4
      })
      .map((b) => (b.textContent ?? '').slice(0, 20))
    return { gap: Math.round(h.top - g.top), scrolled: Math.round(grid.scrollTop), through }
  })

console.log(`at the top: ${JSON.stringify(await measure())}`)
await page.evaluate(() => {
  const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
  if (grid !== null) grid.scrollTop = 220
})
await page.waitForTimeout(400)
await page.screenshot({ path: join(outDir, '02-scrolled.png') })
const after = await measure()
console.log(`scrolled:   ${JSON.stringify(after)}`)

if (after === null) problems.push('no week grid or no day heading to measure')
else {
  if (after.gap !== 0) problems.push(`the heading sits ${String(after.gap)}px below the scrollport`)
  for (const one of after.through) problems.push(`a block shows above the heading: ${one}`)
}

// And the day, which scrolls further at its own scale: its lane headings have to stay put
// too, or a teacher who has scrolled to the afternoon has three unnamed columns.
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(600)
const dayHead = await page.evaluate(() => {
  const lane = [...document.querySelectorAll('[data-sandbox] span')].find(
    (s) => s.textContent === 'Out of class',
  )
  const pane = lane?.closest('.overflow-y-auto')
  if (lane === undefined || pane === null || pane === undefined) return null
  pane.scrollTop = 400
  return { scrolled: Math.round(pane.scrollTop), top: pane.getBoundingClientRect().top }
})
await page.waitForTimeout(400)
const dayGap = await page.evaluate(() => {
  const lane = [...document.querySelectorAll('[data-sandbox] span')].find(
    (s) => s.textContent === 'Out of class',
  )
  const pane = lane?.closest('.overflow-y-auto')
  if (lane === undefined || pane === null || pane === undefined) return null
  // The sticky row, not the words inside it: the row carries its own top padding, so the
  // span sits below the edge the row is actually pinned to.
  const row = lane.parentElement
  if (row === null) return null
  return Math.round(row.getBoundingClientRect().top - pane.getBoundingClientRect().top)
})
await page.screenshot({ path: join(outDir, '03-day-scrolled.png') })
console.log(`day: ${JSON.stringify(dayHead)}, heading ${String(dayGap)}px down`)

if (dayHead === null || dayGap === null) problems.push('no day lane heading to measure')
else if (dayHead.scrolled > 0 && dayGap > 2) {
  problems.push(`the day lane heading scrolled ${String(dayGap)}px off the top`)
}

// And the hour labels down the left of each view, whose tops have to be inside their column.
//
// They are lifted by half their own height so the words straddle the line they name, and
// the first hour of the window has no line above it: lifted unclamped, "8:00 AM" was drawn
// six pixels above the column and the headings pinned over it cut it in half. Nothing that
// does not measure the label against the top of its own pane can see that.
const strayLabels = () =>
  page.evaluate(() => {
    const isHour = (el) => /^\d{1,2}:\d\d\s?(AM|PM)$/.test((el.textContent ?? '').trim())
    const labels = [
      ...document.querySelectorAll('[data-sandbox] div.absolute.tabular-nums'),
    ].filter(isHour)
    // Against its own axis column rather than against the viewport, so the measurement
    // means the same thing whether or not the pane has been scrolled: a label above the top
    // of the column it belongs to is a label under the headings pinned over it.
    return labels
      .map((el) =>
        el.offsetTop < 0
          ? `${(el.textContent ?? '').trim()} is drawn ${String(-el.offsetTop)}px above its column`
          : null,
      )
      .filter((one) => one !== null)
  })

for (const one of await strayLabels()) problems.push(one)
await page.getByRole('button', { name: 'Week', exact: true }).click()
await page.waitForTimeout(600)
for (const one of await strayLabels()) problems.push(one)

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
