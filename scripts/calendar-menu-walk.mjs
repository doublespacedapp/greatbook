// Right-clicks a block, and stretches one by its bottom edge, reporting what came up.
//
// Both are gestures against a rectangle, so jsdom cannot see either of them: there,
// getBoundingClientRect is all zeroes and every block is a point at the origin. The edge is
// the reason this exists -- it was six invisible pixels and the first teacher to try
// stretching a block could not find it, which a green suite had nothing to say about.
// Needs `pnpm dev` running.
//
//   node scripts/calendar-menu-walk.mjs [url]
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

// The tallest block on the week, so that both of its ends have room and the middle between
// them is unambiguous. A short one is all middle by design -- see grabDepth.
const block = await page.evaluate(() => {
  const grid = document.querySelector('[data-tour="calendar-week"]')
  const boxes = [...(grid?.querySelectorAll('[data-block-id]') ?? [])].map((el) => {
    const r = el.getBoundingClientRect()
    return {
      id: el.getAttribute('data-block-id'),
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      x: r.left + r.width / 2,
      height: r.height,
    }
  })
  boxes.sort((a, b) => b.height - a.height)
  return boxes[0] ?? null
})
if (block === null) {
  console.log('no blocks on the week')
  await browser.close()
  process.exit(1)
}
console.log(`block ${String(block.id)}: ${String(Math.round(block.height))}px tall`)

// The right-click. It should pick the block and ask from the point it was pressed.
await page.mouse.click(block.x, block.top + block.height / 2, { button: 'right' })
await page.waitForTimeout(400)
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('[data-slot="popover-content"] button')].map((b) => b.textContent),
)
const count = await page
  .getByText(/\d+ selected|1 selected/)
  .first()
  .textContent()
  .catch(() => null)
console.log(`right-click: ${String(count)} / rows ${JSON.stringify(rows)}`)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// The bottom edge. Pressed four pixels in, which is inside the band the block draws and
// well short of the two the old zone needed.
const GRAB_IN = 4
const STRETCH = 70
await page.mouse.move(block.x, block.bottom - GRAB_IN)
await page.mouse.down()
await page.mouse.move(block.x, block.bottom - GRAB_IN + 20)
await page.mouse.move(block.x, block.bottom - GRAB_IN + STRETCH)
await page.mouse.up()
await page.waitForTimeout(400)
const asked = await page.evaluate(() =>
  [...document.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent),
)
console.log(`stretch asked: ${JSON.stringify(asked)}`)
if (asked.length > 0) {
  await page.getByRole('menuitem', { name: 'Just this one' }).click()
  await page.waitForTimeout(500)
}
// Measured by what is in that column rather than by the id, because "just this one" splits
// the row: the stretched Tuesday is a new one-off block and the id that was dragged now
// belongs only to the other four days.
//
// By the column's left edge and not by the middle of the box. A block that has just been
// stretched over its neighbour takes half the width it had, so the point it was pressed at
// is outside it by the time this looks -- which read as the stretch having done nothing.
const after = await page.evaluate((left) => {
  const at = [...document.querySelectorAll('[data-block-id]')]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => Math.abs(r.left - left) < 40)
  return at.length === 0 ? null : Math.round(Math.max(...at.map((r) => r.height)))
}, block.left)
console.log(`height ${String(Math.round(block.height))} -> ${String(after)}`)

for (const p of problems) console.log(p)
await browser.close()
