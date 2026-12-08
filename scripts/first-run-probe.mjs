// What the first-run wizard actually asks, step by step.
//
// A walk that types its way through the wizard has to know the buttons by name, and those
// change as the first screens are reworked -- which is how scripts/tour-walk.mjs came to be
// waiting for a "Next" the first screen had not offered for some time. This prints what is
// on screen at each step so a walk can be written against what is there.
//
//   pnpm dev                    (in another terminal)
//   node scripts/first-run-probe.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
await page.goto(url, { waitUntil: 'networkidle' })

const look = async (what) => {
  await page.waitForTimeout(500)
  const buttons = await page.getByRole('button').allInnerTexts()
  const fields = await page.evaluate(() =>
    [...document.querySelectorAll('input, textarea, select')].map(
      (el) =>
        el.getAttribute('aria-label') ?? el.id ?? el.getAttribute('placeholder') ?? el.tagName,
    ),
  )
  const heading = await page.evaluate(() => document.querySelector('h1, h2')?.textContent ?? '')
  console.log(`\n== ${what}`)
  console.log(`   heading: ${heading}`)
  console.log(`   buttons: ${buttons.map((b) => b.replace(/\s+/g, ' ')).join(' | ')}`)
  console.log(`   fields:  ${fields.join(' | ')}`)
}

await look('the way in')
await page.getByRole('button', { name: 'Start a new gradebook' }).click()
await look('after Start a new gradebook')
const shape = page.getByRole('button', { name: /One class, several subjects/ })
if ((await shape.count()) > 0) {
  await shape.first().click()
  await look('after choosing a shape')
}
await page.getByRole('button', { name: 'Next' }).click()
await look('after Next')
const name = page.getByLabel('Class name')
if ((await name.count()) > 0) {
  await name.fill('Room 12')
  await page.getByRole('button', { name: 'Next' }).click()
  await look('after naming the class')
  const next = page.getByRole('button', { name: /Next|Open gradebook/ })
  if ((await next.count()) > 0) {
    await next.first().click()
    await look('after the students step')
  }
}
await browser.close()
