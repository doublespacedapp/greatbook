// Screenshots the Plan tab mockups so the layout can be checked rather than assumed.
// The artboards are 1366x768 static HTML, so this needs no dev server.
//
// Run with: node scripts/plan-mockup-shot.mjs
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const canvas = resolve(here, '../docs/ux/canvas')
const out = process.argv[2] ?? join(tmpdir(), 'greatbook-plan-shots')
mkdirSync(out, { recursive: true })

const screens = ['PlanWeek', 'PlanLesson', 'PlanDay', 'PlanMonth']

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })

for (const name of screens) {
  await page.goto(pathToFileURL(join(canvas, `${name}.dc.html`)).href)
  await page.waitForLoadState('networkidle')
  const shot = join(out, `${name}.png`)
  await page.screenshot({ path: shot })

  // The one failure a screenshot hides: content taller than the artboard is simply cut
  // off, and a card that overflowed its column looks like a card that is merely short.
  const overflow = await page.evaluate(() => {
    const d = document.documentElement
    return { w: d.scrollWidth, h: d.scrollHeight }
  })
  const bad = overflow.w > 1366 || overflow.h > 768
  console.log(`${name}: ${shot}${bad ? `  OVERFLOW ${overflow.w}x${overflow.h}` : ''}`)
}

await browser.close()
