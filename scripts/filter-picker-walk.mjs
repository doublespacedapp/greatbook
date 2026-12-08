// Walks the filters a teacher can choose several things in, in a real browser: opens the
// grades toolbar's Subject picker, ticks two subjects, and checks the trigger counts them
// and the list stayed open; then does the same on the behaviors log and checks the Kind
// dropdown beside it.
//
// jsdom cannot answer what this is about. The control is a popover over a command list
// whose trigger borrows a Select's classes, so whether it opens from the right element,
// sits in the toolbar row without overlapping, and stays open through a second tick are
// all questions about layout and pointer events.
//
//   pnpm dev                            (in another terminal)
//   node scripts/filter-picker-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'filter-picker.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
const report = {}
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

const triggerText = async (name) =>
  (await page.getByRole('button', { name, exact: true }).first().textContent())?.trim()

// The grades grid's Subject picker.
report.subjectAtRest = await triggerText('Subject')
await page.getByRole('button', { name: 'Subject', exact: true }).first().click()
await page.waitForTimeout(250)
report.subjectOptions = await page.locator('[role="option"]').count()

// By name, not by position: once something is chosen the picker puts an "All" row at the
// top of the list, so an index that meant Reading a moment ago now means Math.
await page.getByRole('option', { name: 'Math', exact: true }).click()
await page.waitForTimeout(200)
report.afterOne = await triggerText('Subject')
// Still open, which is the point: a second choice without reopening.
report.stillOpen = (await page.locator('[role="option"]').count()) > 0
// And the way back to everything, which appears only now that something is chosen.
report.allRowAppeared = (await page.getByRole('option', { name: 'All', exact: true }).count()) > 0

await page.getByRole('option', { name: 'Reading', exact: true }).click()
await page.waitForTimeout(200)
report.afterTwo = await triggerText('Subject')

// The grade column, which shows one subject's grade and says why it is empty otherwise.
const gradeCell = page.getByRole('gridcell').first()
report.gradeCellWithTwo = (await gradeCell.textContent())?.trim()

await page.screenshot({ path: shot })

// Back to every subject, through the row the picker offers for it.
report.optionsBeforeAll = await page
  .locator('[role="option"]')
  .evaluateAll((els) => els.map((el) => el.textContent?.trim()))
try {
  await page.getByRole('option', { name: 'All', exact: true }).click({ timeout: 4000 })
  await page.waitForTimeout(200)
  report.afterAll = await triggerText('Subject')
} catch (e) {
  report.afterAll = `could not click All: ${String(e).split('\n')[0]}`
}
await page.keyboard.press('Escape')
await page.waitForTimeout(200)

// The behaviors log: the pickers, and the Kind dropdown that is not one.
await page.getByRole('button', { name: 'Behaviors', exact: true }).first().click()
await page.waitForTimeout(400)
// The layout switch is a pair of buttons, not radios.
const listSwitch = page.getByRole('button', { name: 'List', exact: true })
if (await listSwitch.count()) {
  await listSwitch.first().click()
  await page.waitForTimeout(500)
}
report.behaviorsToolbar = await page
  .locator('button, [role="combobox"], input')
  .evaluateAll((els) =>
    els
      .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? '')
      .filter((t) => t !== ''),
  )
report.sortGone = !report.behaviorsToolbar.some((t) => t.includes('Sort'))

// The same two kinds the calendar offers, as the same picker, so this is a button rather
// than a Select's combobox.
const kind = page.getByRole('button', { name: 'Kind', exact: true })
report.kindPresent = (await kind.count()) > 0
if (report.kindPresent) {
  report.kindAtRest = (await kind.first().textContent())?.trim()
  await kind.first().click()
  await page.waitForTimeout(250)
  report.kindOptions = await page
    .locator('[role="option"]')
    .evaluateAll((els) => els.map((el) => el.textContent?.trim()))
  await page.getByRole('option', { name: 'Interfering', exact: true }).click()
  await page.waitForTimeout(300)
  report.kindAfterOne = (await kind.first().textContent())?.trim()
  await page.getByRole('option', { name: 'Desired', exact: true }).click()
  await page.waitForTimeout(300)
  report.kindAfterTwo = (await kind.first().textContent())?.trim()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
}

// The calendar's overlay, which is the one picker whose empty list means nothing drawn.
await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
await page.waitForTimeout(500)
// The last one, not the first: the tab strip has a Behaviors button too, and clicking that
// leaves the calendar altogether.
const named = page.getByRole('button', { name: 'Behaviors', exact: true })
report.behaviorsButtons = await named.count()
const overlay = named.last()
report.overlayPresent = report.behaviorsButtons > 1
if (report.overlayPresent) {
  report.overlayAtRest = (await overlay.textContent())?.trim()
  await overlay.click()
  await page.waitForTimeout(250)
  report.overlayOptions = await page
    .locator('[role="option"]')
    .evaluateAll((els) => els.map((el) => el.textContent?.trim()))
  const marks = async () => (await page.locator('[data-behavior-mark]').count()) > 0
  report.marksBeforeTicking = await marks()
  await page.getByRole('option', { name: 'Interfering', exact: true }).click()
  await page.waitForTimeout(300)
  report.overlayAfterOne = (await overlay.textContent())?.trim()
  await page.getByRole('option', { name: 'Desired', exact: true }).click()
  await page.waitForTimeout(300)
  report.overlayAfterTwo = (await overlay.textContent())?.trim()
  report.marksAfterTicking = await marks()
  await page.screenshot({ path: shot.replace('.png', '-calendar.png') })
  await page.keyboard.press('Escape')
}

report.problems = problems
report.screenshot = shot
console.log(JSON.stringify(report, null, 2))
await browser.close()
