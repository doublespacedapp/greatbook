// The day view's gestures: right-click, sweep, Delete and stretch.
//
// The day had none of these until the week's machinery was pointed at its one column, and
// none of them can be checked in the suite: jsdom lays nothing out, so every block there is
// a point at the origin and a pointer against a rectangle has no rectangle. Needs
// `pnpm dev` running.
//
// Each step settles the screen and measures again, because the ones that open something
// change what is under the pointer: a plain click opens the editor, which covers the day,
// and a sweep to the foot of a tall one scrolls the pane under the pointer. A walk that
// measured once at the top pressed the panel instead of the block and reported every
// gesture after the first as dead.
//
//   node scripts/calendar-day-gestures-walk.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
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
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Day', exact: true }).first().click()
await page.waitForTimeout(800)

const blocks = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-calendar-scroller] [data-block-id]')].map((el) => {
      const box = el.getBoundingClientRect()
      return {
        id: el.getAttribute('data-block-id') ?? '',
        top: Math.round(box.top),
        bottom: Math.round(box.bottom),
        height: Math.round(box.height),
        x: Math.round(box.left + box.width / 2),
      }
    }),
  )
const ringed = () => page.evaluate(() => document.querySelectorAll('.ring-2').length)
const settle = async () => {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}
const topBlock = async () => {
  const all = await blocks()
  const one = all[0]
  if (one === undefined) throw new Error('no blocks on the day')
  return one
}

// Back to a day the class actually meets on. The view opens on today, and today is a
// Saturday often enough that a walk starting there reports the whole day view as empty.
for (let tries = 0; tries < 4 && (await blocks()).length === 0; tries += 1) {
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.waitForTimeout(500)
}
console.log(`blocks on the day: ${String((await blocks()).length)}`)

// A right-click, which picks the block under it and asks about it.
{
  const one = await topBlock()
  await page.mouse.click(one.x, one.top + one.height / 2, { button: 'right' })
  await page.waitForTimeout(500)
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('[data-slot="popover-content"] button')].map(
      (b) => b.textContent,
    ),
  )
  console.log(`right-click: ${JSON.stringify(rows)}`)
  await settle()
}

// A short sweep, and Delete over what it picked up.
{
  const one = await topBlock()
  await page.mouse.move(one.x, one.top - 6)
  await page.mouse.down()
  await page.mouse.move(one.x, one.top + 30)
  const washes = await page.evaluate(
    () => document.querySelectorAll('[data-calendar-scroller] .border-dashed').length,
  )
  await page.mouse.move(one.x, one.top + 120)
  await page.mouse.up()
  await page.waitForTimeout(400)
  console.log(`sweep: ${String(await ringed())} ringed, ${String(washes)} washes mid-drag`)

  await page.keyboard.press('Delete')
  await page.waitForTimeout(500)
  const at = await page.evaluate(() => {
    const menu = document.querySelector('[data-slot="popover-content"]')
    return menu === null ? null : Math.round(menu.getBoundingClientRect().top)
  })
  console.log(`Delete asked at ${String(at)}, topmost block at ${String(one.top)}`)
  await settle()
  await settle()
}

// And a stretch by the bottom edge.
{
  const one = await topBlock()
  await page.mouse.move(one.x, one.bottom - 4)
  await page.mouse.down()
  await page.mouse.move(one.x, one.bottom + 20)
  await page.mouse.move(one.x, one.bottom + 80)
  await page.mouse.up()
  await page.waitForTimeout(500)
  const items = await page.evaluate(() =>
    [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent),
  )
  console.log(`stretch asked: ${JSON.stringify(items)}`)
  if (items.length > 0) {
    await page.getByRole('menuitem', { name: 'Every one, all year' }).click()
    await page.waitForTimeout(600)
  }
  const now = (await blocks()).find((b) => b.id === one.id)
  console.log(`height ${String(one.height)} -> ${String(now?.height)}`)
}

for (const p of problems) console.log(p)
await browser.close()
