// Leaves a tab and comes back, in a real browser, and checks the tab is where it was left.
//
// The tests in tests/ui/keep-place.test.tsx prove a tab is kept rather than built again.
// What they cannot see is the part a teacher notices first: whether the grid is still
// scrolled to the week they were marking. A test environment lays nothing out, so every
// box there is scrolled to zero whatever happens.
//
// Every wait here is for something on the page. Tab views arrive as their own chunks, so
// a fixed pause after a click reports a view as missing on a cold server.
//
//   pnpm dev                                (in another terminal)
//   node scripts/keep-place-walk.mjs [url] [screenshot.png]
//
// The third argument is the browser, chromium unless said: whether a box keeps its scroll
// offset while it is not displayed is the browser's own business, and the desktop app is
// WebKit on a Mac. `webkit` needs Playwright's WebKit installed first.
import * as playwright from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'keep-place-walk.png'
const engine = process.argv[4] ?? 'chromium'

const browser = await playwright[engine].launch()
// Short and narrow, so the sample class has more rows and columns than fit and both axes
// have somewhere to scroll to.
const page = await browser.newPage({ viewport: { width: 1100, height: 520 } })
const problems = []
const notes = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.getByText('Try a sample').click()

const view = (tab) => page.locator(`[data-sandbox] [data-view="${tab}"]`)
const tabButton = (tab) => page.locator(`[data-sandbox] [data-tour="tab-${tab}"]`).first()

// Onto a tab, and not back until it is really on the screen.
async function go(tab) {
  await tabButton(tab).click()
  await view(tab).waitFor({ state: 'visible', timeout: 20000 })
}

// The sample class opens on the grading period today falls in, which for much of the year
// is one it has no assignments in. The whole year always has some.
await view('grid').waitFor({ state: 'visible', timeout: 20000 })
await view('grid')
  .getByRole('button', { name: /^Dates/ })
  .first()
  .click()
await page.getByText('All dates').first().click()
await page.keyboard.press('Escape')

const scroller = view('grid').locator('[data-grid-scroller]').first()
await scroller.waitFor({ state: 'visible', timeout: 20000 })
await scroller.locator('[role="gridcell"]').first().waitFor({ state: 'visible', timeout: 20000 })

const offsetOf = (locator) =>
  locator.evaluate((el) => ({ top: Math.round(el.scrollTop), left: Math.round(el.scrollLeft) }))
const said = (o) => `${String(o.left)} across, ${String(o.top)} down`

// Waits for the box to be scrolled somewhere, rather than for a length of time.
const settled = (locator, want) =>
  locator.evaluate(
    (el, w) =>
      new Promise((resolve) => {
        const started = performance.now()
        const look = () => {
          const there = Math.abs(el.scrollTop - w.top) <= 1 && Math.abs(el.scrollLeft - w.left) <= 1
          if (there || performance.now() - started > 3000) resolve(there)
          else requestAnimationFrame(look)
        }
        look()
      }),
    want,
  )

// 1. The grades grid, scrolled both ways, is still there after a visit to another tab.
await scroller.evaluate((el) => {
  el.scrollLeft = Math.floor((el.scrollWidth - el.clientWidth) / 2)
  el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2)
})
const left = await offsetOf(scroller)
notes.push(`grades scrolled to ${said(left)}`)
if (left.left === 0) problems.push('the grid did not scroll sideways, so keeping it proves nothing')
if (left.top === 0)
  notes.push('the grid did not scroll down in this window, so only sideways is checked')

await go('setup')
if (await view('grid').isVisible()) problems.push('Grades is still on the screen behind Setup')
await go('grid')
if (!(await settled(scroller, left))) {
  problems.push(`grades came back at ${said(await offsetOf(scroller))}, not ${said(left)}`)
}

