// What the three tracks look like with nothing in them.
//
// Every day of the sample class has a pull-out, so no screenshot ever shows an empty
// out-of-class rail, and the all-in track is never bare either. Both are reachable in one
// press -- narrow the week to a child who is never pulled out -- and a weekend and a
// not-meeting day empty everything at once. This walk goes to each of those and reports
// what is drawn, so an empty track has to be looked at rather than imagined.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-empty-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/empty'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const notes = []
page.on('pageerror', (e) => notes.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)
// The filter has no tour anchor of its own; its label is the app's word for one child.
const studentFilter = () => page.locator('[data-sandbox] [aria-label="Student"]')

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)

// Per column: what each of the three tracks holds, and how much width it takes whether or
// not it holds anything.
const tracks = () =>
  page.evaluate(() => {
    const grid = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    if (grid === null) return null
    const columns = [...grid.querySelectorAll('[aria-label^="Mark "]')].map((head) => {
      const column = head.closest('.flex-col')
      const body = column?.lastElementChild ?? null
      const lanes = [...(body?.children ?? [])]
      const width = (el) => (el === undefined ? 0 : Math.round(el.getBoundingClientRect().width))
      return {
        day: (head.textContent ?? '').trim().slice(0, 12),
        // The lanes in the order the column lays them out: all-in, the class, out of class.
        here: { n: lanes[0]?.children.length ?? 0, w: width(lanes[0]) },
        // The class track carries the hour lines as children, so count the buttons.
        klass: { n: lanes[1]?.querySelectorAll('button').length ?? 0, w: width(lanes[1]) },
        out: { n: lanes[2]?.querySelectorAll('button').length ?? 0, w: width(lanes[2]) },
        says: lanes.length < 2 ? (body?.textContent ?? '').trim() : '',
      }
    })
    return columns
  })

const report = async (what, file) => {
  const seen = await tracks()
  await page.screenshot({ path: join(outDir, file) })
  console.log(`\n${what}`)
  for (const c of seen ?? []) {
    console.log(
      c.says === ''
        ? `  ${c.day.padEnd(12)} all-in ${String(c.here.n)} (${String(c.here.w)}px)  class ${String(c.klass.n)} (${String(c.klass.w)}px)  out ${String(c.out.n)} (${String(c.out.w)}px)`
        : `  ${c.day.padEnd(12)} says "${c.says}"`,
    )
  }
  return seen ?? []
}

await report('the week as it comes', '01-week.png')

// A child who is never pulled out, which empties the rail on all five days at once.
await studentFilter().click()
await page.waitForTimeout(300)
const options = await page.locator('[role="option"]').allInnerTexts()
console.log(`\nstudents: ${options.join(' | ')}`)
let emptied = null
for (const name of options.slice(1)) {
  await page.locator('[role="option"]', { hasText: name }).first().click()
  await page.waitForTimeout(500)
  const seen = await tracks()
  if ((seen ?? []).every((c) => c.says !== '' || c.out.n === 0)) {
    emptied = name
    break
  }
  await studentFilter().click()
  await page.waitForTimeout(300)
}
if (emptied === null) notes.push('no student in the sample has an empty rail, so it went unseen')
else {
  const seen = await report(`narrowed to ${emptied}, whose rail is empty`, '02-empty-rail.png')
  for (const c of seen) {
    if (c.says === '' && c.out.n === 0 && c.out.w > 0) {
      notes.push(`${c.day}: an empty out rail still takes ${String(c.out.w)}px`)
    }
    if (c.says === '' && c.here.n === 0 && c.here.w > 0) {
      notes.push(`${c.day}: an empty all-in track still takes ${String(c.here.w)}px`)
    }
  }
}

// And the day, which has an empty rail of its own and an aside beside it.
await page.getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(600)
await page.screenshot({ path: join(outDir, '03-day-empty-rail.png') })
const aside = await page.evaluate(() => {
  const el = [...document.querySelectorAll('[data-sandbox] aside')].at(-1)
  if (el === undefined) return null
  return { w: Math.round(el.getBoundingClientRect().width), says: (el.textContent ?? '').trim() }
})
console.log(`\nday aside: ${JSON.stringify(aside)}`)

// A weekend, which no week column ever shows: the week draws Monday to Friday.
for (let i = 0; i < 5; i += 1) {
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.waitForTimeout(200)
}
await page.waitForTimeout(500)
await page.screenshot({ path: join(outDir, '04-saturday.png') })
const saturday = await page.evaluate(() => {
  const main = document.querySelector('[data-sandbox] main') ?? document.body
  return (main.textContent ?? '').includes('Not a school day')
    ? 'Not a school day'
    : (main.textContent ?? '').slice(0, 120)
})
console.log(`\nsaturday says: ${saturday}`)

console.log(notes.length === 0 ? '\nnothing to note' : `\nNOTES:\n${notes.join('\n')}`)
await browser.close()
