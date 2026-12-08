// Walks copy and paste in the marks grid with the real keyboard shortcuts and the real
// clipboard: types two scores, copies them with Ctrl+C, pastes them one column over with
// Ctrl+V, and reads the cells back.
//
// Written for the clipboard bridge (src/ui/grid/shared/clipboard-bridge.tsx). jsdom sends
// no clipboard event on a chord, so the tests fire the event by hand; only a browser shows
// that the chord itself produces one, and that the keyboard is back on the grid after.
//
//   pnpm dev                                   (in another terminal)
//   node scripts/clipboard-bridge-walk.mjs [chromium|webkit] [url]
import { chromium, webkit } from 'playwright'

const engine = process.argv[2] ?? 'chromium'
const url = process.argv[3] ?? 'http://127.0.0.1:5173/'

const browser = await (engine === 'webkit' ? webkit : chromium).launch()
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
if (engine === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
const page = await context.newPage()
const problems = []
const notes = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'load', timeout: 60000 })
const sample = page.getByText('Try a sample')
const scroller = page.locator('[data-grid-scroller]').first()
await sample.or(scroller).first().waitFor({ timeout: 60000 })
if (await sample.count()) await sample.click()
await scroller.waitFor({ timeout: 10000 })

// The score cells are the ones after the name and grade cells, which the toolbar can hide,
// so they are found by the header row: the first header that is a column of marks.
const rows = scroller.locator('[role="row"]')
const lead = await rows
  .first()
  .locator('[role="columnheader"]')
  .evaluateAll((hs) => hs.findIndex((h) => h.querySelector('[draggable]') !== null))
if (lead < 0) problems.push('no assignment column found')
const cell = (row, col) =>
  rows
    .nth(row + 1)
    .locator('[role="gridcell"]')
    .nth(lead + col)
const focusIsGrid = () =>
  page.evaluate(() => document.activeElement?.hasAttribute('data-grid-scroller') ?? false)

await cell(0, 0).click()
await page.keyboard.type('6')
await page.keyboard.press('Enter')
await page.keyboard.type('7')
await page.keyboard.press('Enter')
await cell(0, 0).click()
await page.keyboard.press('Shift+ArrowDown')
await page.keyboard.press('ControlOrMeta+c')
await page.waitForTimeout(200)
if (!(await focusIsGrid())) problems.push('after copy, the keyboard was not back on the grid')

if (engine === 'chromium') {
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  notes.push(`clipboard after copy: ${JSON.stringify(copied)}`)
  if (copied !== '6\n7') problems.push(`copy put ${JSON.stringify(copied)} on the clipboard`)
}

await cell(0, 1).click()
await page.keyboard.press('ControlOrMeta+v')
await page.waitForTimeout(300)
if (!(await focusIsGrid())) problems.push('after paste, the keyboard was not back on the grid')
const pasted = [(await cell(0, 1).innerText()).trim(), (await cell(1, 1).innerText()).trim()]
notes.push(`cells after paste: ${JSON.stringify(pasted)}`)
if (!pasted[0].startsWith('6') || !pasted[1].startsWith('7'))
  problems.push('the paste did not land in the next column')

// And a key after the chord still reaches the grid.
await page.keyboard.press('ArrowDown')
if (!(await focusIsGrid())) problems.push('an arrow after paste left the grid')

await browser.close()
for (const n of notes) console.log(`note: ${n}`)
for (const p of problems) console.log(`PROBLEM: ${p}`)
console.log(problems.length === 0 ? `${engine}: clipboard walk passed` : `${engine}: failed`)
process.exit(problems.length === 0 ? 0 : 1)