// 2. With a cell chosen and then scrolled away from, coming back does not drag the grid
//    to the cell. The grid follows the ring when the ring moves, and returning is not the
//    ring moving.
await scroller.evaluate((el) => {
  el.scrollLeft = 0
  el.scrollTop = 0
})
await settled(scroller, { top: 0, left: 0 })
const cells = scroller.locator('[role="gridcell"]')
let chosen = null
for (let i = 0; i < (await cells.count()) && chosen === null; i += 1) {
  const box = await cells.nth(i).boundingBox()
  // Clear of the sticky columns, which are cells too and sit over the scrolled ones.
  if (box !== null && box.x > 500) chosen = cells.nth(i)
}
if (chosen === null) {
  problems.push('no cell to choose')
} else {
  await chosen.click()
  await view('grid').locator('[data-focused]').first().waitFor({ state: 'attached', timeout: 5000 })

  // A chosen cell says what can be done to it in a card beside it. The card is drawn
  // outside the grid, and has to leave the screen with the tab all the same: left behind,
  // it sat over the tab the teacher had gone to.
  const cards = page.locator('[data-radix-popper-content-wrapper]')
  await cards
    .first()
    .waitFor({ state: 'visible', timeout: 5000 })
    .catch(() => {
      notes.push('choosing a cell opened no card, so its leaving with the tab was not checked')
    })
  await go('setup')
  const leftBehind = await cards.evaluateAll(
    (all) => all.filter((el) => el.getClientRects().length > 0).length,
  )
  if (leftBehind > 0) problems.push('a card from Grades is still on the screen over Setup')
  await go('grid')

  await scroller.evaluate((el) => {
    el.scrollLeft = el.scrollWidth
  })
  const away = await offsetOf(scroller)
  notes.push(`with a cell chosen, scrolled away to ${said(away)}`)
  if (away.left === 0) problems.push('could not scroll away from the chosen cell')
  await go('setup')
  await go('grid')
  if (!(await settled(scroller, away))) {
    problems.push(
      `coming back dragged the grid to the chosen cell: ${said(await offsetOf(scroller))}, not ${said(away)}`,
    )
  }
}

// 3. An ordinary scrolling box, which has no window of rows to put its offset back for
//    it. Whichever box in the tab scrolls furthest, so this needs no name from the tab.
async function plainBox(tab) {
  await go(tab)
  const marked = await view(tab).evaluate((root) => {
    let best = null
    let room = 40
    for (const el of root.querySelectorAll('*')) {
      const spare = el.scrollHeight - el.clientHeight
      const scrolls = ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)
      if (scrolls && spare > room) {
        best = el
        room = spare
      }
    }
    if (best === null) return false
    best.setAttribute('data-walk-box', '')
    best.scrollTop = Math.floor(room / 2)
    return true
  })
  if (!marked) {
    notes.push(`${tab}: nothing scrolls in this window, so nothing was checked`)
    return
  }
  const box = view(tab).locator('[data-walk-box]')
  const was = await offsetOf(box)
  if (was.top === 0) {
    notes.push(`${tab}: the box would not scroll, so nothing was checked`)
    return
  }
  await go('grid')
  await go(tab)
  if (await settled(box, was)) notes.push(`${tab}: kept ${said(was)}`)
  else problems.push(`${tab} came back at ${said(await offsetOf(box))}, not ${said(was)}`)
}
for (const tab of ['setup', 'reportCards', 'calendar']) {
  if ((await tabButton(tab).count()) === 0) notes.push(`${tab}: not in this class's bar`)
  else await plainBox(tab)
}

// 4. A panel half filled in goes off the screen with its tab and comes back with what
//    was typed in it.
await go('grid')
await view('grid').getByRole('button', { name: 'Add assignment' }).first().click()
// The panel is found by the box its name is typed in, which is the part being checked.
const panel = view('grid').getByPlaceholder('New assignment')
await panel.waitFor({ state: 'visible', timeout: 5000 })
const title = panel
await title.fill('Half typed')
await go('setup')
if (await panel.isVisible()) problems.push('the assignment panel is still on the screen over Setup')
await go('grid')
await panel.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {
  problems.push('the assignment panel did not come back with Grades')
})
const typed = await title.inputValue().catch(() => '')
if (typed !== 'Half typed') problems.push(`the panel came back holding "${typed}"`)
else notes.push('the assignment panel came back with what was typed in it')
await page.screenshot({ path: shot.replace(/\.png$/, '-panel.png') })
await view('grid').getByRole('button', { name: 'Cancel' }).first().click()

