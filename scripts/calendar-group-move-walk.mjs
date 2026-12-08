// Picks three blocks out and drags one of them, reporting whether all three went.
//
// jsdom cannot see any of it: the gesture is a pointer against a rectangle, the feedback is
// an outline at a computed top, and there is no layout there for either. Needs `pnpm dev`.
//
//   node scripts/calendar-group-move-walk.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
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

const everyBlock = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-tour="calendar-week"] [data-block-id]')].map((el) => {
      const box = el.getBoundingClientRect()
      return {
        id: el.getAttribute('data-block-id') ?? '',
        date: el.getAttribute('data-block-date') ?? '',
        top: Math.round(box.top),
        height: Math.round(box.height),
        x: Math.round(box.left + box.width / 2),
      }
    }),
  )

const before = await everyBlock()
const day = before[0]?.date
// Three on one day, so one drag is a fair test of whether the other two followed.
const three = before.filter((b) => b.date === day).slice(0, 3)
if (three.length < 3) {
  console.log('need three blocks on one day')
  await browser.close()
  process.exit(1)
}
console.log(`picking three on ${String(day)}`)
// Shift held around the lot of them, not passed as an option: page.mouse.click takes no
// modifiers, so `{ modifiers: ['Shift'] }` is silently ignored and every click replaces the
// selection instead of adding to it -- which reads exactly like the selection being broken.
await page.keyboard.down('Shift')
for (const one of three) {
  await page.mouse.click(one.x, one.top + one.height / 2)
}
await page.keyboard.up('Shift')
await page.waitForTimeout(300)
console.log(
  `ringed: ${String(await page.evaluate(() => document.querySelectorAll('.ring-2').length))}`,
)

// The middle of the first, which is a move rather than a stretch.
const grab = three[0]
const from = grab.top + grab.height / 2
await page.mouse.move(grab.x, from)
await page.mouse.down()
await page.mouse.move(grab.x, from + 20)
await page.mouse.move(grab.x, from + 60)
const ghosts = await page.evaluate(() =>
  [...document.querySelectorAll('[data-tour="calendar-week"] .border-primary.border-2')].map((el) =>
    Math.round(el.getBoundingClientRect().top),
  ),
)
console.log(`ghosts mid-drag: ${String(ghosts.length)} at ${JSON.stringify(ghosts)}`)
await page.mouse.up()
await page.waitForTimeout(400)

const asked = await page.evaluate(() =>
  [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent),
)
console.log(`asked: ${JSON.stringify(asked)}`)
if (asked.length > 0) {
  await page.getByRole('menuitem', { name: 'Every one, all year' }).click()
  await page.waitForTimeout(600)
}

const after = await everyBlock()
for (const b of three) {
  const now = after.find((a) => a.id === b.id && a.date === b.date)
  const moved = now === undefined ? 'gone' : `${String(b.top)} -> ${String(now.top)}`
  console.log(`  ${b.id.slice(-14)}: ${moved}`)
}

for (const p of problems) console.log(p)
await browser.close()
