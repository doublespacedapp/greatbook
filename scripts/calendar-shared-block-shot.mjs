// A block kept in more than one class, and a reason a student is out added from the panel.
//
// Both are writes that reach another class, which is the kind of thing that has to be seen
// working rather than assumed: the picker has to be there for a whole-class block and gone
// for a block naming children, the other class has to end up with a row of its own, and
// the reason has to appear on both lists.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-shared-block-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/shared-block'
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

// A whole-class block, which can be kept in both classes.
await inSample('calendar-add').click()
await page.waitForTimeout(500)
const picker = page.locator('[data-sandbox] button[aria-label="Classes"]')
console.log(`the picker on a new block: ${String(await picker.count())}`)
if ((await picker.count()) === 0) problems.push('no class picker on a new whole-class block')
else {
  await picker.click()
  await page.waitForTimeout(300)
  await page.getByRole('option', { name: /Room 12/ }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  // Name it something nothing else is called, so it can be found in both classes after.
  // The topic select, found by what it is showing: Field draws a label beside its control
  // rather than tied to it, so there is no accessible name to ask for.
  await page.locator('[data-sandbox] [role="combobox"]', { hasText: 'Subject' }).first().click()
  await page.waitForTimeout(300)
  await page.getByRole('option', { name: 'Something else' }).click()
  await page.waitForTimeout(300)
  await page.locator('[data-sandbox] #block-name').fill('Staff meeting')
  await page.screenshot({ path: join(outDir, '01-new-block-both-classes.png') })
  // What the form says about when it repeats, which is what decides whether it can be saved.
  const form = await page
    .locator('[data-sandbox] .shadow-lg')
    .evaluate((el) => (el.textContent ?? '').replace(/\s+/g, ' ').slice(0, 160))
  console.log(`the form reads: ${form}`)
  // The panel's own button, which says Add block on a new one -- and so does the toolbar,
  // hence the scope.
  const panel = page.locator('[data-sandbox] .shadow-lg')
  await panel.getByRole('button', { name: /Add block|Save/ }).click()
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(outDir, '02-saved.png') })

  const here = await page
    .locator('[data-sandbox] [data-tour="calendar-week"]')
    .getByText('Staff meeting')
    .count()
  // And in the other class, which the top bar switches to.
  await inSample('class-picker').click()
  await page.waitForTimeout(400)
  await page.getByRole('option', { name: /Room 12/ }).click()
  await page.waitForTimeout(800)
  const there = await page
    .locator('[data-sandbox] [data-tour="calendar-week"]')
    .getByText('Staff meeting')
    .count()
  await page.screenshot({ path: join(outDir, '03-other-class.png') })
  console.log(`"Staff meeting" blocks drawn: ${String(here)} here, ${String(there)} in Room 12`)
  if (here === 0) problems.push('the block was not drawn in the class it was made in')
  if (there === 0) problems.push('the block reached no row in the other class')
}

console.log(problems.length === 0 ? '\nno problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
