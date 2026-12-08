// Walks the grades grid's new column order in a real browser: dragging a header with the
// mouse, moving one with the arrows, and checking the cell ring stays where it was.
//
// jsdom implements no HTML5 drag-and-drop, so the tests can only fire the events
// synthetically. This is the only place a real drag is exercised.
//
//   pnpm dev                                  (in another terminal)
//   node scripts/grades-column-order-walk.mjs [url] [prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const prefix = process.argv[3] ?? 'grades-column-order'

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

await page.getByRole('button', { name: 'Grades', exact: true }).first().click()
await page.waitForTimeout(800)

// The columns, read off the grips so the order is the one the grid drew.
const columns = async () =>
  page
    .getByRole('button', { name: /^Move .+\. Drag it/ })
    .evaluateAll((grips) =>
      grips.map((g) => /^Move (.+?)\. Drag it/.exec(g.getAttribute('aria-label') ?? '')?.[1] ?? ''),
    )

const before = await columns()
say(`columns: ${before.slice(0, 5).join(' | ')}${before.length > 5 ? ' | ...' : ''}`)
if (before.length < 2) problems.push('the grid has fewer than two columns to move')

// ------------------------------------------------------------------ dragging one
const first = before[0]
const grip = page.getByRole('button', { name: new RegExp(`^Move ${first}\\.`) })
const target = page.getByRole('columnheader').nth(3)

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

const afterDrag = await columns()
say(`after dragging: ${afterDrag.slice(0, 5).join(' | ')}`)
if (afterDrag.join('|') === before.join('|')) problems.push('dragging a header moved nothing')

// ------------------------------------------------------------------ the keyboard path
await grip.focus()
await page.keyboard.press('ArrowLeft')
await page.waitForTimeout(400)
const afterKey = await columns()
say(`after ArrowLeft on the grip: ${afterKey.slice(0, 5).join(' | ')}`)
if (afterKey.join('|') === afterDrag.join('|'))
  problems.push('the left arrow on a header grip moved nothing')

// The ring must not have jumped into the grid while the column was moving.
const ringed = await page.locator('[data-focused]').count()
say(`cells holding the ring: ${String(ringed)}`)
if (ringed > 0) problems.push('moving a column also put the ring in a cell')

// ------------------------------------------- the title still opens the assignment
const heading = page
  .getByRole('columnheader')
  .filter({ hasText: afterKey[0] ?? '' })
  .getByRole('button')
  .nth(1)
if (await heading.count()) {
  await heading.click()
  await page.waitForTimeout(600)
  const open = await page.getByRole('dialog').count()
  say(`pressing the title opens the assignment: ${String(open > 0)}`)
  if (open === 0) problems.push('pressing a column title no longer opens the assignment')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}

await page.screenshot({ path: `${prefix}.png` })

await browser.close()

if (problems.length > 0) {
  console.error(`\n${String(problems.length)} problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log('\nno problems')
