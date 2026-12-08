// Walks the guided tour in a real browser and saves a screenshot of every stop, with a
// report of anything that looks wrong.
//
// The tour is the one part of the app jsdom cannot check: whether a stop actually has
// something under the spotlight, and whether the card sits beside it rather than off the
// window, are questions about layout, and jsdom lays nothing out.
//
//   pnpm dev                    (in another terminal)
//   node scripts/tour-walk.mjs [url] [outDir]
import { mkdirSync, writeFileSync } from 'node:fs'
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

await page.goto(url, { waitUntil: 'networkidle' })

// Whichever source the tour picks, this walks it. Two runs are interesting: a gradebook
// the wizard has just made, which gets the sample class, and one with work in it, which
// gets its own.
const mode = process.env.TOUR_MODE ?? 'wizard'

if (mode === 'wizard') {
  // Straight through the wizard, leaving the class empty.
  //
  // Written against what the screens ask now rather than what they asked when this was
  // first written: the way in used to open on the shape question and now offers three ways
  // in before it, so this waited for a Next that was two presses away and the walk had been
  // failing at its first step in both modes. scripts/first-run-probe.mjs prints the steps,
  // for the next time they move.
  await page.getByRole('button', { name: 'Start a new gradebook' }).click()
  await page
    .getByRole('button', { name: /One class, several subjects/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Class name').fill('Room 12')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Open gradebook' }).click()
  // And past the screen that asks where the gradebook should be kept. Saving opens the
  // computer's own file dialog, which a headless browser cannot answer, so the walk takes
  // the way out the screen offers a teacher whose computer will not open one either.
  await page.waitForTimeout(600)
  const carryOn = page.getByRole('button', { name: /Continue without a file/ })
  for (let i = 0; i < 2 && (await carryOn.count()) === 0; i += 1) {
    await page.getByRole('button', { name: 'Save gradebook' }).click()
    await page.waitForTimeout(800)
  }
  if ((await carryOn.count()) > 0) await carryOn.click()
} else {
  await page.getByText('Try a sample').click()
}
await page.waitForTimeout(1200)

// How the tour is asked for, which differs by mode.
//
// After the wizard it is offered under the top bar. Inside a sample there is no offer --
// the teacher went looking rather than being invited -- and the way in is the question mark
// at the end of a tab's toolbar, which runs that tab's own stops. That path is worth
// walking for itself: it is the one that has to reach into the sample's stores rather than
// the teacher's own, and it opened nothing at all until it did.
if (mode === 'wizard') {
  const offer = page.getByRole('button', { name: 'Take a tour' })
  if ((await offer.count()) === 0) problems.push('the tour was never offered')
  await page.screenshot({ path: join(outDir, `00-${mode}-offer.png`) })
  await offer.first().click()
} else {
  await page.locator('[data-sandbox] [data-tour="tab-calendar"]').click()
  await page.waitForTimeout(700)
  const help = page.getByRole('button', { name: /about this tab/i })
  if ((await help.count()) === 0) problems.push('no question mark on the tab')
  await page.screenshot({ path: join(outDir, `00-${mode}-offer.png`) })
  await help.first().click()
}

const report = { mode, problems, stops: [] }

