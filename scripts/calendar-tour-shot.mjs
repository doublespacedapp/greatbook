// Builds a real class with one block in it, then walks the Schedule tab's tour stops
// through the tab's own question mark.
//
// Through a real class rather than the sample, and this is the part worth writing down:
// "Try a sample" at first run opens Room 14 in an in-memory sandbox, and the tour
// reads the gradebook from the outer store -- which in that state has no sections at all.
// So the question mark inside the sample preview starts nothing, and a script that went
// that way reported no problems having checked nothing.
//
// Through the question mark rather than the tour offer, because that is the path that
// reaches the detail stops: the walk through the app leaves them out.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-tour-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/tour'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const step = async (what, run) => {
  try {
    await run()
  } catch (e) {
    // A shot of where it stopped, because every selector in here names a control by the
    // words a teacher reads and those words move.
    await page.screenshot({ path: join(outDir, 'calendar-tour-stuck.png') })
    console.log(`FAILED at ${what}: ${String(e).split('\n')[0]}`)
    console.log(problems.length === 0 ? '' : `PROBLEMS:\n${problems.join('\n')}`)
    await browser.close()
    process.exit(1)
  }
}

await page.goto(url, { waitUntil: 'networkidle' })

// First run, kept short: one class with the subjects its teaching shape brings.
await step('first run', async () => {
  await page.getByRole('button', { name: 'Start a new gradebook' }).click()
  await page.getByText('One class, several subjects').first().click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByLabel('Class name').fill('Room 12')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Open gradebook' }).click()
  await page.waitForTimeout(1000)
})

// A browser with no file yet is asked where the gradebook goes, and no script can work a
// native save dialog. Two refusals is what the screen takes for a wall rather than an
// accident, and then it offers the way through a teacher on a locked-down device gets.
await step('past the place question', async () => {
  const save = page.getByRole('button', { name: 'Save gradebook' })
  if ((await save.count()) === 0) return
  for (let i = 0; i < 2; i += 1) {
    await save.first().click()
    await page.waitForTimeout(500)
  }
  await page.getByRole('button', { name: /Continue without a file/ }).click()
  await page.waitForTimeout(800)
})

// The offer to be shown around, which is over the screen the moment a gradebook opens.
// Waved away rather than taken: what is being checked here is the question mark, and the
// walk through the app leaves the detail stops out.
await step('wave the offer away', async () => {
  const notNow = page.getByRole('button', { name: 'Not now' })
  if ((await notNow.count()) > 0) {
    await notNow.first().click()
    await page.waitForTimeout(400)
  }
})

// The tab is off by default, like its three siblings, so it is switched on the way a
// teacher would: under Class in Setup.
await step('turn the tab on', async () => {
  await page.getByRole('button', { name: 'Setup', exact: true }).first().click()
  await page.getByRole('button', { name: 'Class', exact: true }).first().click()
  await page.getByLabel('Calendar', { exact: true }).click()
  await page.waitForTimeout(400)
})

// One block, through the panel, which is also the only check that adding one works in a
// real browser.
await step('add a block', async () => {
  await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Add block' }).first().click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Add block' }).last().click()
  await page.waitForTimeout(600)
})

const help = page.getByRole('button', { name: /about this tab/i }).first()
await step('open the question mark', async () => {
  await help.click()
  await page.waitForSelector('[role="dialog"]', { timeout: 5000 })
})

// Both the ring and the card slide to where the next stop wants them, so a measurement
// taken the moment a stop opens is a measurement of the journey. Waited for rather than
// slept through: the first version shot the ring mid-flight and reported it around a
// twenty-pixel box in the middle of the week.
const settled = async () => {
  let last = ''
  for (let i = 0; i < 40; i += 1) {
    const now = await page.evaluate(() =>
      [...document.querySelectorAll('.tour-moves')]
        .map((e) => {
          const b = e.getBoundingClientRect()
          return [b.left, b.top, b.width, b.height].map(Math.round).join()
        })
        .join('|'),
    )
    if (now === last && now !== '') return
    last = now
    await page.waitForTimeout(100)
  }
}

let stops = 0
for (let i = 0; i < 12; i += 1) {
  const card = page.locator('[role="dialog"]').first()
  if (!(await card.isVisible().catch(() => false))) break
  await settled()
  stops += 1

  const title = (await card.locator('h2, h3').first().textContent()) ?? `step-${String(i)}`
  const name = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  await page.screenshot({ path: join(outDir, `calendar-tour-${String(i)}-${name}.png`) })

  // The three things a browser can answer and jsdom cannot: the card off the window, the
  // card over what it points at, or a ring around nothing.
  const check = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    // The hole in the dimming, which carries tour-moves as the card does -- the
    // aria-hidden is what tells the two apart, and the card is a dialog rather than
    // hidden from one.
    const ring = document.querySelector('.tour-moves[aria-hidden="true"]')
    const box = dialog?.getBoundingClientRect()
    const lit = ring?.getBoundingClientRect()
    return {
      sawRing: lit !== undefined,
      offWindow:
        box === undefined ||
        box.left < -1 ||
        box.top < -1 ||
        box.right > window.innerWidth + 1 ||
        box.bottom > window.innerHeight + 1,
      // A stop pointing at a whole grid has nowhere beside it to put a card, so covering
      // some of it is the only thing the card can do and is not a fault. Only a hole
      // small enough to have somewhere else is held to this.
      overlaps:
        box !== undefined &&
        lit !== undefined &&
        lit.width > 0 &&
        lit.width * lit.height < window.innerWidth * window.innerHeight * 0.25 &&
        box.left < lit.right &&
        box.right > lit.left &&
        box.top < lit.bottom &&
        box.bottom > lit.top,
      litNothing: lit !== undefined && (lit.width === 0 || lit.height === 0),
    }
  })
  if (check.offWindow) problems.push(`${title}: card off the window`)
  if (check.overlaps) problems.push(`${title}: card over what it points at`)
  if (check.litNothing) problems.push(`${title}: ring around nothing`)
  console.log(`${String(i)}: ${title}${check.sawRing ? '' : ' (no ring)'}`)

  const next = page.getByRole('button', { name: /^Next$/ }).first()
  if (!(await next.isEnabled().catch(() => false))) break
  await next.click()
  await page.waitForTimeout(450)
}

// A walk that reached no stops has checked nothing, and must not report a pass.
if (stops === 0) problems.push('the question mark opened no stops')
console.log(`${String(stops)} stops walked`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
