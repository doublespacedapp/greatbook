// Opens the app on the sample class, goes to the Data tab, switches to the Behaviors source, and
// saves a screenshot of the "Time lost to behaviors" card for the room and for one child.
// Needs a dev server running.
//
//   node scripts/trends-behavior-missed-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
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

await page.getByRole('button', { name: 'Data', exact: true }).first().click()
await page.waitForTimeout(500)
// The sample's log is in the first quarter, and the tab opens on the one today falls in.
await page.getByRole('button', { name: 'Dates' }).first().click()
await page.getByRole('radio', { name: 'All dates' }).click()
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
const behaviors = page.getByRole('tab', { name: 'Behaviors', exact: true }).first()
if (!(await behaviors.isVisible().catch(() => false))) {
  console.log('no Behaviors source -- is the behaviors tab on for this class?')
  await page.screenshot({ path: join(outDir, 'trends-app.png') })
  await browser.close()
  process.exit(1)
}
await behaviors.click()
await page.waitForTimeout(500)

await page.getByRole('tab', { name: 'Whole class' }).first().click()
await page.waitForTimeout(300)
await page.screenshot({ path: join(outDir, 'behaviors-missed-class.png'), fullPage: true })

await page.getByRole('tab', { name: 'One student' }).first().click()
await page.waitForTimeout(300)
await page.getByRole('combobox', { name: 'Student' }).click()
await page.getByRole('option', { name: 'Okafor, Maya' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: join(outDir, 'behaviors-missed-student.png'), fullPage: true })

// What the card actually drew, so a green suite and an empty screen cannot be confused.
const seen = await page.evaluate(() => {
  const heading = [...document.querySelectorAll('h2')].find((h) =>
    h.textContent?.startsWith('Time lost to behaviors'),
  )
  const card = heading?.closest('section')
  return {
    title: heading?.textContent ?? null,
    note: card?.querySelector('h2 + span')?.textContent ?? null,
    rows: [...(card?.querySelectorAll('li') ?? [])].map((li) => li.textContent ?? ''),
  }
})
console.log(JSON.stringify(seen))
console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)

await browser.close()
