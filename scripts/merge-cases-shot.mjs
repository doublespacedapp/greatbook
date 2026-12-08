// Saves a screenshot of the merge cases page, and reports anything the browser complained
// about. Needs `pnpm dev` running.
//
//   node scripts/merge-cases-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/merge-cases.html'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 1200 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.screenshot({ path: join(outDir, 'merge-cases.png'), fullPage: true })

const cases = await page.evaluate(() =>
  [...document.querySelectorAll('section')].map((s) => {
    const heading = s.querySelector('h2')?.textContent ?? ''
    const verdict = s.querySelector('.font-semibold:not(h2)')?.textContent ?? ''
    return `${heading}  ->  ${verdict}`
  }),
)
console.log(cases.join('\n'))
console.log(problems.length === 0 ? '\nno console problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
