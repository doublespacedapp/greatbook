// Walks the Schedule tab's three spans in the real app and saves one shot of each.
// Needs `pnpm dev` running.
//
//   node scripts/calendar-spans.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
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
await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
await page.waitForTimeout(600)

// The sample class's week is in September 2026, so step the date back to it rather than
// shooting whatever month today happens to be: an empty calendar proves nothing.
for (const span of ['Day', 'Week', 'Month']) {
  await page.getByRole('button', { name: span, exact: true }).first().click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, `calendar-${span.toLowerCase()}.png`) })
  const seen = await page.evaluate(() => ({
    blocks: document.querySelectorAll('[data-tour="calendar-week"] button').length,
    cells: document.querySelectorAll('[aria-label^="20"]').length,
    strip: document.body.innerText.includes('Now') || document.body.innerText.includes('No school'),
  }))
  console.log(`${span}: ${JSON.stringify(seen)}`)
}

console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
