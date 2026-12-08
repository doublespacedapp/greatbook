// Walks the Calendar's second reading -- what the class is doing -- in a real browser.
//
// What the suite cannot answer, because each of these is about layout or about one surface
// replacing another:
//
//   the planbook is a table and not a second timetable, and its cards are as tall as what
//     is written in them rather than as long as their block
//   writing in the panel reaches the card behind it
//   setting work from a lesson opens the assignment editor already filled in, with its due
//     date on the next meeting of that block
//   the day is a page of boxes rather than cards, and a day's worth of them is readable at
//     1366x768 without a row collapsing into another
//   what is typed on the day survives stepping off the date and back, which is the whole
//     case for writing on blur rather than on a Save button
//   a lesson dragged by its grip lands on the meeting underneath it
//   the month's dots and figures are legible at the size a cell actually is
//
//   pnpm dev                    (in another terminal)
//   node scripts/plan-mode-walk.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/plan'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
}

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)

// By anchor inside the sandbox, for the reason the other calendar walks give: the
// teacher's own shell is still mounted underneath and carries the same names.
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)
const sandbox = page.locator('[data-sandbox]')

await inSample('tab-calendar').click()
// The tab is lazily loaded, so the chunk has to arrive before anything on it is asked
// for. Waiting on a control rather than sleeping: a sleep reports the view as missing on
// a slow machine and passes on a fast one.
await sandbox.getByLabel('Show the calendar by').waitFor()
await shot('01-schedule')

// Into the plan. Two glyph buttons leading the toolbar, the switch the four data tabs use.
await sandbox.getByRole('button', { name: 'Plan', exact: true }).click()
await page.waitForTimeout(600)

// ----------------------------------------------------------------- the week, and the rail

await sandbox.getByRole('button', { name: 'Week', exact: true }).click()
await page.waitForTimeout(600)
await shot('02-plan-week')

// A card, opened. The first one in the week that has nothing written in it yet.
const firstCard = sandbox.getByText('Add a plan').first()
await firstCard.waitFor()
await firstCard.click()
await page.waitForTimeout(500)
await shot('03-panel-open')

// The two boxes on the rail, and the Save that settles them. The panel holds a draft; the
// day does not, which is the one difference between the two surfaces.
const written = 'Multiply two-digit numbers with the area model'
await sandbox.getByLabel('Objective').fill(written)
await sandbox.getByLabel('Activities').fill('Warm-up, area model on the board, partner practice.')
await sandbox.getByRole('button', { name: 'Save', exact: true }).click()
await page.waitForTimeout(700)
await shot('04-written')

// What was typed has to be on the card behind the panel, not only in the panel.
if ((await sandbox.getByText(written).count()) < 1) {
  problems.push('the plan saved from the panel is not on the card behind it')
}

// Setting work from the lesson. The editor takes the rail and arrives filled in.
await sandbox.getByText(written).first().click()
await page.waitForTimeout(500)
await sandbox.getByRole('button', { name: 'Add assignment' }).first().click()
await page.waitForTimeout(600)
await shot('05-work-from-a-lesson')

await sandbox.getByRole('textbox', { name: 'Name' }).fill('Area model practice')
await sandbox.getByRole('button', { name: 'Add assignment' }).last().click()
await page.waitForTimeout(800)

// Back into the lesson: the work it set is named there, which is the link this whole
// feature exists for.
await sandbox.getByText(written).first().click()
await page.waitForTimeout(600)
if ((await sandbox.getByText('Area model practice').count()) === 0) {
  problems.push('the lesson did not record the work set from it')
}
await shot('05b-work-on-the-lesson')

await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// --------------------------------------------------------------------------------- the day

// The day, which is the page the writing is done on: boxes rather than cards, and no panel
// over the very date being planned.
await sandbox.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(700)
// The day follows whatever date the tab is on, and the suite runs on whatever day it runs
// on -- half of which are weekends. Stepped back to a school day so the shot is of a day
// with blocks in it rather than of a correct but empty Saturday.
for (let back = 0; back < 7; back += 1) {
  const heading = (await sandbox.locator('span.min-w-44').first().textContent()) ?? ''
  if (!/Saturday|Sunday/.test(heading)) break
  await sandbox.getByRole('button', { name: 'Previous day' }).click()
  await page.waitForTimeout(350)
}

