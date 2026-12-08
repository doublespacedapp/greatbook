// Walks a block's hover and the height at which it goes blank, in a real browser.
//
// Two things the suite cannot answer, both about layout: jsdom measures nothing, so it can
// tell you a name is absent but not whether a name that is present is being cut through by
// the block's own bottom edge. The six numbers in the showsName ladders are settled here.
//
//   a short block draws no words at all
//   a block says the whole of itself on hover, and the card lets go again when the pointer
//     moves to the next block
//
//   pnpm dev                    (in another terminal)
//   node scripts/block-hover-walk.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/hover'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
}

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)

const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)
const sandbox = page.locator('[data-sandbox]')

await inSample('tab-calendar').click()
// The tab's chunk has to arrive before anything on it is asked for. Waiting on a control
// rather than sleeping. See the same note in plan-mode-walk.
await sandbox.getByLabel('Show the calendar by').waitFor()
await shot('01-week')

// Every block on the week, with its drawn height and whether it printed any words.
//
// Read off the page rather than worked out from the clock: what matters is the box the
// browser actually laid out, which is the thing the thresholds are about.
const survey = async (label) => {
  const rows = await sandbox.locator('button[data-block-id]').evaluateAll((els) =>
    els.map((el) => ({
      name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30),
      h: Math.round(el.getBoundingClientRect().height),
      // What the eye sees, from a clone with the reader-only spans taken out, so what is
      // left is what is on the
      // screen. Asking each element whether it has text counts the wrappers too, and a
      // wrapper holding nothing but an sr-only span reads as words.
      shows: (() => {
        const copy = el.cloneNode(true)
        for (const n of copy.querySelectorAll('.sr-only')) n.remove()
        return (copy.textContent ?? '').trim() !== ''
      })(),
      // The complaint itself, measured: the block is overflow-hidden, so writing that
      // reaches past the bottom edge is writing a teacher sees cut in half. This is the
      // one thing jsdom cannot answer, and the reason the ladders are settled here.
      cut: el.scrollHeight > el.clientHeight + 1,
      needs: el.scrollHeight + 2,
    })),
  )
  rows.sort((a, b) => a.h - b.h)
  if (rows.length === 0) problems.push(`${label}: no blocks found -- the survey was vacuous`)
  console.log(`\n-- ${label}`)
  for (const r of rows) {
    console.log(
      `${String(r.h).padStart(4)}px  ${r.shows ? 'words' : 'blank'}  ${r.cut ? `CUT needs=${String(r.needs)} ` : '     '}${r.name}`,
    )
  }
  const cut = rows.filter((r) => r.cut)
  if (cut.length > 0) {
    problems.push(`${label}: ${String(cut.length)} blocks print through their own bottom edge`)
  }
  return rows
}

await survey('week, 1366x768')

// The hover, on the shortest block the week has and then on the one after it. Two hovers
// in a row rather than one, because that is the gesture the card has to let go for: the
// pointer moves off the first block and straight onto the next, and the first card must be
// gone and the second must open. A Radix card that holds itself open takes every other
// hover -- see disableHoverableContent and pointer-events-none in ui/tooltip.tsx.
const blocks = sandbox.locator('button[data-block-id]')
const count = await blocks.count()
if (count > 1) {
  await blocks.nth(0).hover()
  await page.waitForTimeout(500)
  await shot('02-hover-first')
  const first = await page.getByRole('tooltip').count()

  await blocks.nth(1).hover()
  await page.waitForTimeout(500)
  await shot('03-hover-second')
  const second = await page.getByRole('tooltip').allTextContents()

  console.log(`\ncards after the first hover: ${String(first)}`)
  console.log(`cards after moving straight to the next: ${String(second.length)}`)
  console.log(`what the second one says: ${JSON.stringify(second)}`)
  if (second.length !== 1) problems.push(`the second hover left ${String(second.length)} cards`)
}

// The day, where the ladder is a different one and a minute is taller.
await inSample('calendar-span-switch').getByRole('button', { name: 'Day', exact: true }).click()
await page.waitForTimeout(700)
// Back to a school day. The walk runs on whatever today is, and today can be a Sunday --
// the week still draws its weekdays, but the day view lands on the empty one and every
// survey after it would measure nothing.
for (let i = 0; i < 7; i++) {
  if ((await sandbox.locator('button[data-block-id]').count()) > 0) break
  await sandbox.getByRole('button', { name: 'Previous day' }).click()
  await page.waitForTimeout(400)
}
await sandbox.locator('button[data-block-id]').first().waitFor()
await shot('04-day')
await survey('day, 1366x768')

// And a tall window, which is what moves both ladders up a step: the scale is fitted to
// the pane, so the roomy and large rungs are only ever exercised on a big monitor.
await page.setViewportSize({ width: 1920, height: 1200 })
await page.waitForTimeout(700)
await shot('05-day-tall')
await survey('day, 1920x1200')

await inSample('calendar-span-switch').getByRole('button', { name: 'Week', exact: true }).click()
await page.waitForTimeout(700)
await sandbox.locator('button[data-block-id]').first().waitFor()
await shot('06-week-tall')
await survey('week, 1920x1200')

console.log(problems.length === 0 ? '\nno console problems' : `\n${problems.join('\n')}`)
await browser.close()
if (problems.length > 0) process.exitCode = 1
