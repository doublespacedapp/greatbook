// Walks the Data tab's table in a real browser for the three things jsdom cannot see:
// that the first column stays in view while the table scrolls sideways, that shading puts
// a color behind the figures, and that a summary of benchmark scores is refused until a
// session is settled and drawn once Columns is set to Session.
//
// jsdom lays nothing out, so "sticky" there is a class name and not a position. Here it is
// measured: where the first column is before a sideways scroll and where it is after.
//
//   pnpm dev                          (in another terminal)
//   node scripts/data-table-shade-pin-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'data-table-shade-pin-walk.png'

const browser = await chromium.launch()
// Narrow on purpose, so the table is wider than the pane and there is something to scroll.
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.first().click()
  await page.waitForTimeout(1200)
}

await page.getByRole('button', { name: 'Data', exact: true }).first().click()
// The tab's view is loaded on demand, so wait for its own control rather than sleeping.
const toTable = page.getByRole('button', { name: 'Table', exact: true }).first()
await toTable.waitFor({ timeout: 15000 })
await toTable.click()
await page.getByRole('table').waitFor({ timeout: 15000 })

// How many body cells carry a fill of their own.
const shadedCells = () =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('tbody td')].filter((cell) =>
        cell.style.background.includes('color-mix'),
      ).length,
  )

// Where the first data column sits, heading and first body cell, and how far the table has
// been scrolled sideways.
const firstColumn = () =>
  page.evaluate(() => {
    const table = document.querySelector('table')
    const scroller = table?.parentElement
    const headings = [...(table?.querySelectorAll('thead th') ?? [])]
    // The first heading is the column of ticks; the one after it is the first column.
    const heading = headings[1]
    const row = table?.querySelector('tbody tr:not([aria-hidden])')
    const cell = row?.children[1]
    const other = row?.children[3]
    return {
      scrollLeft: scroller?.scrollLeft ?? 0,
      canScroll: (scroller?.scrollWidth ?? 0) - (scroller?.clientWidth ?? 0),
      scrollerLeft: scroller?.getBoundingClientRect().left ?? 0,
      heading: heading?.getBoundingClientRect().left,
      cell: cell?.getBoundingClientRect().left,
      cellText: cell?.textContent ?? '',
      other: other?.getBoundingClientRect().left,
    }
  })

// 1. The first column is held.
const before = await firstColumn()
if (before.canScroll < 100)
  problems.push(`the table is not wide enough to scroll: ${String(before.canScroll)}px spare`)
await page.evaluate(() => {
  const scroller = document.querySelector('table')?.parentElement
  if (scroller) scroller.scrollLeft = 300
})
await page.waitForTimeout(300)
const after = await firstColumn()
console.log('first column', JSON.stringify({ before, after }))
if (after.scrollLeft < 100) problems.push(`the table did not scroll: ${String(after.scrollLeft)}`)
if (Math.abs((after.heading ?? -1) - (before.heading ?? -2)) > 1)
  problems.push(`the first heading moved: ${String(before.heading)} to ${String(after.heading)}`)
if (Math.abs((after.cell ?? -1) - (before.cell ?? -2)) > 1)
  problems.push(`the first column moved: ${String(before.cell)} to ${String(after.cell)}`)
if (Math.abs((after.other ?? 0) - (before.other ?? 0)) < 100)
  problems.push('the other columns did not move, so nothing was really scrolled')
if ((after.cell ?? 0) < after.scrollerLeft)
  problems.push('the first column is off the left edge of the table')
await page.screenshot({ path: shot.replace('.png', '-scrolled.png') })

// 2. Shading the marks.
if ((await shadedCells()) !== 0) problems.push('cells are shaded before shading is asked for')
const byLevel = page.getByRole('checkbox', { name: 'Shade cells by level' })
if (!(await byLevel.count())) problems.push('no "Shade cells by level" on the rail')
else {
  await byLevel.click()
  await page.waitForTimeout(300)
  const count = await shadedCells()
  console.log(`grades: ${String(count)} shaded cells`)
  if (count === 0) problems.push('shading by level colored no cells')
  await page.screenshot({ path: shot.replace('.png', '-grades.png') })
}

// 3. Benchmarks: a summary is refused until a session is settled.
const strip = page.getByRole('tablist', { name: 'Data' })
await strip.getByRole('tab', { name: 'Benchmarks', exact: true }).click()
await page.waitForTimeout(600)
const byRange = page.getByRole('checkbox', { name: 'Shade cells by range' })
if (!(await byRange.count())) problems.push('no "Shade cells by range" for benchmarks')
else if ((await byRange.getAttribute('aria-checked')) !== 'true')
  problems.push('the shade choice was not carried from one body of figures to the next')
const ranges = await shadedCells()
console.log(`benchmarks: ${String(ranges)} shaded cells`)
if (ranges === 0) problems.push('shading by range colored no cells')
await page.screenshot({ path: shot.replace('.png', '-benchmarks.png') })

await page.getByRole('tab', { name: 'Summary' }).click()
await page.waitForTimeout(500)
const refusal = async () =>
  (await page.locator('section p').allInnerTexts()).find((t) => t.startsWith('Choose one')) ?? ''
const first = await refusal()
console.log(`summary says: ${first}`)
if (!first.startsWith('Choose one benchmark'))
  problems.push(`the summary did not ask for a benchmark first: "${first}"`)

// Settle the benchmark from the control at the top of the rail.
await page
  .locator('aside')
  .getByRole('button', { name: /Benchmark/ })
  .first()
  .click()
await page.waitForTimeout(300)
await page.locator('[cmdk-item]').first().click()
await page.waitForTimeout(300)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
const second = await refusal()
console.log(`then says: ${second}`)
if (!second.startsWith('Choose one session'))
  problems.push(`the summary did not ask for a session next: "${second}"`)
if (await page.getByRole('table').count())
  problems.push('a table was drawn while the session was still unsettled')

// Every session side by side, which is the way out the message names.
await page.getByRole('combobox', { name: 'Columns' }).click()
await page.waitForTimeout(200)
await page.getByRole('option', { name: 'Session', exact: true }).click()
await page.waitForTimeout(500)
if (!(await page.getByRole('table').count()))
  problems.push('no table once Columns was set to Session')
else {
  const headings = await page.getByRole('columnheader').allInnerTexts()
  console.log(`columns: ${headings.map((h) => h.trim().split('\n')[0]).join(' | ')}`)
  if ((await page.getByRole('rowheader').count()) === 0)
    problems.push('the summary has no row headings')
  if ((await shadedCells()) === 0) problems.push('the summary by session has no shaded cells')
}
await page.screenshot({ path: shot })

console.log(problems.length === 0 ? 'walk clean' : `problems:\n- ${problems.join('\n- ')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
