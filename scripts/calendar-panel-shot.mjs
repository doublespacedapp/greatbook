// Where the editor opens, and whether the week underneath it can still be read.
//
// The panel is an overlay: the week keeps its width and scrolls sideways beneath it, with
// the panel against whichever edge is further from the day being edited. Three things can
// be wrong and none of them can be seen without a browser -- the panel on the wrong side,
// a column stuck under it with nothing left to scroll, and an axis that scrolls away from
// the columns it names.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-panel-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/panel'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)
// The editor's own close button. The side is settled when it opens and kept while it is
// open, so a walk that means to test where it opens has to shut it first.
const closePanel = async () => {
  await page.locator('[data-sandbox] [aria-label="Close"]').first().click()
  await page.waitForTimeout(400)
}

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)

// Both axes, and the hours they print.
const axes = await page.evaluate(() => {
  const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
  if (grid === null) return null
  const hour = (el) => /^\d{1,2}:\d\d\s?(AM|PM)$/.test((el.textContent ?? '').trim())
  const labels = [...grid.querySelectorAll('div.absolute.tabular-nums')].filter(hour)
  const box = grid.getBoundingClientRect()
  const left = labels.filter((el) => el.getBoundingClientRect().left < box.left + box.width / 2)
  const right = labels.filter((el) => el.getBoundingClientRect().left >= box.left + box.width / 2)
  return {
    left: left.map((el) => (el.textContent ?? '').trim()),
    right: right.map((el) => (el.textContent ?? '').trim()),
  }
})
console.log(`axes: ${JSON.stringify(axes)}`)
if (axes === null) problems.push('no week grid')
else {
  if (axes.left.length === 0) problems.push('no hours down the left')
  if (axes.right.length === 0) problems.push('no hours down the right')
  if (axes.left.join() !== axes.right.join()) {
    problems.push(`the two axes print different hours: ${axes.left.join()} / ${axes.right.join()}`)
  }
}

// Where the panel opens, and whether the column it is about is reachable.
const openOn = async (day, file) => {
  const column = page.locator(`[data-sandbox] [data-tour="calendar-week"] .flex-col`, {
    has: page.locator(`[aria-label^="Mark ${day}"]`),
  })
  const block = column.locator('button', { hasText: 'Reading' }).first()
  await block.click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, file) })
  const where = await page.evaluate(() => {
    const panel = [...document.querySelectorAll('[data-sandbox] .shadow-lg')].find(
      (el) => el.getBoundingClientRect().width > 300,
    )
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    if (panel === undefined || grid === null) return null
    const p = panel.getBoundingClientRect()
    const g = grid.getBoundingClientRect()
    // How much room the week has to scroll, which is what a column under the panel needs.
    return {
      side: p.left - g.left < g.right - p.right ? 'left' : 'right',
      width: Math.round(p.width),
      canScroll: Math.round(grid.scrollWidth - grid.clientWidth),
    }
  })
  console.log(`${day}: ${JSON.stringify(where)}`)
  return where
}

const friday = await openOn('Friday', '01-friday-left.png')
if (friday === null) problems.push('no panel after pressing a Friday block')
else {
  if (friday.side !== 'left') problems.push(`the panel for Friday opened on the ${friday.side}`)
  if (friday.canScroll < friday.width - 2) {
    problems.push(
      `the week can scroll ${String(friday.canScroll)}px behind a ${String(friday.width)}px panel`,
    )
  }
}
await closePanel()
await page.waitForTimeout(400)

const monday = await openOn('Monday', '02-monday-right.png')
if (monday === null) problems.push('no panel after pressing a Monday block')
else if (monday.side !== 'right') {
  problems.push(`the panel for Monday opened on the ${monday.side}`)
}

// And the covered column, scrolled clear of the panel.
const cleared = await page.evaluate(() => {
  const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
  if (grid === null) return null
  grid.scrollLeft = grid.scrollWidth
  const head = [...grid.querySelectorAll('[aria-label^="Mark Friday"]')][0]
  const panel = [...document.querySelectorAll('[data-sandbox] .shadow-lg')].find(
    (el) => el.getBoundingClientRect().width > 300,
  )
  if (head === undefined || panel === undefined) return null
  const h = head.getBoundingClientRect()
  const p = panel.getBoundingClientRect()
  return {
    hidden: Math.round(Math.max(0, h.right - p.left)),
    scrolled: Math.round(grid.scrollLeft),
  }
})
await page.waitForTimeout(300)
await page.screenshot({ path: join(outDir, '03-scrolled-clear.png') })
console.log(`Friday once scrolled: ${JSON.stringify(cleared)}`)
if (cleared === null) problems.push('could not measure the covered column')
else if (cleared.hidden > 2) {
  problems.push(`Friday is still ${String(cleared.hidden)}px under the panel once scrolled`)
}

