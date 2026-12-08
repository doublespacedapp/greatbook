// Screenshots of the two screens a teacher meets before they have a gradebook: the fork,
// the fork with "Open an existing gradebook" open, and the screen that names the gradebook
// and makes its file.
//
// jsdom has no layout, so these are the only way to see whether a panel built for Settings
// sits well inside a card built for first run.
//
//   pnpm dev                       (in another terminal)
//   node scripts/way-in-shots.mjs [url] [outDir]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? '.'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)

const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true })
}

await shot('way-in-fork')

// The half with the license panel in it, which is the one in question.
const already = page.getByRole('button', { name: 'Open an existing gradebook' })
if (await already.count()) {
  await already.click()
  await page.waitForTimeout(400)
  await shot('way-in-already')
}

// And the naming screen, reached by walking the wizard through.
await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Start a new gradebook' }).click()
await page.getByRole('button', { name: 'Next' }).click()
await page.getByLabel('Class name').fill('Room 12')
await page.getByRole('button', { name: 'Next' }).click()
await page.getByRole('button', { name: 'Open gradebook' }).click()
await page.waitForTimeout(900)
await shot('choose-a-place')

console.log(JSON.stringify({ problems, wrote: outDir }, null, 2))
await browser.close()
