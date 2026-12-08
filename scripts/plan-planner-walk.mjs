// Walks "Add to planner" in a real browser over the sample class: recess is left out of Plan,
// and a repeating block taken out from the block panel leaves Plan and comes back.
//
// The unit tests cover the rule and the panel's save. What this adds is the path a teacher
// takes: the control sits in the block panel beside Where, a repeating block's Save asks
// which occurrences, and the Plan week redraws without the block.
//
// Over the sandbox, so it proves reachability and nothing about reopening a saved file: the
// sample is never written to storage.
//
//   pnpm dev                                (in another terminal)
//   node scripts/plan-planner-walk.mjs [url] [prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const prefix = process.argv[3] ?? 'plan-planner'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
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

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
const sample = page.getByText('Try a sample')
await sample.first().waitFor({ timeout: 30000 })
await sample.first().click()
await page.waitForTimeout(900)

const sandbox = page.locator('[data-sandbox]')
await sandbox.locator('[data-tour="tab-calendar"]').click()
await sandbox.getByLabel('Show the calendar by').waitFor({ timeout: 20000 })

const planWeek = async () => {
  await sandbox.getByRole('button', { name: 'Plan', exact: true }).click()
  await sandbox.getByRole('button', { name: 'Week', exact: true }).click()
  await sandbox.getByText('Add a plan').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(400)
}
const countIn = async (name) => sandbox.getByText(name, { exact: true }).count()

// ------------------------------------------------------------ recess, left out in the sample
await planWeek()
say(
  `Plan week: ${String(await countIn('Recess'))} recess, ${String(await countIn('Writing'))} writing`,
)
if ((await countIn('Recess')) > 0) problems.push('recess is drawn in Plan')
if ((await countIn('Writing')) === 0)
  problems.push('writing is not drawn in Plan, so the check proves nothing')
await page.screenshot({ path: `${prefix}-week.png` })

// ------------------------------------------- a repeating block taken out from the block panel
const setWriting = async (answer) => {
  await sandbox.getByRole('button', { name: 'Schedule', exact: true }).click()
  await sandbox.getByRole('button', { name: 'Week', exact: true }).click()
  const block = sandbox.getByRole('button', { name: /^Writing/ }).first()
  await block.waitFor({ timeout: 20000 })
  await block.click()
  await sandbox.getByText('Add to planner').waitFor({ timeout: 10000 })
  await sandbox.getByRole('tab', { name: answer, exact: true }).click()
  await page.screenshot({ path: `${prefix}-panel-${answer}.png` })
  await sandbox.getByRole('button', { name: 'Save', exact: true }).click()
  // A repeating block asks which of its occurrences the change is for.
  const every = page.getByText('All occurrences', { exact: true })
  if (await every.count()) await every.first().click()
  await page.waitForTimeout(500)
}

await setWriting('No')
await planWeek()
say(`after No: ${String(await countIn('Writing'))} writing in Plan`)
if ((await countIn('Writing')) > 0) problems.push('writing is still drawn in Plan after No')
await page.screenshot({ path: `${prefix}-week-without-writing.png` })

await setWriting('Yes')
await planWeek()
say(`after Yes: ${String(await countIn('Writing'))} writing in Plan`)
if ((await countIn('Writing')) === 0) problems.push('writing did not come back to Plan after Yes')

await browser.close()
if (problems.length > 0) {
  console.log('\nPROBLEMS')
  for (const p of problems) console.log(`  ${p}`)
  process.exit(1)
}
console.log('\nno problems')