// Two rows opened, which is the arrangement that has to stay readable: a day of blocks is
// a page of boxes and the risk is that it stops being one.
const adds = sandbox.getByRole('button', { name: 'Add a plan' })
const toOpen = Math.min(2, await adds.count())
for (let i = 0; i < toOpen; i += 1) await adds.first().click()
await page.waitForTimeout(500)
await shot('06-plan-day')

if ((await sandbox.getByRole('button', { name: 'Save', exact: true }).count()) > 0) {
  problems.push('the day has a Save button: its boxes are supposed to write on blur')
}

// Typed, left, and still there after stepping off the date and back. This is the whole
// case for writing on blur, and the thing a unit test proves least convincingly.
const onTheDay = 'Compare fractions with unlike denominators'
const objective = sandbox.getByLabel('Objective').first()
await objective.fill(onTheDay)
await page.keyboard.press('Tab')
await page.waitForTimeout(600)
await sandbox.getByRole('button', { name: 'Next day' }).click()
await page.waitForTimeout(500)
await sandbox.getByRole('button', { name: 'Previous day' }).click()
await page.waitForTimeout(700)
if ((await sandbox.getByText(onTheDay).count()) === 0) {
  problems.push('what was typed on the day did not survive stepping off the date and back')
}
await shot('07-day-writing-kept')

// Closed again. A row at rest shows the whole of what its lesson says -- the objective,
// the activities, the work and the codes -- rather than the objective alone, and the whole
// of it takes a press to open the boxes back up.
// Scoped to the row itself, because the walk left a second one open beside it and the
// day's boxes all carry the same label.
const firstRow = sandbox.locator('[data-meeting]').first()
await firstRow.getByRole('button', { name: 'Done' }).click()
await page.waitForTimeout(500)
if ((await firstRow.getByText(onTheDay).count()) === 0) {
  problems.push('a closed row does not show what its lesson says')
}
if ((await firstRow.getByLabel('Objective').count()) > 0) {
  problems.push('pressing Done left the boxes open')
}
await shot('07b-day-row-closed')

// And back in by pressing the writing itself, which is the only way in there is.
await firstRow.getByText(onTheDay).click()
await page.waitForTimeout(500)
if ((await firstRow.getByLabel('Objective').count()) === 0) {
  problems.push('pressing a closed row did not open its boxes')
}

// Dragged by its grip onto the meeting below it. The grip is the handle and the row is the
// target, so that selecting text inside a box is still possible.
const grip = sandbox.getByLabel('Drag to move').first()
const rows = sandbox.locator('[data-meeting]')
if ((await grip.count()) > 0 && (await rows.count()) > 1) {
  await grip.dragTo(rows.nth(1))
  await page.waitForTimeout(700)
  await shot('08-day-after-a-drag')
} else {
  problems.push('no grip and a second row to drag between')
}

// ------------------------------------------------------------------------------- the month

await sandbox.getByRole('button', { name: 'Month', exact: true }).click()
await page.waitForTimeout(700)
await shot('09-plan-month')

// A run of dates dragged across the month, and the toolbar button that follows it. The
// gesture is a real pointer drag here, which is the half a jsdom test cannot reach.
const cells = sandbox.locator('[data-date]')
if ((await cells.count()) > 6) {
  const from = await cells.nth(0).boundingBox()
  const to = await cells.nth(2).boundingBox()
  if (from && to) {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(500)
    await shot('10-month-run-picked')
    if ((await sandbox.getByRole('button', { name: /Mark \d+ school days/ }).count()) === 0) {
      problems.push('dragging a run of dates in the plan month did not reach the Mark button')
    }
  }
} else {
  problems.push('the plan month drew no dated cells')
}

// And back to the schedule, which must still be the schedule: the mode is a way of
// reading the calendar, not a change to it.
await sandbox.getByRole('button', { name: 'Schedule', exact: true }).click()
await page.waitForTimeout(600)
await shot('11-back-to-schedule')

await browser.close()

if (problems.length > 0) {
  console.error(`\n${String(problems.length)} problem(s):`)
  for (const p of problems) console.error(`  ${p}`)
  process.exit(1)
}
console.log(`\nwrote screens to ${outDir}`)
