// Adds a block through the panel with each of the recurrences, and checks the week
// believes them.
//
// This is the half of recurrence a unit test cannot reach: the panel holds one draft and
// commits it whole, so what a teacher actually gets depends on the controls agreeing with
// whenOf -- and a block saved on no day, or with its dates the wrong way round, is a block
// drawn nowhere and impossible to find again.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-repeat-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/repeat'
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
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)

// The panel, opened from the toolbar so nothing depends on a drag.
await inSample('calendar-add').click()
await page.waitForTimeout(500)
await shot('01-panel-weekdays')

// What a new block defaults to: the day on screen, every week.
const repeats = page
  .getByRole('combobox')
  .filter({ hasText: /On these days|Just once/ })
  .first()
if ((await repeats.count()) === 0) problems.push('the panel offers no Repeats control')

// Every other week, on the day already ticked plus Wednesday. The day on screen comes
// ticked, which is what the drag hands over, so pressing it again would turn it off.
const dayOn = async (name) =>
  (await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')) === 'true'
if (!(await dayOn('Wednesday'))) {
  await page.getByRole('button', { name: 'Wednesday', exact: true }).click()
}
await page.waitForTimeout(200)
if (!(await dayOn('Wednesday'))) problems.push('ticking a day did not turn it on')
const unit = page
  .getByRole('combobox')
  .filter({ hasText: /^(week|weeks|month|months)$/ })
  .first()
if ((await unit.count()) === 0) {
  problems.push('the panel offers no weeks/months unit')
} else {
  // Every 2 weeks: the number first, then the unit, which is the order they read in.
  const howMany = page.getByRole('combobox').filter({ hasText: /^\d+$/ }).first()
  await howMany.click()
  await page.getByRole('option', { name: '2', exact: true }).click()
  await page.waitForTimeout(300)
}
await shot('02-every-other-week')

// A name for it, so the week can be searched for it.
await page
  .getByRole('combobox')
  .filter({ hasText: /Subject|Time out of class|Something else/ })
  .first()
  .click()
await page.getByRole('option', { name: 'Something else' }).click()
await page.waitForTimeout(300)
const label = page.locator('#block-name')
await label.fill('Biweekly club')
await page.getByRole('button', { name: 'Add block', exact: true }).last().click()
await page.waitForTimeout(700)
await shot('03-saved')

// The week it starts in has it; the next does not; the one after does.
const clubShowing = async () => (await page.getByText('Biweekly club').count()) > 0
const forward = page.getByRole('button', { name: 'Next week' })
const thisWeek = await clubShowing()
await forward.click()
await page.waitForTimeout(600)
const nextWeek = await clubShowing()
await forward.click()
await page.waitForTimeout(600)
const weekAfter = await clubShowing()
await shot('04-two-weeks-on')

if (!thisWeek) problems.push('a block added for this week did not appear in it')
if (nextWeek) problems.push('an every-other-week block appeared in the off week')
if (!weekAfter) problems.push('an every-other-week block did not come back')

console.log(`this week ${String(thisWeek)}, next ${String(nextWeek)}, after ${String(weekAfter)}`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
