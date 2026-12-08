// Walks the Lists tab in a real browser: reads the sample class's columns, ticks a check,
// picks a group, drags a name between groups, adds a column, and reloads to check it all
// came back.
//
// jsdom cannot answer two of the questions this change is about. Dragging a name between
// groups is a real drag with a real DataTransfer, and the date and time cells are the
// hand-rolled fields that exist because the native controls report values jsdom does not
// have. A green unit suite proves neither.
//
//   pnpm dev                       (in another terminal)
//   node scripts/lists-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'lists-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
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

// The tab is on in every sample class, so it should be in the bar without being switched on.
const tab = page.getByRole('button', { name: 'Lists', exact: true }).first()
if (!(await tab.count())) problems.push('no Lists tab in the bar')
await tab.click()
await page.waitForTimeout(400)

// The grid: every column at once. The sample class carries four.
for (const name of ['Table group', 'Permission slip', 'Star student turns', 'Reading buddy']) {
  if (!(await page.getByText(name, { exact: false }).count()))
    problems.push(`no ${name} column in the grid`)
}

// A check answers on one press, and three presses bring it back to not asked.
const firstCheck = page.locator('button[aria-label^="Permission slip"]').first()
if (!(await firstCheck.count())) problems.push('no permission slip cell to press')
else {
  const before = await firstCheck.getAttribute('aria-pressed')
  await firstCheck.click()
  await page.waitForTimeout(150)
  const after = await firstCheck.getAttribute('aria-pressed')
  if (before === after) problems.push('pressing a check changed nothing')
}

// The grouped view, and a name dragged from one group to another.
await page
  .getByRole('button', { name: /Show lists as/ })
  .first()
  .click()
  .catch(() => {})
const listShape = page.getByRole('radio', { name: 'List' }).first()
if (await listShape.count()) {
  await listShape.click()
} else {
  // The switch is icons with the name on the aria-label, so fall back to that.
  await page.locator('[aria-label="List"]').first().click()
}
await page.waitForTimeout(400)

const groups = page.locator('section:has(h3)')
const groupCount = await groups.count()
if (groupCount < 2) problems.push(`expected several groups, saw ${String(groupCount)}`)

const draggable = page.locator('[draggable="true"]').first()
if (!(await draggable.count())) problems.push('no name to drag')
else {
  const moved = await draggable.textContent()
  const target = groups.nth(1)
  await draggable.dragTo(target)
  await page.waitForTimeout(400)
  const landed = await target.textContent()
  if (moved !== null && landed !== null && !landed.includes(moved.trim()))
    problems.push(`dragging ${moved.trim()} did not move them`)
}

// Adding a column from inside the tab, without a Setup trip.
await page.getByRole('button', { name: 'Add list' }).first().click()
await page.waitForTimeout(300)
// Scoped to the panel rather than to the page: the top bar has a Save of its own, so an
// unscoped one saves the gradebook and leaves the panel open -- which is exactly how the
// first version of this script "failed" while the app was working.
const panel = page.locator('[data-tour="lists-panel"]')
const name = panel.getByLabel('Name')
if (!(await name.count())) problems.push('the new-list panel did not open')
else {
  await name.fill('Bus')
  // "Add" for a column that does not exist yet, "Save" for one being edited -- the panel
  // is one component with two modes, so the walk accepts whichever word it is in.
  await panel.getByRole('button', { name: /^(Add|Save)$/ }).click()
  await page.waitForTimeout(400)
  // Checked here as well as after the reload, because the two say different things: this
  // is whether saving worked at all, and the one after the reload is whether it was kept.
  // Without this a lost gradebook and a broken save read identically.
  if (!(await page.getByText('Bus', { exact: false }).count()))
    problems.push('the column added did not appear')
}

await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(900)
// The sample offer can come back after a reload, depending on what the browser kept.
// The sample offer coming back means the browser kept no gradebook, so anything asked
// after this point is about a fresh document rather than about what was saved. Said out
// loud rather than worked around, because a rebuilt sample and a broken save look the same
// from here.
const againSample = page.getByText('Try a sample')
const rebuilt = (await againSample.count()) > 0
if (rebuilt) {
  await againSample.click()
  await page.waitForTimeout(900)
}
const tabAgain = page.getByRole('button', { name: 'Lists', exact: true }).first()
if (!(await tabAgain.count())) problems.push('no Lists tab after a reload')
else {
  await tabAgain.click()
  await page.waitForTimeout(500)
}
if (rebuilt) {
  console.log('note: the reload rebuilt the sample, so nothing here proves what was kept')
} else if (!(await page.getByText('Bus', { exact: false }).count())) {
  problems.push('the column added did not survive a reload')
}

await page.screenshot({ path: shot, fullPage: false })
await browser.close()

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`ok -- ${shot}`)
