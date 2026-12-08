// Photographs the five screens the marks were put on, so they can be looked at rather
// than reasoned about.
//
//   pnpm dev                  (in another terminal)
//   node scripts/brand-shots.mjs [url] [outDir]
//
// Temporary, in the sense that it exists to check one change. It lives here rather than
// in a scratch folder because scripts/ is where a script that drives the app belongs, and
// because the next person to move a mark will want to run it again.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? join('screens', 'brand')

mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 1366, height: 800 },
  deviceScaleFactor: 2,
})

const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
  console.log(`wrote ${name}.png`)
}

await page.goto(url, { waitUntil: 'networkidle' })

// The way in, which is the screen carrying the full lockup.
await shot('way-in')

// Into the sample class, which is the only route to the app that invents nothing.
const sample = page.getByRole('button', { name: /sample|show me/i }).first()
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(1200)
  await shot('top-bar')

  // Settings, for the About block and the studio mark under it.
  const settings = page.getByRole('button', { name: 'Settings', exact: true }).first()
  if (await settings.count()) {
    await settings.click()
    await page.waitForTimeout(800)
    const about = page.getByText('About', { exact: true }).first()
    if (await about.count()) await about.scrollIntoViewIfNeeded()
    await shot('about')
  }
}

await browser.close()
