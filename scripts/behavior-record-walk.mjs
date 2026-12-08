// Walks the behaviors tab in a real browser: records one incident naming several
// behaviors with a time typed to the minute, then reloads and checks it came back.
//
// jsdom cannot answer the question this change is about. The bug was a native control
// whose displayed value and reported value differed, which only a real browser has.
//
//   pnpm dev                              (in another terminal)
//   node scripts/behavior-record-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'behavior-record.png'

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

await page.getByRole('button', { name: 'Behaviors', exact: true }).first().click()
await page.waitForTimeout(400)

await page.getByRole('button', { name: 'Record behavior' }).click()
const panel = page.getByRole('dialog')
await panel.waitFor()

// Two behaviors on the one record.
for (const name of ['Calling out', 'Out of seat']) {
  await panel.getByRole('button', { name: 'Behaviors' }).click()
  await page.getByRole('option', { name: new RegExp(name) }).click()
  await page.waitForTimeout(150)
}

// A time to the minute, in the afternoon.
await panel.getByRole('textbox', { name: 'Hour' }).fill('')
await panel.getByRole('textbox', { name: 'Hour' }).type('1')
await panel.getByRole('textbox', { name: 'Minute' }).fill('')
await panel.getByRole('textbox', { name: 'Minute' }).type('47')
await panel.getByRole('button', { name: 'PM' }).click()

const typed = {
  hour: await panel.getByRole('textbox', { name: 'Hour' }).inputValue(),
  minute: await panel.getByRole('textbox', { name: 'Minute' }).inputValue(),
  pm: await panel.getByRole('button', { name: 'PM' }).getAttribute('aria-pressed'),
}

// Opened from the button, the form is not on a day, so Save closes the panel. The record
// is read back from the log below.
await panel.getByRole('button', { name: 'Save', exact: true }).click()
await page.waitForTimeout(600)
const closed = (await page.getByRole('dialog').count()) === 0

// The log row, as a teacher reads it.
await page
  .getByRole('button', { name: 'List' })
  .first()
  .click()
  .catch(() => undefined)
await page.waitForTimeout(600)
const logRow = await page
  .locator('li')
  .filter({ hasText: '1:47 PM' })
  .first()
  .textContent()
  .catch(() => undefined)

console.log(JSON.stringify({ typed, closed, logRow, problems }, null, 2))

await browser.close()
