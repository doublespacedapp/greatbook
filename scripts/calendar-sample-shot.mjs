// The sample class, which is two classes.
//
// It was one for a long time, and everything about the app that is between classes was
// invisible in it: nothing to switch to in the top bar, nothing for "Other classes" to
// draw, no day off kept in two places, no pull-out two classes share. This walks the
// sample and reports what a teacher would find there, so the second class cannot quietly
// stop being part of it.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-sample-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/sample'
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
await page.screenshot({ path: join(outDir, '01-week.png') })

// Which classes the sample holds, off the picker in the top bar.
await inSample('class-picker').click()
await page.waitForTimeout(400)
const classes = await page.locator('[role="option"]').allInnerTexts()
console.log(`classes: ${classes.join(' | ')}`)
if (classes.length < 2) problems.push('the sample has fewer than two classes to switch between')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// The other class drawn behind this one's week, which is the reason the second class is
// there: two classes at the same time is a real afternoon and the app has to show it.
await inSample('calendar-other-classes').click()
await page.waitForTimeout(400)
const offered = await page.locator('[role="dialog"] label, [role="dialog"] button').allInnerTexts()
console.log(`other classes offered: ${offered.join(' | ')}`)
const other = page.locator('[role="dialog"] label').first()
if ((await other.count()) === 0) problems.push('no other class offered behind the week')
else {
  await other.click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, '02-with-other-class.png') })
  const borrowed = await page.evaluate(() => {
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    if (grid === null) return 0
    // By the name printed on them: a borrowed block carries its class's name because an
    // unlabeled block in another class's color is one a teacher reads as their own.
    return [...grid.querySelectorAll('button')].filter((b) =>
      (b.textContent ?? '').includes('Room 12'),
    ).length
  })
  console.log(`blocks drawn from the other class: ${String(borrowed)}`)
  if (borrowed === 0) problems.push('the other class was turned on and drew nothing')
}

// And the day off both classes keep, which is one row each joined by a copy group.
await page.getByRole('button', { name: 'Month', exact: true }).click()
await page.waitForTimeout(600)
await page.screenshot({ path: join(outDir, '03-month.png') })
const shared = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('[data-sandbox] [aria-label^="2026-"]')]
  return cells.filter((c) => (c.textContent ?? '').includes('No school')).length
})
console.log(`days marked No school this month: ${String(shared)}`)

console.log(problems.length === 0 ? '\nno problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
