// Walks the four changes to Lists in a real browser: dragging a column header on the tab,
// the tinted cells, picking a choice's color before adding it, and the category band.
//
// jsdom cannot answer two of these. HTML5 drag-and-drop is not implemented there at all, so
// the header drag is only ever fired as synthetic events in the tests; and color-mix is a
// computed style a real engine resolves and jsdom leaves as the literal string.
//
//   pnpm dev                                (in another terminal)
//   node scripts/lists-categories-walk.mjs [url] [prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const prefix = process.argv[3] ?? 'lists-categories'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

const say = (what) => {
  console.log(what)
}

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(1200)
}

await page.getByRole('button', { name: 'Lists', exact: true }).first().click()
await page.waitForTimeout(600)

// ---------------------------------------------------------------- the columns, in order
const headings = async () =>
  page
    .locator('thead th')
    .evaluateAll((cells) =>
      cells.slice(1).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()),
    )

const before = await headings()
say(`columns: ${before.join(' | ')}`)

// ------------------------------------------------------- a cell wearing its choice color
const painted = await page
  .locator('td[style*="color-mix"]')
  .first()
  .evaluate((el) => ({
    background: getComputedStyle(el).backgroundColor,
    text: (el.textContent ?? '').trim(),
  }))
say(`a seating cell: "${painted.text}" on ${painted.background}`)
if (painted.background === 'rgba(0, 0, 0, 0)' || painted.background === '')
  problems.push('the tinted cell resolved to no background at all')

// The color has to reach the edges. Painted on anything shorter than the cell it leaves a
// pale strip above and below, which reads as a border drawn round the answer rather than
// as the cell being that color. Compared against the row, because the cell is as tall as
// the row it sits in.
const fills = await page
  .locator('td[style*="color-mix"]')
  .first()
  .evaluate((el) => ({
    painted: el.getBoundingClientRect().height,
    row: el.closest('tr')?.getBoundingClientRect().height ?? 0,
  }))
say(`the color covers ${String(Math.round(fills.painted))} of ${String(Math.round(fills.row))}px`)
if (fills.row - fills.painted > 1)
  problems.push(
    `the color stops ${String(Math.round(fills.row - fills.painted))}px short of the row`,
  )

// A dot would be a rounded-full span inside a cell; there should be none on the
// single-choice column now.
const dots = await page.locator('td span.rounded-full').count()
say(`dots left in the grid: ${String(dots)}`)

await page.screenshot({ path: `${prefix}-cells.png` })

// --------------------------------------------------- dragging a column header on the tab
const grip = page.getByRole('button', { name: /^Move Table group\./ })
await grip.waitFor()
const target = page.locator('thead th').nth(2)

const from = await grip.boundingBox()
const to = await target.boundingBox()
if (from === null || to === null) problems.push('no header to drag')
else {
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  // Several moves, because one jump is often taken as no drag at all.
  for (let i = 1; i <= 6; i += 1) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 6 + to.width / 2, to.y + to.height / 2, {
      steps: 4,
    })
    await page.waitForTimeout(60)
  }
  await page.mouse.up()
  await page.waitForTimeout(500)
}

const afterDrag = await headings()
say(`after dragging: ${afterDrag.join(' | ')}`)

// The keyboard path, which is the one that works the same everywhere.
await grip.focus()
await page.keyboard.press('ArrowRight')
await page.waitForTimeout(400)
const afterKey = await headings()
say(`after ArrowRight on the grip: ${afterKey.join(' | ')}`)
if (afterKey.join('|') === afterDrag.join('|'))
  problems.push('the right arrow on a header grip moved nothing')

// The ring must not have jumped into the grid while the column was moving.
const ringed = await page.locator('[data-focused]').count()
say(`cells holding the ring: ${String(ringed)}`)
if (ringed > 0) problems.push('moving a column also put the ring in a cell')

await page.screenshot({ path: `${prefix}-reordered.png` })

// ------------------------------------------------------------------ over to Setup
await page.getByRole('button', { name: 'Setup', exact: true }).first().click()
await page.waitForTimeout(600)
const listsTab = page.getByRole('button', { name: 'Lists', exact: true })
if (await listsTab.count()) {
  await listsTab.last().click()
  await page.waitForTimeout(500)
}

// ------------------------------------------------- picking a choice color before the add
//
// Opened from Setup rather than from the tab: on the tab "Edit Table group" is the pencil
// in every cell of that column, which opens one answer rather than the column itself.
await page
  .getByRole('button', { name: /^Edit Table group/ })
  .first()
  .click()
await page.waitForTimeout(600)

const swatch = page.getByRole('button', { name: 'Color for new choice' })
if ((await swatch.count()) === 0) problems.push('the add-a-choice row has no color swatch')
else {
  const seeded = await swatch.first().evaluate((el) => getComputedStyle(el).backgroundColor)
  say(`the add row offers: ${seeded}`)
  await swatch.first().click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '#e87ba4' }).click()
  await page.waitForTimeout(200)
  await page.getByLabel('Add choice').fill('Group 4')
  await page.getByRole('button', { name: 'Add', exact: true }).last().click()
  await page.waitForTimeout(500)

  const made = page.getByRole('button', { name: 'Color for Group 4' })
  if ((await made.count()) === 0) problems.push('Group 4 was not added')
  else {
    const got = await made.first().evaluate((el) => getComputedStyle(el).backgroundColor)
    say(`Group 4 landed in: ${got}`)
    if (got !== 'rgb(232, 123, 164)') problems.push(`Group 4 took ${got}, not the picked color`)
  }
  const reseeded = await swatch.first().evaluate((el) => getComputedStyle(el).backgroundColor)
  say(`the add row now offers: ${reseeded}`)
}

await page.screenshot({ path: `${prefix}-choice-color.png` })

// ------------------------------------------------------------------ the category band
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

const cats = await page
  .getByRole('textbox', { name: 'Category name' })
  .evaluateAll((boxes) => boxes.map((b) => b.value))
say(`categories: ${cats.join(' | ')}`)
if (cats.length === 0) problems.push('the category band shows nothing')

// Adding one.
const newCat = page.getByLabel('New category')
if ((await newCat.count()) === 0) problems.push('there is no add-a-category row')
else {
  await newCat.fill('Field trips')
  await page.getByRole('button', { name: 'Add category' }).click()
  await page.waitForTimeout(500)
  const after = await page
    .getByRole('textbox', { name: 'Category name' })
    .evaluateAll((boxes) => boxes.map((b) => b.value))
  say(`after adding: ${after.join(' | ')}`)
  if (!after.includes('Field trips')) problems.push('Field trips was not added')
}

// The one in use will not go.
const blocked = page.getByRole('button', {
  name: 'Seating charts is in use and cannot be removed',
})
say(`the in-use category's trash says why: ${String((await blocked.count()) > 0)}`)
if ((await blocked.count()) === 0)
  problems.push('the in-use category does not say why it will not go')

await page.screenshot({ path: `${prefix}-setup.png`, fullPage: true })

await browser.close()

if (problems.length > 0) {
  console.error(`\n${String(problems.length)} problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log('\nno problems')
