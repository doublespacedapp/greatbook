// Marks a day from the week's heading and names a run of days in the month, in a real
// browser, and shoots each step.
//
// The sample class rather than a wizard class, because what is being looked at is a week
// with something in it: Room 14 has one and a class made in four clicks does not.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-marks-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/marks'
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
await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
await page.waitForTimeout(700)

// The week: Tuesday's heading, then a note on it.
await page.getByRole('button', { name: 'Mark Tuesday' }).click()
await shot('01-week-heading-open')
const note = page.getByRole('textbox', { name: 'Day note' })
await note.fill('Picture day')
// Blurred rather than submitted, which is when a note is written -- and the only way to
// find out whether the box is inside something that swallows the blur.
await page.keyboard.press('Tab')
await page.waitForTimeout(500)
await page.keyboard.press('Escape')
await shot('02-week-note-written')
const onTuesday = await page.getByText('Picture day').count()
if (onTuesday === 0) problems.push('the note did not reach the week')

// The Day view, stepping off the day that has the note, which is where the note box
// stays mounted while the date under it changes. The week's heading cannot show this --
// a popover throws its contents away every time it closes, so it looks right either way.
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(500)
const dayNote = page.getByRole('textbox', { name: 'Day note' })
const nextDay = page.getByRole('button', { name: 'Next day' })
// Monday, where the box is empty, onto Tuesday, where it must pick the note up.
await nextDay.click()
await page.waitForTimeout(500)
if ((await dayNote.inputValue()) !== 'Picture day') {
  problems.push('stepping onto the day did not bring its note with it')
}
// And on again, where it must put it back down.
await nextDay.click()
await page.waitForTimeout(500)
const carried = await dayNote.inputValue()
if (carried !== '') problems.push(`the next day opened holding "${carried}"`)
await page.getByRole('button', { name: 'Week', exact: true }).click()
await page.waitForTimeout(500)

// No school, on a day, from the week.
await page.getByRole('button', { name: 'Mark Thursday' }).click()
await page.getByRole('button', { name: 'No school', exact: true }).click()
await page.waitForTimeout(500)
await page.keyboard.press('Escape')
await shot('03-week-day-closed')

// The month: a run of dates dragged across, then one name for all of them.
await page.getByRole('button', { name: 'Month', exact: true }).click()
await page.waitForTimeout(600)
const cells = page.locator('[role="button"][aria-label^="2026-09-2"]')
const from = cells.nth(1)
const to = cells.nth(4)
await from.hover()
await page.mouse.down()
await to.hover()
await page.mouse.up()
await shot('04-month-run-chosen')
const bar = await page.getByText(/school days? chosen/).count()
if (bar === 0) problems.push('dragging across dates chose nothing')
const monthNote = page.getByRole('textbox', { name: 'Day note' })
if ((await monthNote.count()) === 0) {
  problems.push('the month offers no way to name the days it chose')
} else {
  await monthNote.fill('Book fair')
  await page.keyboard.press('Tab')
}
await page.waitForTimeout(600)
await shot('05-month-named')
if ((await page.getByText('Book fair').count()) < 2) {
  problems.push('the name did not reach every day of the run')
}

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
