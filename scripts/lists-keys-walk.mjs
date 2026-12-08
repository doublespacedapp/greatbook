// Drives the Lists grid from the keyboard in a real browser: moves the ring, stretches a
// block, walks a row with Tab, opens a cell with Enter, and copies one answer into a whole
// column with the real clipboard.
//
// jsdom cannot answer the questions this change turns on. Whether Tab walks the cells and
// then lets the teacher out of the grid is about real focus, which jsdom does not model;
// whether a copy and paste carries the answers is about a real ClipboardEvent carrying the
// system clipboard, where the unit tests hand the handler a fake; and whether the ring
// scrolls itself into view needs a layout, which jsdom has none of. A green unit suite
// proves none of the three.
//
//   pnpm dev                            (in another terminal)
//   node scripts/lists-keys-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'lists-keys-walk.png'

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1100, height: 800 },
  permissions: ['clipboard-read', 'clipboard-write'],
})
const page = await context.newPage()
const problems = []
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

await page.getByRole('button', { name: 'Lists', exact: true }).first().click()

// Waited for rather than slept past. Each tab view is a lazy import (see tabs.tsx), so on a
// cold dev server the chunk can take seconds to arrive, and a fixed pause turns that into
// "the grid is not there" -- a complaint about the app when the only problem was the clock.
const grid = page.locator('[data-lists-scroller]')
await grid.waitFor({ state: 'attached', timeout: 20000 }).catch(() => {
  problems.push('no lists scroller to drive')
})
await page.locator('tbody tr').first().waitFor({ state: 'attached', timeout: 20000 })
await page.waitForTimeout(250)

// Where the ring is, as row and column, read off the cell that carries it.
const ringAt = async () =>
  await page.evaluate(() => {
    const cell = document.querySelector('td[data-focused]')
    if (cell === null) return null
    const row = cell.parentElement
    const body = row?.parentElement
    return {
      row: Array.from(body?.children ?? []).indexOf(row),
      col: Array.from(row?.querySelectorAll('td') ?? []).indexOf(cell),
    }
  })

const selectedCount = async () =>
  await page.evaluate(() => document.querySelectorAll('td[data-selected]').length)

// The grid takes the keyboard, and the first press puts a ring on it.
await grid.focus()
if ((await ringAt()) !== null) problems.push('a ring before any key was pressed')
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(120)
const first = await ringAt()
if (first === null) problems.push('no ring after the first arrow')

// Arrows move it.
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(120)
const moved = await ringAt()
if (moved === null || first === null || moved.row === first.row)
  problems.push('the ring did not move down')

// A real drag: press on one cell, move the pointer down two more with the button held, let
// go. Done with the actual mouse rather than dispatched events, because that is the part
// jsdom cannot stand in for -- it has no pointer, so the unit test fires mouseenter by hand
// and would pass even if a real browser never delivered one.
{
  const box = async (row) =>
    await page.evaluate(
      ([r, c]) => {
        const tr = document.querySelectorAll('tbody tr')[r]
        const cell = tr?.querySelectorAll('td')[c - 1]
        if (!cell) return null
        const b = cell.getBoundingClientRect()
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      },
      [row, 1],
    )
  const from = await box(0)
  const through = await box(1)
  const to = await box(2)
  if (from === null || through === null || to === null) problems.push('no cells to drag across')
  else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(through.x, through.y, { steps: 4 })
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.waitForTimeout(150)
    const during = await selectedCount()
    if (during !== 3) problems.push(`a drag across three cells selected ${during}`)
    await page.mouse.up()
    await page.waitForTimeout(120)

    // And the drag is over: moving the pointer back up must not carry the block with it.
    await page.mouse.move(from.x, from.y, { steps: 4 })
    await page.waitForTimeout(120)
    const after = await selectedCount()
    if (after !== 3) problems.push(`the block followed the pointer after mouseup (${after} cells)`)

    // Nothing was highlighted as text, which is what select-none is for.
    const highlighted = await page.evaluate(() => (window.getSelection()?.toString() ?? '').trim())
    if (highlighted !== '') problems.push(`the drag selected text: "${highlighted}"`)

    // Back to one cell, so what follows starts where it expects to.
    await page.mouse.click(from.x, from.y)
    await page.waitForTimeout(120)
    if ((await selectedCount()) !== 1) problems.push('a press did not collapse the dragged block')
  }
}

// Shift stretches a block, a bare arrow collapses it.
await page.keyboard.down('Shift')
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowDown')
await page.keyboard.up('Shift')
await page.waitForTimeout(120)
if ((await selectedCount()) !== 3) problems.push(`shift+arrow made ${await selectedCount()} cells`)
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(120)
if ((await selectedCount()) !== 1) problems.push('a bare arrow did not collapse the block')

