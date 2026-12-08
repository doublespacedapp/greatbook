// Saves pictures of the notice and the panel a teacher meets when two copies both moved
// on: one of the notice and one of the panel for every case, plus one of a difference that
// has been answered. Needs `pnpm dev` running.
//
//   node scripts/differences-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:5173/differences.html'
const outDir = process.argv[3] ?? 'screens'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

// Four cases, and the page itself says how many it has; asking for one it does not have
// falls back to the first, so the loop is bounded here rather than guessed at.
for (const which of [0, 1, 2, 3]) {
  await page.goto(`${base}?case=${String(which)}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  const story = await page.locator('h1').textContent()
  await page.screenshot({ path: join(outDir, `notice-${String(which)}.png`), fullPage: true })

  const open = page.getByRole('button', { name: 'Review differences' })
  if ((await open.count()) === 0) {
    console.log(`${String(which)}  ${story ?? ''}  ->  no panel to open`)
    continue
  }
  await open.click()
  await page.getByRole('dialog').waitFor()
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(outDir, `panel-${String(which)}.png`) })
  console.log(`${String(which)}  ${story ?? ''}`)

  // And two more of the case with three in it: one answer given, which is the state a
  // teacher spends most of the panel in, and then every one answered.
  //
  // There is no step after the last answer. This page has no file behind it, so the panel
  // stays open with all three lit; in the app the last answer is what applies the set, the
  // notice goes, and a line says both computers' work is now in the gradebook.
  if (which === 1) {
    const keep = page.getByRole('button', { name: 'Keep this one' })
    await keep.first().click()
    await page.waitForTimeout(200)
    await page.screenshot({ path: join(outDir, 'panel-answered.png') })

    for (const i of [1, 2]) await keep.nth(i).click()
    await page.waitForTimeout(200)
    await page.screenshot({ path: join(outDir, 'panel-all-answered.png') })
  }
}

console.log(problems.length === 0 ? '\nno console problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
