// The hours control: typed, obeyed, remembered, and undone.
//
// Four things a test in jsdom cannot answer. Whether a teacher can actually type into the
// two boxes; whether the popover is wide enough to hold the whole of a TimeField; whether
// the grid really redraws on the hours it was given; and whether the answer survives
// switching span, switching class and a reload.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-hours.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/hours'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)

// The hours the grid is drawn on, read off the time axis rather than off any internal
// state: the first and last labels down the left are what a teacher actually sees.
const axis = () =>
  page.evaluate(() => {
    const labels = [...document.querySelectorAll('[data-sandbox] *')]
      .filter((el) => el.children.length === 0)
      .map((el) => (el.textContent ?? '').trim())
      .filter((t) => /^\d{1,2}:\d{2}\s?(AM|PM)$/.test(t))
    return { first: labels[0] ?? '', last: labels[labels.length - 1] ?? '', count: labels.length }
  })

const before = await axis()
console.log(`default axis: ${JSON.stringify(before)}`)

const open = async () => {
  await inSample('calendar-hours').first().click()
  await page.waitForTimeout(400)
}

// Typed, digit by digit through the real boxes, which is the thing that was broken.
await open()
await page.screenshot({ path: join(outDir, '01-popover.png') })

const card = page.locator('[role="dialog"]').first()
const hourBoxes = card.getByLabel(/hour/i)
const minuteBoxes = card.getByLabel(/minute/i)
console.log(
  `boxes in the popover: ${String(await hourBoxes.count())} hour, ${String(await minuteBoxes.count())} minute`,
)
if ((await hourBoxes.count()) < 2) problems.push('the popover does not hold two time fields')

const type = async (which, hour, minute, half) => {
  await hourBoxes.nth(which).fill('')
  await hourBoxes.nth(which).type(hour, { delay: 60 })
  await minuteBoxes.nth(which).fill('')
  await minuteBoxes.nth(which).type(minute, { delay: 60 })
  await card.getByRole('button', { name: half, exact: true }).nth(which).click()
  await page.waitForTimeout(300)
}

await type(0, '9', '00', 'AM')
await type(1, '2', '00', 'PM')
await page.waitForTimeout(500)
await page.screenshot({ path: join(outDir, '02-typed.png') })

// What the boxes read back, so a failure says whether typing or committing broke.
const typed = await page.evaluate(() => {
  const card = document.querySelector('[role="dialog"]')
  if (card === null) return []
  return [...card.querySelectorAll('input')].map((i) => i.value)
})
console.log(`boxes read back: ${JSON.stringify(typed)}`)
if (typed.join('') === '') problems.push('nothing could be typed into the boxes')

// Every part of the field inside the card, which is what w-72 broke.
const fits = await page.evaluate(() => {
  const card = document.querySelector('[role="dialog"]')
  if (card === null) return null
  const box = card.getBoundingClientRect()
  const out = [...card.querySelectorAll('button, input')]
    .map((el) => ({ t: (el.textContent ?? el.value ?? '').trim(), r: el.getBoundingClientRect() }))
    .filter((e) => e.r.right > box.right + 1 || e.r.left < box.left - 1)
    .map((e) => e.t)
  return out
})
console.log(`controls hanging outside the card: ${JSON.stringify(fits)}`)
if (fits !== null && fits.length > 0) problems.push(`outside the popover: ${fits.join(', ')}`)

// Clear is there before anything is typed, which is the other thing asked for.
const clears = await card.getByRole('button', { name: /clear/i }).count()
console.log(`clear buttons in the popover: ${String(clears)}`)
if (clears < 2) problems.push('a Clear button is missing')

await page.keyboard.press('Escape')
await page.waitForTimeout(500)

const after = await axis()
console.log(`axis on 9:00-2:00: ${JSON.stringify(after)}`)
if (after.first === before.first && after.last === before.last) {
  problems.push('the grid did not redraw on the hours it was given')
}

// The same hours on the day, and on the month's bars.
for (const span of ['Day', 'Month', 'Week']) {
  await page.getByRole('button', { name: span, exact: true }).first().click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(outDir, `03-${span.toLowerCase()}.png`) })
}
const kept = await axis()
console.log(`axis after three spans: ${JSON.stringify(kept)}`)
if (kept.first !== after.first) problems.push('the hours did not survive switching span')

// Written down, which is what makes them survive a restart.
//
// Read out of storage rather than by reloading the page: "Try a sample" is a sandbox that
// does not outlive a reload, and its class ids are made fresh each time, so a reload here
// would prove nothing either way. What can be checked is that the preference was stored
// against the class, keyed by its id -- which is what a real gradebook reopens on.
const stored = await page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (key === null) continue
    const raw = localStorage.getItem(key)
    if (raw === null || !raw.includes('calendarHours')) continue
    try {
      const held = JSON.parse(raw)
      return held?.state?.calendarHours ?? held?.calendarHours ?? null
    } catch {
      return null
    }
  }
  return null
})
console.log(`stored hours: ${JSON.stringify(stored)}`)
const held = Object.values(stored ?? {})
if (held.length === 0) {
  problems.push('the hours were not written to storage')
} else if (held[0]?.from === undefined || held[0]?.to === undefined) {
  problems.push(`the stored hours are incomplete: ${JSON.stringify(held[0])}`)
}

// One end on its own: clearing the start leaves the end set, and the start goes back to the
// default rather than to nothing.
await open()
await card.getByRole('button', { name: /clear/i }).nth(0).click()
await page.waitForTimeout(600)
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const oneEnd = await axis()
console.log(`axis with only the end set: ${JSON.stringify(oneEnd)}`)
if (oneEnd.first !== before.first) {
  problems.push(`clearing the start did not restore the default start: ${JSON.stringify(oneEnd)}`)
}
// Against the hour that was typed, not against the reading taken earlier: that one was
// padded out to fill the pane, and with only one end set there is more window to start with
// and so less padding. The end being kept is the thing under test.
if (!oneEnd.last.startsWith('2:00')) {
  problems.push(`clearing the start also lost the end: ${JSON.stringify(oneEnd)}`)
}
await page.screenshot({ path: join(outDir, '04-one-end.png') })

// And clearing both is back to the default, with no Reset button to press.
await open()
if ((await card.getByRole('button', { name: /^Reset$/ }).count()) > 0) {
  problems.push('a Reset button is still there; each end clears on its own')
}
await card.getByRole('button', { name: /clear/i }).nth(1).click()
await page.waitForTimeout(600)
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const cleared = await axis()
console.log(`axis with both cleared: ${JSON.stringify(cleared)}`)
if (cleared.first !== before.first || cleared.last !== before.last) {
  problems.push(
    `clearing both did not restore the default: ${JSON.stringify(cleared)} vs ${JSON.stringify(before)}`,
  )
}
await page.screenshot({ path: join(outDir, '05-cleared.png') })

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