// Tab walks across the row rather than leaving the grid.
const beforeTab = await ringAt()
await page.keyboard.press('Tab')
await page.waitForTimeout(120)
const afterTab = await ringAt()
if (afterTab === null) problems.push('Tab took the ring off the grid')
else if (beforeTab !== null && afterTab.col !== beforeTab.col + 1)
  problems.push(`Tab moved the ring to column ${afterTab.col}, not ${beforeTab.col + 1}`)

// And Tab past the last column hands the page back, which is how a teacher gets out.
await page.evaluate(() => {
  const cells = document.querySelectorAll('tbody tr:first-child td')
  cells[cells.length - 1]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
})
await page.waitForTimeout(120)
await page.keyboard.press('Tab')
await page.waitForTimeout(150)
const stillInGrid = await page.evaluate(
  () => document.activeElement?.hasAttribute('data-lists-scroller') ?? false,
)
if (stillInGrid) problems.push('Tab past the last column did not let go of the grid')

// The pencil still answers to a mouse, even though it is no longer a tab stop.
const pencil = page.locator('button[aria-label^="Edit Table group"]').first()
if (!(await pencil.count())) problems.push('no pencil on a seating cell')
else {
  await pencil.click({ force: true })
  await page.waitForTimeout(250)
  if (!(await page.getByRole('combobox').count())) problems.push('the pencil opened nothing')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
}

// Enter opens a number cell, and what is typed lands in it.
const turnsHeader = page.locator('thead th', { hasText: 'Star student turns' })
const turnsCol = await turnsHeader.evaluate((th) =>
  Array.from(th.parentElement.children).indexOf(th),
)
await page.evaluate((col) => {
  const row = document.querySelector('tbody tr')
  const cell = row?.querySelectorAll('td')[col - 1]
  cell?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
}, turnsCol)
await page.waitForTimeout(150)
await page.keyboard.press('Enter')
await page.waitForTimeout(200)
const box = page.locator('td[data-focused] input, tbody input').first()
if (!(await box.count())) problems.push('Enter opened no box on a number cell')
else {
  await box.fill('9')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  const landed = await page.evaluate((col) => {
    const row = document.querySelector('tbody tr')
    return row?.querySelectorAll('td')[col - 1]?.textContent ?? ''
  }, turnsCol)
  if (!landed.includes('9')) problems.push(`the typed 9 did not land: cell says "${landed}"`)
}

// The gesture the whole change is for: one seating answer copied into a whole column, with
// the real clipboard rather than a fake one.
const seatingHeader = page.locator('thead th', { hasText: 'Table group' })
const seatingCol = await seatingHeader.evaluate((th) =>
  Array.from(th.parentElement.children).indexOf(th),
)
const answerAt = async (row, col) =>
  await page.evaluate(
    ([r, c]) => {
      const tr = document.querySelectorAll('tbody tr')[r]
      return tr?.querySelectorAll('td')[c - 1]?.textContent ?? ''
    },
    [row, col],
  )

await page.evaluate((col) => {
  const row = document.querySelector('tbody tr')
  const cell = row?.querySelectorAll('td')[col - 1]
  cell?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
}, seatingCol)
await page.waitForTimeout(150)
const source = await answerAt(0, seatingCol)
if (source === '') problems.push('the first seating cell has no answer to copy')

await page.keyboard.press('Control+c')
await page.waitForTimeout(200)
const onClipboard = await page.evaluate(async () => {
  try {
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
})
if (onClipboard !== null && onClipboard.trim() !== source.trim())
  problems.push(`the clipboard holds "${onClipboard}" where the cell says "${source}"`)

// Down one, stretch three, paste: every cell in the block takes the one answer.
await page.keyboard.press('ArrowDown')
await page.keyboard.down('Shift')
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowDown')
await page.keyboard.up('Shift')
await page.waitForTimeout(120)
await page.keyboard.press('Control+v')
await page.waitForTimeout(400)

for (const row of [1, 2, 3]) {
  const said = await answerAt(row, seatingCol)
  if (said.trim() !== source.trim())
    problems.push(`row ${row} says "${said}" after the fill, not "${source}"`)
}

// And one undo takes the whole fill back, rather than one row of it.
await page.keyboard.press('Control+z')
await page.waitForTimeout(400)
const backTo = await Promise.all([1, 2, 3].map((r) => answerAt(r, seatingCol)))
if (backTo.every((said) => said.trim() === source.trim()))
  problems.push('undo left the whole fill in place')

await page.screenshot({ path: shot, fullPage: false })
await browser.close()

if (problems.length) {
  console.error(`${String(problems.length)} problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log(`the lists grid answered the keyboard and the clipboard; shot at ${shot}`)
