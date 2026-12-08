// Drags a block in the sample class's grid and screenshots it, so the row and column
// tints can be looked at rather than inferred from attributes.
//
//   pnpm vite --host 127.0.0.1 --port 5173 --strictPort   (in another terminal)
//   node scripts/highlight-shot.mjs [url] [screenshot-path]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'highlight.png'

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
await context.route('https://api.polar.sh/**', (route) => route.abort())
const page = await context.newPage()
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
const sample = page.getByRole('button', { name: /Try a sample/ })
if (await sample.count()) await sample.first().click()
await page.waitForTimeout(1500)
const notNow = page.getByRole('button', { name: /Not now|No thanks/ })
if (await notNow.count()) await notNow.first().click()

const grades = page.getByRole('tab', { name: 'Grades' })
if (await grades.count()) await grades.first().click()
await page.waitForTimeout(800)
// The sample opens on the period today falls in, which may hold no assignments.
const dates = page.getByRole('button', { name: /Dates/ })
if (await dates.count()) {
  await dates.first().click()
  await page.waitForTimeout(300)
  const all = page.getByRole('option', { name: /All dates/ }).or(page.getByText('All dates'))
  if (await all.count()) await all.first().click()
  await page.waitForTimeout(600)
}

const cells = page.locator("[role='grid'] [role='gridcell']:not(.sticky)")
const count = await cells.count()
if (count < 40) problems.push(`only ${String(count)} cells drawn`)
// Cells by row and column rather than by index: the frame draws columns past the edge of
// the window, and a drag that starts off screen starts nothing.
const cellIn = (rowIndex, nth) =>
  page
    .locator(`[role='row'][aria-rowindex='${String(rowIndex)}'] [role='gridcell']:not(.sticky)`)
    .nth(nth)
const from = await cellIn(4, 1).boundingBox()
const to = await cellIn(6, 3).boundingBox()
const onScreen = (box) => box && box.x >= 0 && box.y >= 0 && box.x < 1366 && box.y < 900
if (!onScreen(from) || !onScreen(to)) problems.push('a drag end is off screen')
if (from && to) {
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 })
  await page.mouse.up()
}
await page.waitForTimeout(400)
const marks = await page.evaluate(() => ({
  rows: document.querySelectorAll('[data-active-row]').length,
  headings: document.querySelectorAll("[role='columnheader'][data-active-col]").length,
  columnCells: document.querySelectorAll("[role='gridcell'][data-active-col]").length,
  selected: document.querySelectorAll('[data-selected]').length,
}))
await page.screenshot({ path: shot })
await browser.close()
console.log(JSON.stringify({ problems, count, marks }, null, 2))
