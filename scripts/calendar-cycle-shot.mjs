// Puts a class on an A-G rotation the way a middle or high school teacher would, and
// checks that the week then reads in the school's own words rather than in numbers.
//
// The sample class, switched onto a cycle: what is being looked at is whether the four
// answers a rotation needs -- that it rotates, how long it is, what the days are called,
// and where it is pinned -- can all be given, and whether the week believes them.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-cycle-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/cycle'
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

// By anchor rather than by name, because "Schedule" names both the tab in the strip and
// the row in Setup's rail, and only the anchors tell them apart. Inside the sandbox,
// because the teacher's own shell is still mounted underneath and carries both too.
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await inSample('tab-setup').click()
await inSample('setup-calendar').click()
await page.waitForTimeout(600)
await shot('01-weekly')

// It rotates, and it is seven days long.
//
// One button rather than a dropdown of two: a class either runs a cycle or does not, and
// when timetables went there was no longer a schedule row for 'every week' to be a property
// of. The walk waited on the old dropdown and failed at this step until it was rewritten.
await page.getByRole('button', { name: 'Uses a cycle' }).click()
await page.waitForTimeout(500)
const days = page.getByRole('textbox', { name: 'Days in the cycle' })
await days.fill('7')
await page.keyboard.press('Tab')
await page.waitForTimeout(600)
await shot('02-seven-days')

// A to G, which is the whole point: a school that says "Day C" must not be shown "3".
const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
for (const [i, letter] of letters.entries()) {
  const box = page.getByRole('textbox', { name: `Day ${String(i + 1)} of the cycle` })
  if ((await box.count()) === 0) {
    problems.push(`no box for day ${String(i + 1)} of a seven-day cycle`)
    break
  }
  await box.fill(letter)
  await page.keyboard.press('Tab')
  await page.waitForTimeout(250)
}
await shot('03-named-a-to-g')

// Pinned: the cycle starts on a date, and that date is a named day.
const startsAs = page
  .getByRole('combobox')
  .filter({ hasText: /^[A-G]$/ })
  .first()
if ((await startsAs.count()) === 0) {
  problems.push('the cycle cannot be pinned to a named day')
} else {
  await startsAs.click()
  await page.getByRole('option', { name: 'C', exact: true }).click()
  await page.waitForTimeout(500)
}
await shot('04-pinned')

// And the week, which is where a teacher reads it back. Five columns of a seven-day
// rotation are five different cycle days, so the headings must be letters and must not
// repeat within one week.
await inSample('tab-calendar').click()
await page.waitForTimeout(800)
await shot('05-week-on-a-cycle')
const heads = await page.evaluate(() =>
  [...document.querySelectorAll('[aria-label^="Mark "]')].map((e) => (e.textContent ?? '').trim()),
)
const named = heads.filter((h) => letters.includes(h.slice(0, 1)) && h.length <= 12)
if (named.length < 5) {
  problems.push(`the week heads its columns ${JSON.stringify(heads)}, not with the cycle's days`)
}
if (new Set(named).size !== named.length) {
  problems.push(`a seven-day rotation repeated a day inside one week: ${JSON.stringify(named)}`)
}

// And the month, which is where a rotation is read across weeks rather than inside one.
// A calendar that does not say which day is which is a calendar a teacher on a cycle
// cannot use, and it is the one place the date alone is already known.
await page.getByRole('button', { name: 'Month', exact: true }).click()
await page.waitForTimeout(800)
await shot('06-month-on-a-cycle')
const onDates = await page.evaluate(() =>
  [...document.querySelectorAll('[role="button"][aria-label^="2026-09-1"]')].map((e) =>
    (e.textContent ?? '').slice(0, 4),
  ),
)
if (!onDates.some((t) => letters.some((l) => t.includes(l)))) {
  problems.push(`the month names no cycle day: ${JSON.stringify(onDates)}`)
}

console.log(`week heads: ${JSON.stringify(heads)}`)

// And the other class, which can join this cycle once it runs one of the same length.
//
// A rotation is the school's rather than the class's, but it is joined and never written:
// the picker will not tick a class that runs no cycle, because a cycle is something a
// teacher says about a class. So the other class is given one first -- with its days named
// differently on purpose, since what the two share is the six or seven steps and not the
// words for them.
const cycleFor = async (label) => {
  await inSample('class-picker').click()
  await page.waitForTimeout(400)
  await page.getByRole('option', { name: label }).click()
  await page.waitForTimeout(800)
  // Setup first: switching class does not keep the rail where it was.
  await inSample('tab-setup').click()
  await page.waitForTimeout(500)
  await inSample('setup-calendar').click()
  await page.waitForTimeout(600)
}

await cycleFor(/Room 12/)
const theirSwitch = page.getByRole('button', { name: 'Uses a cycle' })
if ((await theirSwitch.count()) > 0) {
  await theirSwitch.click()
  await page.waitForTimeout(500)
  await page.getByRole('textbox', { name: 'Days in the cycle' }).fill('7')
  await page.keyboard.press('Tab')
  await page.waitForTimeout(600)
  for (const [i, name] of ['1', '2', '3', '4', '5', '6', '7'].entries()) {
    const box = page.getByRole('textbox', { name: `Day ${String(i + 1)} of the cycle` })
    await box.fill(name)
    await page.keyboard.press('Tab')
  }
  await page.waitForTimeout(500)
}
await shot('05-the-other-class-own-cycle')

// Back to Room 14, and tick the other class.
await cycleFor(/Room 14/)
const classPicker = page.locator('[data-sandbox] button[aria-label="Classes"]')
if ((await classPicker.count()) === 0) problems.push('no class picker on the rotation')
else {
  await classPicker.click()
  await page.waitForTimeout(400)
  const offered = await page.locator('[role="option"]').allInnerTexts()
  console.log(`classes offered: ${offered.map((o) => o.replace(/\s+/g, ' ')).join(' | ')}`)
  await page.getByRole('option', { name: /Room 12/ }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  await shot('06-shared-with-the-other-class')

  await cycleFor(/Room 12/)
  const theirs = await page.evaluate(() => {
    const days = document.querySelector('[data-sandbox] input[aria-label="Days in the cycle"]')
    const names = [...document.querySelectorAll('[data-sandbox] input[aria-label^="Day "]')].map(
      (el) => el.value,
    )
    const picker = document.querySelector('[data-sandbox] button[aria-label="Classes"]')
    return {
      days: days?.value ?? '',
      names,
      sharedWith: (picker?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    }
  })
  console.log(`the other class: ${JSON.stringify(theirs)}`)
  await shot('07-the-other-class')
  // Its own words for the days, and the same number of them: the group joins step to step.
  if (theirs.names.join('') !== '1234567') {
    problems.push(`the other class's day names became ${theirs.names.join(',')}`)
  }
  if (theirs.days !== '7') problems.push(`the other class runs a ${theirs.days}-day cycle`)
  if (!theirs.sharedWith.includes('Room 14')) {
    problems.push(`the other class does not read as shared: "${theirs.sharedWith}"`)
  }
}

console.log(`week heads: ${JSON.stringify(heads)}`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