// Every stop, until the card says Done and it is pressed.
for (let i = 1; i <= 30; i += 1) {
  const card = page.getByRole('dialog')
  await card.waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForTimeout(350)

  const seen = await page.evaluate(() => {
    const card = document.querySelector('[role="dialog"][aria-modal="true"]')
    const spot = document.querySelector('[style*="9999px"]')
    const rect = (el) => {
      if (el === null) return null
      const r = el.getBoundingClientRect()
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]
    }
    const cardRect = rect(card)
    const spotRect = rect(spot)
    const inside =
      cardRect === null
        ? false
        : cardRect[0] >= 0 &&
          cardRect[1] >= 0 &&
          cardRect[0] + cardRect[2] <= innerWidth &&
          cardRect[1] + cardRect[3] <= innerHeight
    // Which named element the spotlight is actually sitting on, which is the thing
    // worth checking: a stop pointing at nothing would still draw a card.
    //
    // By matching rectangles rather than asking what is under the middle of it. The
    // blocker that swallows pointer events covers the whole window on purpose, so
    // elementFromPoint always answers "the blocker" and can never see past it.
    const under =
      spotRect === null
        ? null
        : ([...document.querySelectorAll('[data-tour]')]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              // The spotlight is inset a few pixels around what it points at.
              return (
                Math.abs(r.left - 3 - spotRect[0]) <= 2 &&
                Math.abs(r.top - 3 - spotRect[1]) <= 2 &&
                Math.abs(r.width + 6 - spotRect[2]) <= 2 &&
                Math.abs(r.height + 6 - spotRect[3]) <= 2
              )
            })
            .map((el) => el.getAttribute('data-tour'))[0] ??
          // A stop spotlighting a row of controls covers the union of them, which
          // matches none of them on its own, so fall back to what it encloses.
          [...document.querySelectorAll('[data-tour]')]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return (
                r.width > 0 &&
                r.left >= spotRect[0] - 4 &&
                r.top >= spotRect[1] - 4 &&
                r.right <= spotRect[0] + spotRect[2] + 4 &&
                r.bottom <= spotRect[1] + spotRect[3] + 4
              )
            })
            .map((el) => el.getAttribute('data-tour'))[0] ??
          'nothing named')
    return {
      step: card?.querySelector('div')?.textContent ?? '',
      title: card?.querySelector('h2')?.textContent ?? '',
      cardRect,
      cardInsideWindow: inside,
      spotRect,
      spotlighting: under,
      // How much of the card is actually over what it points at. A few pixels is the
      // spotlight own inset meeting a clamped edge and is not worth reporting; a card
      // sitting on top of the thing it describes is.
      overlapFraction:
        cardRect === null || spotRect === null
          ? 0
          : (Math.max(
              0,
              Math.min(cardRect[0] + cardRect[2], spotRect[0] + spotRect[2]) -
                Math.max(cardRect[0], spotRect[0]),
            ) *
              Math.max(
                0,
                Math.min(cardRect[1] + cardRect[3], spotRect[1] + spotRect[3]) -
                  Math.max(cardRect[1], spotRect[1]),
              )) /
            (cardRect[2] * cardRect[3]),
    }
  })
  report.stops.push(seen)

  // Several stops share a title, so a problem is named by the stop's number in the walk
  // as well, which is also the number its screenshot carries.
  const label = `${String(i).padStart(2, '0')} ${seen.title}`
  if (!seen.cardInsideWindow) problems.push(`${label}: the card is off the window`)
  // A stop about a whole area -- the spreadsheet fills the window -- has nowhere for the
  // card to go that is not over it, and that is not a fault. It is only worth reporting
  // when there was room beside it.
  const roomBeside =
    seen.spotRect !== null && (seen.spotRect[2] < 1366 - 340 || seen.spotRect[3] < 768 - 180)
  if (seen.overlapFraction > 0.1 && roomBeside) {
    problems.push(`${label}: the card covers what it points at`)
  }
  // A stop that rings nothing -- the card that opens the tour and the one that closes it --
  // leaves the hole in the middle of the window with no size, on purpose, so that the
  // dimming is unbroken from the first stop to the last. That is a stop with nothing to
  // point at rather than a stop pointing at nothing.
  const ringsSomething = seen.spotRect !== null && seen.spotRect[2] > 0 && seen.spotRect[3] > 0
  if (ringsSomething && seen.spotlighting === 'nothing named') {
    problems.push(`${label}: the spotlight is not over anything the tour named`)
  }

  await page.screenshot({
    path: join(outDir, `${String(i).padStart(2, '0')}-${seen.title.replace(/\W+/g, '-')}.png`),
  })

  // Scoped to the card: the report card tab has its own Next, for the next student.
  const done = card.getByRole('button', { name: 'Done', exact: true })
  if (await done.count()) {
    await done.click()
    break
  }
  await card.getByRole('button', { name: 'Next', exact: true }).click()
}

// And back where they started, with the tour gone.
await page.waitForTimeout(600)
report.cardAfterwards = await page.getByRole('dialog').count()
report.stripAfterwards = await page.getByText('Nothing here is saved').count()
if (report.cardAfterwards !== 0) problems.push('the card is still on screen after Done')
// The sample goes only if the tour opened it. A teacher who opened one themselves and then
// asked what a tab is for is still looking at the sample when the answer ends, and
// throwing them out of it would be the tour taking something away that was not its own.
if (mode === 'wizard' && report.stripAfterwards !== 0) {
  problems.push('the sample class is still on screen after Done')
}
if (mode !== 'wizard' && report.stripAfterwards === 0) {
  problems.push('the tour closed a sample class it did not open')
}
await page.screenshot({ path: join(outDir, `99-${mode}-afterwards.png`) })

writeFileSync(join(outDir, `report-${mode}.json`), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ...report, stops: report.stops.length, problems }, null, 2))
await browser.close()