// And a block that repeats: pressing its copies one after another must not move anything.
//
// A side read off the day of whatever block is open flipped on every press -- five copies of
// Writing, five sides -- and because the week scrolls to the covered edge, each flip slid the
// whole calendar the other way.
const where = async () =>
  page.evaluate(() => {
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    const panel = [...document.querySelectorAll('[data-sandbox] .shadow-lg')].find(
      (el) => el.getBoundingClientRect().width > 300,
    )
    if (grid === null || panel === undefined) return null
    const g = grid.getBoundingClientRect()
    const b = panel.getBoundingClientRect()
    return {
      side: b.left - g.left < g.right - b.right ? 'left' : 'right',
      scrolled: Math.round(grid.scrollLeft),
    }
  })

const pressIn = async (day) => {
  const column = page.locator('[data-sandbox] [data-tour="calendar-week"] .flex-col', {
    has: page.locator(`[aria-label^="Mark ${day}"]`),
  })
  await column.locator('button', { hasText: 'Writing' }).first().click()
  await page.waitForTimeout(400)
  return where()
}

await closePanel()
await page.waitForTimeout(400)
const first = await pressIn('Monday')
const second = await pressIn('Friday')
const third = await pressIn('Wednesday')
console.log(`along a repeated block: ${JSON.stringify([first, second, third])}`)
for (const [i, step] of [second, third].entries()) {
  if (step === null || first === null) {
    problems.push('could not follow the panel along a repeated block')
    break
  }
  // The side only. Pressing a copy of a block that is already open must not move the
  // panel. Where the week sits is printed but not asserted: Playwright scrolls an element
  // into view before pressing it, so a column that was under the panel is scrolled out from
  // under it by the harness rather than by the app.
  if (step.side !== first.side) problems.push(`press ${String(i + 2)} moved the panel`)
}
await page.screenshot({ path: join(outDir, '04-along-a-repeat.png') })

// The day pressed has to be readable once the editor is open, which is the whole point of
// the extra width and the scroll: not covered by the panel, and not pushed off the far edge
// of the pane either. Both failures look the same from the code and neither shows in a test
// that does not measure the column against the panel.
const dayInView = async (day) => {
  await closePanel()
  const column = page.locator('[data-sandbox] [data-tour="calendar-week"] .flex-col', {
    has: page.locator(`[aria-label^="Mark ${day}"]`),
  })
  await column.locator('button', { hasText: 'Writing' }).first().click()
  await page.waitForTimeout(500)
  return page.evaluate((name) => {
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    const head = [...document.querySelectorAll(`[data-sandbox] [aria-label^="Mark ${name}"]`)][0]
    const panel = [...document.querySelectorAll('[data-sandbox] .shadow-lg')].find(
      (el) => el.getBoundingClientRect().width > 300,
    )
    if (grid === null || head === undefined || panel === undefined) return null
    const g = grid.getBoundingClientRect()
    const h = head.getBoundingClientRect()
    const p = panel.getBoundingClientRect()
    const onLeft = p.left - g.left < g.right - p.right
    return {
      side: onLeft ? 'left' : 'right',
      // How far the column pokes out of the part of the pane nothing covers.
      underPanel: Math.round(Math.max(0, onLeft ? p.right - h.left : h.right - p.left)),
      offPane: Math.round(Math.max(0, g.left - h.left, h.right - g.right)),
    }
  }, day)
}

for (const day of ['Friday', 'Thursday', 'Monday', 'Wednesday']) {
  const seen = await dayInView(day)
  console.log(`${day} with its editor open: ${JSON.stringify(seen)}`)
  if (seen === null) problems.push(`could not measure ${day}`)
  else {
    if (seen.underPanel > 2) problems.push(`${day} is ${String(seen.underPanel)}px under the panel`)
    if (seen.offPane > 2)
      problems.push(`${day} is ${String(seen.offPane)}px off the edge of the pane`)
  }
}
await page.screenshot({ path: join(outDir, '05-day-in-view.png') })

console.log(problems.length === 0 ? '\nno problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
