// The week and the day on a big monitor: how much of the pane they use, how big the words
// are, and whether any of them are cut off.
//
// Every other walk runs at 1366x768, which is the smallest display the app targets and the
// size the minute scale and the type were chosen for. On a larger screen nothing about the
// schedule grew: the hours were a fixed number of pixels each and the names were set in ten
// and twelve pixel type, so a teacher with a 27-inch monitor read a small schedule with half
// the pane empty under it.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-big-screen-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/big'
mkdirSync(outDir, { recursive: true })

// What a big monitor really reports, which is not its panel size: Windows at 150% on a 2560
// by 1440 screen gives the page a 1706 by 960 viewport and at 125% a 2048 by 1152 one. A
// step keyed to the pixel count of the panel would miss the two commonest big screens there
// are.
const sizes = [
  { width: 1366, height: 768 },
  { width: 1706, height: 960 },
  { width: 1920, height: 1080 },
  { width: 2048, height: 1152 },
  { width: 2560, height: 1440 },
]

// The smallest type the schedule may be set in. Ten pixels is what it was; eleven is the
// floor the rest of the app keeps to.
const SMALLEST = 11

const browser = await chromium.launch()
const problems = []

for (const size of sizes) {
  const page = await browser.newPage({ viewport: size })
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.getByText('Try a sample').click()
  await page.waitForTimeout(900)
  await page.locator('[data-sandbox] [data-tour="tab-calendar"]').click()
  await page.waitForTimeout(800)
  const tag = `${String(size.width)}x${String(size.height)}`

  // What the words are set in, and which of them do not fit the box they are in.
  const wordsIn = (scope) =>
    page.evaluate((where) => {
      const root = document.querySelector(where)
      if (root === null) return null
      const sized = (el) => Math.round(parseFloat(getComputedStyle(el).fontSize))
      const labels = [...root.querySelectorAll('button, span, div')].filter(
        (el) => el.children.length === 0 && (el.textContent ?? '').trim().length > 2,
      )
      if (labels.length === 0) return null
      const cut = labels.filter((el) => el.scrollWidth > el.clientWidth + 1)
      return {
        smallest: Math.min(...labels.map(sized)),
        biggest: Math.max(...labels.map(sized)),
        cut: cut.length,
        cutOff: [...new Set(cut.map((el) => (el.textContent ?? '').trim().slice(0, 22)))].slice(
          0,
          5,
        ),
      }
    }, scope)

  const week = await page.evaluate(() => {
    const pane = document.querySelector('[data-sandbox] [data-tour="calendar-week"]')
    if (pane === null) return null
    const column = pane.querySelector('[aria-label^="Mark "]')?.closest('.flex-col')
    const body = column?.lastElementChild ?? null
    const block = [...pane.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Reading'),
    )
    return {
      pane: Math.round(pane.clientHeight),
      drawn: Math.round(body?.getBoundingClientRect().height ?? 0),
      column: Math.round(column?.getBoundingClientRect().width ?? 0),
      block: Math.round(block?.getBoundingClientRect().height ?? 0),
    }
  })
  const weekWords = await wordsIn('[data-sandbox] [data-tour="calendar-week"]')
  await page.screenshot({ path: join(outDir, `week-${tag}.png`) })
  console.log(`${tag} week: ${JSON.stringify(week)}`)
  console.log(`${tag} week words: ${JSON.stringify(weekWords)}`)

  if (week === null) problems.push(`${tag}: no week to measure`)
  else if (week.drawn / week.pane < 0.8) {
    const share = Math.round((week.drawn / week.pane) * 100)
    problems.push(`${tag}: the week covers ${String(share)}% of the pane`)
  }
  if (weekWords !== null && weekWords.smallest < SMALLEST) {
    problems.push(`${tag}: the week sets words as small as ${String(weekWords.smallest)}px`)
  }
  // Cut off only where a column is genuinely narrow. On the smallest display the app targets
  // a day is 143 pixels wide and two blocks sharing a minute are half that, so a name that
  // does not fit is the column being small rather than the app being careless. On anything
  // bigger there is room, and nothing should be trimmed.
  if (size.width >= 1920 && weekWords !== null && weekWords.cut > 0) {
    problems.push(`${tag}: the week cuts off ${weekWords.cutOff.join(', ')}`)
  }

  // And the day, which has its own scale and its own type.
  await page.getByRole('button', { name: 'Day', exact: true }).click()
  await page.waitForTimeout(700)
  const day = await page.evaluate(() => {
    const lane = [...document.querySelectorAll('[data-sandbox] span')].find(
      (s) => s.textContent === 'The class',
    )
    const pane = lane?.closest('.overflow-y-auto')
    const track = pane?.querySelector('.flex > .relative.ml-1')
    if (pane === null || pane === undefined) return null
    return {
      pane: Math.round(pane.clientHeight),
      drawn: Math.round(track?.getBoundingClientRect().height ?? 0),
    }
  })
  const dayWords = await wordsIn('[data-sandbox] .overflow-y-auto')
  await page.screenshot({ path: join(outDir, `day-${tag}.png`) })
  console.log(`${tag} day:  ${JSON.stringify(day)}`)
  console.log(`${tag} day words:  ${JSON.stringify(dayWords)}`)

  if (day !== null && day.drawn / day.pane < 0.8) {
    const share = Math.round((day.drawn / day.pane) * 100)
    problems.push(`${tag}: the day covers ${String(share)}% of its pane`)
  }
  if (dayWords !== null && dayWords.smallest < SMALLEST) {
    problems.push(`${tag}: the day sets words as small as ${String(dayWords.smallest)}px`)
  }
  await page.close()
}

console.log(problems.length === 0 ? '\nno problems' : `\nPROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
