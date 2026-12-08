// Alt-drags sideways across the week and reports which days the editor came up on.
//
// jsdom has no layout, so getBoundingClientRect is all zeroes there and the one thing this
// checks -- that a drag across two columns means two columns and not four -- cannot be
// checked in the suite. Needs `pnpm dev` running.
//
//   node scripts/calendar-drag-walk.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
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
await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
await page.waitForTimeout(700)

// Where each column is, and where inside it a block can actually be drawn.
//
// The two differ, which is the trap this walked into: a column is the in-room track, a
// divider and the away track, so the middle of a column is the divider and a press there
// starts nothing at all. Aimed at the middle of the in-room track instead, and the column's
// own box kept because that is what the drag measures its sideways travel by.
const columns = await page.evaluate(() =>
  [...document.querySelectorAll('[data-calendar-column]')].map((el) => {
    const box = el.getBoundingClientRect()
    const here = el.querySelector('[data-calendar-track="here"]')?.getBoundingClientRect() ?? box
    return { left: here.left, width: here.width, mid: here.left + here.width / 2 }
  }),
)
console.log(`columns: ${String(columns.length)}`)
if (columns.length < 3) {
  console.log('not enough columns to drag across')
  await browser.close()
  process.exit(1)
}

// A height with no block at it in any column.
//
// A press on a block is not the start of drawing one -- the block stops the event -- so a
// drag aimed at an occupied minute does nothing at all, which is indistinguishable here from
// the drag being broken. The gap is found rather than guessed.
// In the column about to be pressed, not anywhere on the week.
//
// Anywhere was near enough while the week was empty in the same places everywhere, and
// wrong once the columns stopped agreeing: a y free in four of them and covered in the
// fifth pressed a block, which is a move rather than a draw and draws its ghost where the
// block is going -- reported here as a ghost ninety pixels from the pointer, which read as
// the scale being wrong.
const emptyY = (x) =>
  page.evaluate((atX) => {
    const grid = document.querySelector('[data-tour="calendar-week"]')
    const box = grid?.getBoundingClientRect()
    if (box === undefined) return 300
    const taken = [...grid.querySelectorAll('button')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => atX === undefined || (atX >= r.left - 4 && atX <= r.right + 4))
    for (let y = box.top + 90; y < box.bottom - 40; y += 8) {
      if (!taken.some((r) => y >= r.top - 12 && y <= r.bottom + 12)) return y
    }
    return box.top + 160
  }, x)
const trackY = await emptyY()
console.log(`pressing at y=${String(Math.round(trackY))}`)

// Where the ghost is drawn against where the pointer actually is, mid-drag. The one thing a
// teacher notices immediately and no arithmetic test can see: a box that does not start
// under the cursor.
async function ghostOffset(x, y) {
  await page.mouse.move(x, y)
  // Alt held, because the plain drag picks blocks out now and only Alt draws one. See the
  // note at the top of use-drag-block for why that way round.
  await page.keyboard.down('Alt')
  await page.mouse.down()
  await page.mouse.move(x, y + 90)
  const seen = await page.evaluate(() => {
    const grid = document.querySelector('[data-tour="calendar-week"]')
    const ghost = grid?.querySelector('.border-primary.border-2')
    if (ghost == null) return null
    const box = ghost.getBoundingClientRect()
    return { top: box.top, left: box.left, right: box.right }
  })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.waitForTimeout(300)
  const cancel = page.getByRole('button', { name: 'Cancel' }).first()
  if (await cancel.isVisible().catch(() => false)) await cancel.click()
  await page.waitForTimeout(300)
  return seen
}

async function dragAcross(fromIndex, toIndex) {
  const from = columns[fromIndex]
  const to = columns[toIndex]
  await page.mouse.move(from.mid, trackY)
  await page.keyboard.down('Alt')
  await page.mouse.down()
  // Stepped, because the gesture is reported on pointermove and one jump would land the
  // whole drag in a single event.
  const steps = 12
  for (let i = 1; i <= steps; i += 1) {
    const x = from.mid + ((to.mid - from.mid) * i) / steps
    await page.mouse.move(x, trackY + 60)
  }
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.waitForTimeout(400)

  // What the editor says it is about: the weekday boxes it opened with pressed. Only the
  // weekdays -- the toolbar's own span switch reports aria-pressed too, and it is always on.
  const days = await page.evaluate(() => {
    const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
    return [...document.querySelectorAll('button[aria-pressed="true"]')]
      .map((el) => el.getAttribute('aria-label'))
      .filter((name) => name !== null && weekdays.includes(name))
  })
  await page.keyboard.press('Escape')
  const cancel = page.getByRole('button', { name: 'Cancel' }).first()
  if (await cancel.isVisible().catch(() => false)) await cancel.click()
  await page.waitForTimeout(300)
  return days
}

for (const [from, to] of [
  [0, 0],
  [0, 1],
  [0, 2],
  [2, 0],
]) {
  const days = await dragAcross(from, to)
  const wanted = Math.abs(to - from) + 1
  const ok = days.length === wanted
  console.log(
    `${String(from)} -> ${String(to)}: wanted ${String(wanted)}, got ${String(days.length)} [${days.join(', ')}] ${ok ? 'OK' : 'WRONG'}`,
  )
}

