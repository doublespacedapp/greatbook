// Does the question mark open a tour, and where?
//
// Two places it can be pressed: inside the sample, where the stores are the sandbox's, and
// in a gradebook of the teacher's own. The first has been reported as opening nothing; this
// says whether it still does, and for which tab.
//
//   pnpm dev                    (in another terminal)
//   node scripts/tour-help-probe.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)

const tabs = ['tab-grades', 'tab-calendar', 'tab-behaviors']
for (const tab of tabs) {
  const tabButton = page.locator(`[data-sandbox] [data-tour="${tab}"]`)
  if ((await tabButton.count()) === 0) {
    console.log(`${tab}: not shown`)
    continue
  }
  await tabButton.click()
  await page.waitForTimeout(600)
  const help = page.locator('[data-sandbox] button[aria-label*="about this tab" i]')
  const byText = page.getByRole('button', { name: /about this tab/i })
  const which = (await help.count()) > 0 ? help : byText
  if ((await which.count()) === 0) {
    console.log(`${tab}: no question mark`)
    continue
  }
  await which.first().click()
  await page.waitForTimeout(800)
  const card = await page.getByRole('dialog').count()
  const title = await page.evaluate(
    () => document.querySelector('[role="dialog"] h2')?.textContent ?? '',
  )
  console.log(`${tab}: ${card > 0 ? `opened "${title}"` : 'opened nothing'}`)
  if (card > 0) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  }
}

console.log(errors.length === 0 ? 'no console errors' : errors.join('\n'))
await browser.close()
