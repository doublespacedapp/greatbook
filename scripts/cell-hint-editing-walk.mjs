// Walks the hints panel through the three states it has to tell apart, in a real browser:
// the pointer resting on a cell, a cell clicked with the pointer gone, and a cell open for
// editing. Each says something different, and the last two have to survive the pointer
// leaving the grid entirely -- a teacher who clicks a cell and takes their hand off the
// mouse has not stopped looking at it.
//
// The panel is placed from a measured rectangle, and jsdom measures everything as 0x0 at
// the origin -- which is exactly the wrong answer this exists to catch, so a unit test here
// would pass whether the code was right or not. Only a real layout can tell the panel
// sitting under its cell from the panel sitting in the corner of the window.
//
// The fault: opening a cell for editing replaces its div with the input, so a pointer still
// resting on that cell left the grid holding an unmounted element. A detached node measures
// 0x0 at the origin, and the panel flew to the top left.
//
//   pnpm dev                                    (in another terminal)
//   node scripts/cell-hint-editing-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'cell-hint-editing-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
const notes = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(900)
}

// A score cell, not the grade column. The grade is the first cell in a row and cannot be
// typed into, so the last one is taken: those are the assignment columns.
const row = page
  .locator('[role="row"]')
  .filter({ has: page.locator('[role="gridcell"]') })
  .first()
const cell = row.locator('[role="gridcell"]').last()
await cell.waitFor({ timeout: 5000 }).catch(() => problems.push('no score cells in the grid'))

const panel = page.locator('[role="dialog"][aria-label^="What this"]')

// The pointer rests on the cell, which is what raises the panel in the first place and is
// the state the fault needs: the hint is anchored to this cell's own element.
await cell.hover()
await page.waitForTimeout(1200)
if (!(await panel.count())) {
  problems.push('no hints panel appeared while resting on a cell')
} else {
  const box = await panel.boundingBox()
  notes.push(`resting on a cell, the panel sits at ${JSON.stringify(box)}`)
  if (box !== null && box.x < 5 && box.y < 5)
    problems.push('the panel is in the top corner before editing even starts')
}

// Clicked, and then the pointer taken right out of the grid. The panel has to stay, and to
// go on describing the cell under the ring rather than falling back to the keys alone.
await cell.click()
await page.waitForTimeout(800)
const said = (await panel.count()) ? (await panel.first().innerText()).replace(/\n/g, ' | ') : ''
await page.mouse.move(5, 5)
await page.waitForTimeout(1200)
if (!(await panel.count())) {
  problems.push('the panel went away when the pointer left a clicked cell')
} else {
  const now = (await panel.first().innerText()).replace(/\n/g, ' | ')
  notes.push(`clicked, pointer away, the panel says: ${now.slice(0, 120)}`)
  if (now !== said)
    problems.push(
      `the panel changed what it said when the pointer left:\n    on the cell ${said}\n    pointer away ${now}`,
    )
}

// The pair: the controls stay under the cell that was clicked while the pointer raises a
// second panel over whatever it is resting on. Reading one child's marks while pointing at
// another is the ordinary reason to be pointing at another cell at all.
const inRow = row.locator('[role="gridcell"]')
const marked = []
for (let i = (await inRow.count()) - 1; i >= 0 && marked.length < 2; i -= 1) {
  if ((await inRow.nth(i).innerText()).trim() !== '') marked.push(i)
}
if (marked.length < 2) {
  problems.push('could not find two marked cells in one row to point between')
} else {
  await inRow.nth(marked[0]).click()
  await page.waitForTimeout(800)
  await inRow.nth(marked[1]).hover()
  await page.waitForTimeout(1200)
  const count = await panel.count()
  if (count !== 2) {
    problems.push(`clicking one cell and pointing at another gave ${String(count)} panels, not 2`)
  } else {
    const texts = await panel.allInnerTexts()
    const withKeys = texts.filter((t) => t.includes('Keys'))
    notes.push(
      `two panels: ${texts.map((t) => t.replace(/\n/g, ' | ').slice(0, 60)).join(' /// ')}`,
    )
    // The keys belong to the ring and to nothing else: a panel over the cell being pointed
    // at must answer about that cell, not offer controls for a different one.
    if (withKeys.length !== 1)
      problems.push(`${String(withKeys.length)} of the two panels carry the keys, not exactly 1`)
  }
}

// Now open a cell for editing, and take the pointer away again. This one is allowed to say
// something different -- what may be typed, rather than what is there -- but it still has
// to be there.
await cell.click()
await page.keyboard.type('7')
await page.mouse.move(5, 5)
await page.waitForTimeout(1200)

const open = page.locator('[data-editing]')
if (!(await open.count())) {
  problems.push('the cell did not open for editing')
} else {
  const cellBox = await open.boundingBox()
  if (!(await panel.count())) {
    problems.push('the hints panel vanished once the cell was open for editing')
  } else {
    const panelBox = await panel.boundingBox()
    notes.push(`editing, the cell is at ${JSON.stringify(cellBox)}`)
    notes.push(`editing, the panel is at ${JSON.stringify(panelBox)}`)
    if (panelBox === null || cellBox === null) {
      problems.push('either the panel or the open cell has no box on screen')
    } else {
      // The whole of the fault in one number: a panel anchored to an unmounted element
      // lands at the window's origin, hundreds of pixels from the cell it describes.
      if (panelBox.x < 5 && panelBox.y < 5)
        problems.push('the panel flew to the top corner while the cell was being edited')
      // Sitting just under the cell it describes. Only the vertical edge is asserted: the
      // panel is far wider than a cell, so against a column near the right edge it is
      // shifted left to stay on screen, and that is the popover doing its job rather than
      // anything being misplaced.
      const under = panelBox.y - (cellBox.y + cellBox.height)
      if (under < -2 || under > 20)
        problems.push(
          `the panel is ${String(Math.round(under))}px from the bottom of the cell it describes, not just under it`,
        )
    }
  }
}

await page.keyboard.press('Escape')
await page.screenshot({ path: shot, fullPage: false })
await browser.close()

for (const note of notes) console.log(`note: ${note}`)
if (problems.length === 0) console.log('\nno problems')
else {
  console.log('')
  for (const problem of problems) console.log(`problem: ${problem}`)
}
console.log(`\nshot: ${shot}`)
process.exit(problems.length === 0 ? 0 : 1)