// A press near each edge of a column, to show the box starts under the cursor wherever in
// the column the press landed.
for (const [name, index, where] of [
  ['left edge', 2, 0.12],
  ['middle', 2, 0.5],
  // Not past about here: the rest of the column is the out-of-class rail, which is not a
  // surface a block is drawn on.
  ['near the rail', 2, 0.55],
]) {
  const col = columns[index]
  const x = col.left + col.width * where
  const seen = await ghostOffset(x, trackY)
  if (seen === null) {
    console.log(`${name}: no ghost drawn`)
    continue
  }
  const down = Math.round(seen.top - trackY)
  const inColumn = seen.left >= col.left - 2 && seen.right <= col.left + col.width + 2
  console.log(
    `${name}: ghost starts ${String(down)}px from the pointer, in the pressed column: ${String(inColumn)} ${Math.abs(down) <= 4 && inColumn ? 'OK' : 'WRONG'}`,
  )
}

// A tall window, where a minute is drawn bigger than the floor.
//
// This is the size the vertical offset showed up at and 1366 by 768 is the size it hid at:
// there the fitted scale lands on the floor, so a drag reading the pointer at the floor
// agreed with a grid drawing at the fitted scale by accident. Anywhere with room to spare
// they differed, and the box was drawn an hour or more from the cursor.
await page.setViewportSize({ width: 1600, height: 1400 })
await page.waitForTimeout(600)
{
  const cols = await page.evaluate(() =>
    [...document.querySelectorAll('[data-calendar-column]')].map((el) => {
      const box = el.getBoundingClientRect()
      return { left: box.left, width: box.width }
    }),
  )
  const col = cols[2]
  const x = col === undefined ? 0 : col.left + col.width * 0.3
  const y = await emptyY(x)
  const seen = col === undefined ? null : await ghostOffset(x, y)
  if (seen === null) {
    console.log('tall window: no ghost drawn (the press landed on a block)')
  } else {
    const down = Math.round(seen.top - y)
    console.log(
      `tall window: ghost starts ${String(down)}px from the pointer ${Math.abs(down) <= 12 ? 'OK' : 'WRONG'}`,
    )
  }
}

// And the same with the week scrolled, which is the case a rect captured at the press has
// to survive: a school day can be taller than the pane, so the track's top is above the
// visible area and the pointer is measured against it rather than against the pane.
await page.setViewportSize({ width: 1366, height: 620 })
await page.waitForTimeout(500)
const scrolled = await page.evaluate(() => {
  const pane = document.querySelector('[data-tour="calendar-week"]')
  if (pane === null) return 0
  pane.scrollTop = Math.round(pane.scrollHeight / 3)
  return pane.scrollTop
})
console.log(`scrolled the week down ${String(Math.round(scrolled))}px`)
if (scrolled > 0) {
  const col = columns[2]
  const x = col.left + col.width * 0.3
  const y = await emptyY(x)
  const seen = await ghostOffset(x, y)
  if (seen === null) {
    console.log('scrolled: no ghost drawn (the press landed on a block)')
  } else {
    const down = Math.round(seen.top - y)
    console.log(
      `scrolled: ghost starts ${String(down)}px from the pointer ${Math.abs(down) <= 12 ? 'OK' : 'WRONG'}`,
    )
  }
}

// Pressing a block opens the editor, and pressing the same one again closes it.
await page.setViewportSize({ width: 1366, height: 768 })
await page.waitForTimeout(500)
{
  // The editor's own heading, which is only on screen while it is open.
  const editing = () => page.locator('text=Edit block').count()
  const block = page.locator('[data-tour="calendar-week"] [data-calendar-column] button').nth(6)
  await block.click()
  await page.waitForTimeout(350)
  const opened = await editing()
  await block.click()
  await page.waitForTimeout(350)
  const closed = await editing()
  console.log(
    `press a block twice: opened ${String(opened)}, closed ${String(closed)} ${opened === 1 && closed === 0 ? 'OK' : 'WRONG'}`,
  )
}

// And the block being drawn: the drag leaves it on the week, and pressing it puts it away.
{
  const adding = () => page.locator('text=New block').count()
  const col = columns[1]
  const y = await emptyY(col.mid)
  await page.mouse.move(col.mid, y)
  await page.keyboard.down('Alt')
  await page.mouse.down()
  for (let i = 1; i <= 8; i += 1) await page.mouse.move(col.mid, y + i * 10)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.waitForTimeout(400)
  const opened = await adding()
  // The frozen drag is the one box on the week with no words in it. Found by its outline
  // rather than by its name: the name says what pressing it does and changed once already,
  // from Cancel to what a screen reader can make sense of in the middle of a Tuesday.
  const frozen = await page.evaluate(() => {
    const found = [...document.querySelectorAll('[data-calendar-column] button')].find((el) =>
      el.className.includes('border-primary'),
    )
    if (found === undefined) return null
    const box = found.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })
  if (frozen === null) {
    console.log('press the drawn block: it was not left on the week WRONG')
  } else {
    await page.mouse.click(frozen.x, frozen.y)
    await page.waitForTimeout(400)
    const closed = await adding()
    console.log(
      `press the drawn block: opened ${String(opened)}, closed ${String(closed)} ${opened === 1 && closed === 0 ? 'OK' : 'WRONG'}`,
    )
  }
}

console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