// 5. The same, one level down: the spreadsheet is where it was after a look at the list,
//    and the list after a look at the spreadsheet.
const part = (name) => page.locator(`[data-sandbox] [data-part="${name}"]`)
const showAs = (choice) =>
  view('grid')
    .locator('[role="group"][aria-label="Show grades as"]:visible')
    .getByRole('button', { name: choice })
await go('grid')
await scroller.evaluate((el) => {
  el.scrollLeft = Math.floor((el.scrollWidth - el.clientWidth) / 2)
  el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2)
})
const beforeList = await offsetOf(scroller)
if (beforeList.left === 0) problems.push('the grid did not scroll sideways before the list')
await showAs(/^List/).click()
await part('grid:list').locator(':visible').first().waitFor({ state: 'visible', timeout: 20000 })
if (await scroller.isVisible())
  problems.push('the spreadsheet is still on the screen behind the list')
// The list has to fill the tab the way it did before it was wrapped.
const listBox = await view('grid').boundingBox()
const listInside = await part('grid:list').locator(':visible').first().boundingBox()
if (listBox === null || listInside === null || listInside.width < listBox.width / 2) {
  problems.push('the list does not fill the tab')
}
await showAs(/^Grid/).click()
await scroller.waitFor({ state: 'visible', timeout: 20000 })
if (await settled(scroller, beforeList)) {
  notes.push(`spreadsheet kept ${said(beforeList)} across a look at the list`)
} else {
  problems.push(
    `the spreadsheet came back from the list at ${said(await offsetOf(scroller))}, not ${said(beforeList)}`,
  )
}
const gridBox = await scroller.boundingBox()
if (gridBox === null || listBox === null || gridBox.height < listBox.height / 2) {
  problems.push('the spreadsheet does not fill the tab after the switch')
}

// 6. And a row of the Setup rail: each panel keeps how far it was scrolled.
await go('setup')
const railRow = (name) =>
  view('setup').locator('[data-tour="setup-rail"]').getByRole('button', { name })
await railRow(/^Students/).click()
await part('setup:students').locator(':visible').first().waitFor({ timeout: 20000 })
const studentsBox = part('setup:students').locator('.overflow-y-auto').first()
const room = await studentsBox.evaluate((el) => el.scrollHeight - el.clientHeight)
if (room < 40) {
  notes.push('Students does not scroll in this window, so the rail was not checked')
} else {
  await studentsBox.evaluate((el, r) => {
    el.scrollTop = Math.floor(r / 2)
  }, room)
  const was = await offsetOf(studentsBox)
  await railRow(/^Subjects/).click()
  await part('setup:subjects').locator(':visible').first().waitFor({ timeout: 20000 })
  if (await studentsBox.isVisible())
    problems.push('Students is still on the screen behind Subjects')
  const subjectsAt = await offsetOf(part('setup:subjects').locator('.overflow-y-auto').first())
  if (subjectsAt.top !== 0) problems.push('Subjects opened scrolled to where Students was')
  await railRow(/^Students/).click()
  await studentsBox.waitFor({ state: 'visible', timeout: 20000 })
  if (await settled(studentsBox, was)) notes.push(`Setup's Students kept ${said(was)}`)
  else problems.push(`Students came back at ${said(await offsetOf(studentsBox))}, not ${said(was)}`)
}

// 7. What keeping costs. Not a pass or a fail: a figure to read against the one before.
const count = () => page.evaluate(() => document.querySelectorAll('[data-sandbox] *').length)
await go('grid')
const keptSoFar = await page.locator('[data-sandbox] [data-view]').count()
notes.push(`${String(keptSoFar)} tabs kept, ${String(await count())} elements in the sample class`)

await page.screenshot({ path: shot })
for (const note of notes) console.log(`note: ${note}`)
if (problems.length > 0) {
  for (const problem of problems) console.log(`problem: ${problem}`)
  await browser.close()
  process.exit(1)
}
console.log('each tab came back where it was left')
await browser.close()
