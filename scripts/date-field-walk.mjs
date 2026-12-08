// Walks the new date field in a real browser, in the three places its layout and its
// popover are hardest: a panel, a row of grading periods, and inside another popover.
//
// jsdom answers none of this. Three boxes and a calendar button have to sit on one line
// in every column they are put in, and the calendar in the date filter opens as a
// popover on top of the filter's own popover -- which either works or dismisses the thing
// it was opened from, and only a real browser can say which.
//
//   pnpm dev                        (in another terminal)
//   node scripts/date-field-walk.mjs [url] [prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const prefix = process.argv[3] ?? 'date-field'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(900)
}

// Whether a field's boxes sit on one line. Three boxes that wrap in a narrow column is the
// failure this is watching for, and it is invisible to every test that reads values.
// The calendar counts as part of the field, so it has to be on the line too: a calendar
// button sitting under the date reads as a second field rather than as part of this one.
const onOneLine = async (scope, label) => {
  const pattern =
    label === '' ? /^(month|day|year)$/i : new RegExp(`^${label} (month|day|year)$`, 'i')
  const tops = await scope.getByRole('textbox', { name: pattern }).evaluateAll((els) =>
    els.map((e) => {
      // Midpoints rather than tops: a 40px button centered beside a 45px box starts
      // higher up while sitting on the same line, so tops would report a wrap that is
      // not there.
      const middle = (el) => {
        const box = el.getBoundingClientRect()
        return Math.round(box.top + box.height / 2)
      }
      const row = e.closest('div')
      const calendar = row?.querySelector('button[aria-label="Choose from a calendar"]')
      return [middle(e), calendar === null || calendar === undefined ? null : middle(calendar)]
    }),
  )
  const lines = new Set(tops.flat().filter((t) => t !== null))
  return {
    boxes: tops.length,
    withCalendar: tops.every(([, c]) => c !== null),
    sameLine: lines.size === 1,
  }
}

// 1. A panel: typing a whole date into the first box.
await page.getByRole('button', { name: 'Behaviors', exact: true }).first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Record behavior' }).click()
const panel = page.getByRole('dialog')
await panel.waitFor()

await panel.getByRole('textbox', { name: 'Month' }).fill('10/19/2026')
await page.waitForTimeout(300)
const panelDate = {
  month: await panel.getByRole('textbox', { name: 'Month' }).inputValue(),
  day: await panel.getByRole('textbox', { name: 'Day' }).inputValue(),
  year: await panel.getByRole('textbox', { name: 'Year' }).inputValue(),
}
const panelRow = await onOneLine(panel, '')

// The calendar, opened from inside the sheet.
await panel.getByRole('button', { name: 'Choose from a calendar' }).click()
await page.waitForTimeout(300)
const calendarInPanel = await page.getByRole('button', { name: '2026-10-21' }).count()
await page.screenshot({ path: `${prefix}-panel.png` })
await page.keyboard.press('Escape')
await page.waitForTimeout(200)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// 2. A row of grading periods: the compact form, in a 240px column.
await page.getByRole('button', { name: 'Setup', exact: true }).first().click()
await page.waitForTimeout(600)
const periods = page.getByText('Grading periods')
if (await periods.count()) await periods.first().scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
const periodRow = await onOneLine(page, 'Quarter 1 ends')
await page.screenshot({ path: `${prefix}-periods.png`, fullPage: true })

// 3. The date filter: a calendar popover on top of the filter's own popover.
await page.getByRole('button', { name: 'Behaviors', exact: true }).first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Dates' }).click()
await page.waitForTimeout(300)
await page.getByRole('radio', { name: 'Custom range' }).click()
await page.waitForTimeout(300)
const filterRow = await onOneLine(page, 'From')
await page.getByRole('button', { name: 'Choose from a calendar' }).first().click()
await page.waitForTimeout(400)
// The question: is the filter still open behind its own calendar?
const filterStillOpen = await page.getByRole('radio', { name: 'Custom range' }).isVisible()
const calendarInFilter = await page.getByRole('button', { name: 'Previous month' }).isVisible()
await page.screenshot({ path: `${prefix}-filter.png` })

console.log(
  JSON.stringify(
    {
      panelDate,
      panelRow,
      calendarInPanel,
      periodRow,
      filterRow,
      filterStillOpen,
      calendarInFilter,
      problems,
    },
    null,
    2,
  ),
)

await browser.close()
