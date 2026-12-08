// Saves a screenshot of one or more mockup screens from docs/ux/canvas, straight off the
// file system -- no dev server, because the canvas is static HTML.
//
//   node scripts/canvas-shot.mjs ScheduleWeek ScheduleDay
//   node scripts/canvas-shot.mjs            # every .dc.html in the canvas
import { mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const canvas = resolve('docs/ux/canvas')
const outDir = 'screens'
mkdirSync(outDir, { recursive: true })

const asked = process.argv.slice(2)
const files =
  asked.length > 0
    ? asked.map((a) => (a.endsWith('.dc.html') ? a : `${a}.dc.html`))
    : readdirSync(canvas).filter((f) => f.endsWith('.dc.html'))

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

for (const file of files) {
  await page.goto(pathToFileURL(join(canvas, file)).href, { waitUntil: 'load' })
  await page.waitForTimeout(250)
  const name = file.replace('.dc.html', '.png')
  await page.screenshot({ path: join(outDir, name) })
  console.log(`shot ${name}`)
}

console.log(problems.length === 0 ? 'no console problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
