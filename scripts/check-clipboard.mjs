// Drives the grid in a real browser to check the parts jsdom cannot: that Ctrl+C and
// Ctrl+V reach the system clipboard, that a drag paints a block, that Ctrl+Z takes a
// whole paste back in one step, and that the top bar's four symbols render.
//
//   pnpm vite --port 5199 --strictPort      (in another terminal)
//   node scripts/check-clipboard.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5199/'
const outDir = process.argv[3] ?? 'screens/clipboard'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
await context.grantPermissions(['clipboard-read', 'clipboard-write'])
const page = await context.newPage()
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(1000)
}

const report = {}

// The four tool buttons, by the words they carry as their names.
report.toolButtons = {}
for (const name of ['Undo', 'Redo', 'Backup', 'Settings']) {
  const b = page.getByRole('button', { name, exact: true })
  report.toolButtons[name] = (await b.count())
    ? {
        found: true,
        disabled: await b.first().isDisabled(),
        hasSvg: (await b.first().locator('svg').count()) > 0,
      }
    : { found: false }
}

const cell = (row, col) =>
  page
    .locator(`[role="row"]`)
    .nth(row)
    .locator('[role="gridcell"]')
    .nth(col + 1)

const textOf = (row, col) => cell(row, col).innerText()

// A drag across two rows and two columns.
await cell(1, 0).hover()
await page.mouse.down()
await cell(1, 1).hover()
await cell(2, 1).hover()
await page.mouse.up()
report.selectedAfterDrag = await page.locator('[role="gridcell"][data-selected]').count()
await page.screenshot({ path: join(outDir, '01-block-selected.png') })

// Copy it, and read what actually landed on the system clipboard.
await page.keyboard.press('Control+c')
report.clipboardAfterCopy = await page.evaluate(() => navigator.clipboard.readText())

// Type known values somewhere else, copy them, and paste them over the block.
report.before = [await textOf(1, 0), await textOf(1, 1), await textOf(2, 0), await textOf(2, 1)]
await page.evaluate(() => navigator.clipboard.writeText('1\t2\n3\t4'))
await cell(1, 0).click()
await page.keyboard.down('Shift')
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowRight')
await page.keyboard.up('Shift')
await page.keyboard.press('Control+v')
await page.waitForTimeout(400)
report.afterPaste = [await textOf(1, 0), await textOf(1, 1), await textOf(2, 0), await textOf(2, 1)]
await page.screenshot({ path: join(outDir, '02-after-paste.png') })

// One Ctrl+Z should put all four back.
await page.keyboard.press('Control+z')
await page.waitForTimeout(400)
report.afterUndo = [await textOf(1, 0), await textOf(1, 1), await textOf(2, 0), await textOf(2, 1)]
report.undoRestoredAll =
  JSON.stringify(report.afterUndo) === JSON.stringify(report.before) ? 'yes' : 'no'

// And Ctrl+Y should put the paste back again.
await page.keyboard.press('Control+y')
await page.waitForTimeout(400)
report.afterRedo = [await textOf(1, 0), await textOf(1, 1), await textOf(2, 0), await textOf(2, 1)]

await page.locator('header').screenshot({ path: join(outDir, '03-top-bar.png') })
report.problems = problems
console.log(JSON.stringify(report, null, 2))
await browser.close()
