// Alt-drawing in the away half, in the week and in the day.
//
// Three things to see, none of them visible to jsdom: the box being drawn appears in the
// half of the column the drag was made in rather than among the lessons, the frozen preview
// stays there while the editor is open, and the editor opens with Where already set to it.
// Needs `pnpm dev` running.
//
//   node scripts/calendar-draw-away-walk.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
const sample = page.getByRole('button', { name: /sample|example/i }).first()
if (await sample.isVisible().catch(() => false)) {
  await sample.click()
  await page.waitForTimeout(1200)
}
await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
await page.waitForTimeout(800)

// Which track a box is in, told by where it sits against the two tracks' own boxes. The
// whole question here is which side of the divider something is drawn on, so it is answered
// by measuring rather than by reading a class name off the thing being tested.
const trackOf = (marker) =>
  page.evaluate((mark) => {
    const tracks = [...document.querySelectorAll('[data-calendar-track]')]
    const box = document.querySelector(mark)
    if (box === null) return 'nothing drawn'
    const r = box.getBoundingClientRect()
    const held = tracks.find((t) => {
      const b = t.getBoundingClientRect()
      return r.left >= b.left - 2 && r.right <= b.right + 2
    })
    return held?.getAttribute('data-calendar-track') ?? 'neither'
  }, marker)

// A point in an away track, at a minute nothing is drawn on.
const awaySpot = (nth) =>
  page.evaluate((which) => {
    const away = [...document.querySelectorAll('[data-calendar-track="away"]')][which]
    if (away === undefined) return null
    const box = away.getBoundingClientRect()
    const taken = [...away.querySelectorAll('[data-block-id]')].map((el) =>
      el.getBoundingClientRect(),
    )
    for (let y = box.top + 30; y < box.bottom - 60; y += 8) {
      if (!taken.some((r) => y >= r.top - 14 && y <= r.bottom + 14)) {
        return { x: Math.round(box.left + box.width / 2), y: Math.round(y) }
      }
    }
    return null
  }, nth)

const drawAway = async (at) => {
  await page.keyboard.down('Alt')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x, at.y + 25)
  const drawnIn = await trackOf('.border-primary.border-2')
  await page.mouse.move(at.x, at.y + 55)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.waitForTimeout(600)
  // The frozen one is the pressable copy, which is how it is told from a live drag.
  const previewIn = await trackOf('button.border-primary.border-2')
  const where = await page.evaluate(() =>
    [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map(
      (el) => el.textContent,
    ),
  )
  return { drawnIn, previewIn, where }
}

const weekAt = await awaySpot(1)
if (weekAt === null) {
  console.log('week: no free minute in an away track')
} else {
  const week = await drawAway(weekAt)
  console.log(`week: ghost in ${week.drawnIn}, preview in ${week.previewIn}`)
  console.log(`week: editor says ${JSON.stringify(week.where)}`)
}

// And the same in the day, where drawing is new.
//
// The editor is closed with its own Cancel and not with Escape. Left open it covers the
// view, so the drag below lands on the panel and does nothing -- and the Where it then reads
// is the week's answer still sitting there, which is the same word and looks like a pass.
const cancel = page.getByRole('button', { name: 'Cancel' }).first()
if (await cancel.isVisible().catch(() => false)) await cancel.click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Day', exact: true }).first().click()
await page.waitForTimeout(800)
// The view opens on today, which is a Saturday often enough to leave the day empty.
for (let tries = 0; tries < 4 && (await awaySpot(0)) === null; tries += 1) {
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.waitForTimeout(500)
}
const dayAt = await awaySpot(0)
if (dayAt === null) {
  console.log('day: no free minute in the away track')
} else {
  const inDay = await drawAway(dayAt)
  console.log(`day: ghost in ${inDay.drawnIn}, preview in ${inDay.previewIn}`)
  console.log(`day: editor says ${JSON.stringify(inDay.where)}`)
}

for (const p of problems) console.log(p)
await browser.close()
