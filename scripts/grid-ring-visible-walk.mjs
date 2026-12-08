// Walks the ring back to the first column of the grades grid, in a real browser, and
// checks it is somewhere a teacher can see it.
//
// jsdom cannot answer this one at all: it lays nothing out, so every element is at zero by
// zero and "is the ring behind the roster column" has no meaning there. The failure this
// was written for is exactly that -- the frame scrolled the wanted cell to the left edge
// of the scroller, which is underneath the sticky student and grade columns, so the ring
// was on the right cell and invisible, and the teacher typed into a cell they could not
// see.
//
//   pnpm dev                                (in another terminal)
//   node scripts/grid-ring-visible-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'grid-ring-visible-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
const problems = []
const notes = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(900)
} else {
  notes.push('no sample offer on this screen, so this walked whatever gradebook was open')
}

const scroller = page.locator('[data-grid-scroller]').first()
await scroller.waitFor({ timeout: 5000 }).catch(() => {
  problems.push('no grid on this screen')
})

if (problems.length === 0) {
  // Out to the far end of the year first, so that coming back is a real scroll rather
  // than a ring that never left the first screenful. Scrolled rather than keyed: the
  // grades grid keeps its own key handler and has no Home or End.
  await scroller.evaluate((el) => {
    el.scrollLeft = el.scrollWidth
  })
  await page.waitForTimeout(400)
  const wentOut = await scroller.evaluate((el) => el.scrollLeft)
  notes.push(`scrolled out to ${String(Math.round(wentOut))}`)
  if (wentOut === 0) problems.push('the grid never scrolled, so coming back proves nothing')

  // Put the ring on a cell out here, then walk it left to the first column -- which is
  // the move that hid it. Clamped at zero, so pressing past the end is harmless.
  //
  // Chosen by where it sits rather than by its position in the list, and from inside the
  // scroller: the sticky columns are cells too and sit over the content, and the class
  // average is a row of cells outside the scroller altogether, so the last cell in the
  // page is neither a mark nor anything the ring can land on.
  const cells = scroller.locator('[role="gridcell"]')
  const count = await cells.count()
  let outThere = null
  for (let i = count - 1; i >= 0 && outThere === null; i -= 1) {
    const box = await cells.nth(i).boundingBox()
    if (box !== null && box.x > 400) outThere = cells.nth(i)
  }
  if (outThere === null) {
    problems.push('no scrolled cell to start from')
  } else {
    await outThere.click()
    await page.waitForTimeout(200)
  }
  for (let i = 0; i < 80; i += 1) await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(500)

  // Where the ring is, against where the content actually starts. The sticky cells are
  // drawn over the scrolled content, so anything left of their right edge is behind them.
  const ring = page.locator('[data-focused]').first()
  if (!(await ring.count())) {
    problems.push('no ring in the grid after walking left')
  } else {
    const box = await ring.boundingBox()
    const leading = page.locator('[role="rowheader"]').first()
    const behind = await leading.boundingBox()
    if (box === null || behind === null) {
      problems.push('the ring or the roster column has no box to measure')
    } else {
      const coveredTo = behind.x + behind.width
      notes.push(
        `ring at x=${String(Math.round(box.x))}, roster ends at ${String(Math.round(coveredTo))}`,
      )
      if (box.x < coveredTo - 1) {
        problems.push(
          `the ring is behind the sticky columns: x=${String(Math.round(box.x))} is left of ${String(Math.round(coveredTo))}`,
        )
      }
    }
  }
}

await page.screenshot({ path: shot })
for (const note of notes) console.log(`note: ${note}`)
if (problems.length > 0) {
  for (const problem of problems) console.log(`problem: ${problem}`)
  await browser.close()
  process.exit(1)
}
console.log('the ring came back into view clear of the sticky columns')
await browser.close()
