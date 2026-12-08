// Walks the Data tab's table in a real browser: switches from the charts to the table,
// changes what is being read, crosses it by two columns, narrows a column, chooses rows to
// get figures for, and downloads both files.
//
// jsdom cannot answer the two questions this change is really about. A download lands in
// the browser's own machinery, so the only place the pure writers are shown to be wired to
// a real file is here; and a spreadsheet is a zip, which jsdom has no reason to unpack.
// The quoting rules and the typed cells are asserted as pure functions in
// tests/domain/explore, and this proves the wiring around them.
//
//   pnpm dev                          (in another terminal)
//   node scripts/data-table-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'data-table-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const problems = []

// What the line under the table says.
//
// Read as text rather than as innerText: the live region is drawn for a screen reader only,
// and a visually hidden element has no rendered text to give back.
const says = async () => (await page.getByRole('status').textContent()) ?? ''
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
}

// The tab is called Data now. It was Trends, which stopped fitting once half of what it
// holds is not about change over time.
const tab = page.getByRole('button', { name: 'Data', exact: true }).first()
if (!(await tab.count())) problems.push('no Data tab in the bar')
await tab.click()
await page.waitForTimeout(500)

// The charts are what it opens on.
if (!(await page.getByRole('img', { name: /level over time/ }).count()))
  problems.push('the tab did not open on the charts')

// The switch at the head of the toolbar, where every other data tab puts the one that says
// which way you are looking at it.
const toTable = page.getByRole('button', { name: 'Table', exact: true }).first()
if (!(await toTable.count())) problems.push('no Table button in the toolbar')
await toTable.click()
await page.waitForTimeout(600)

const table = page.getByRole('table')
if (!(await table.count())) problems.push('no table after switching to the table')

const rowsAtFirst = await page.getByRole('row').count()
if (rowsAtFirst < 3) problems.push(`only ${String(rowsAtFirst)} rows in the table`)

// Ordering by pressing a heading, which is this app's first sortable header.
//
// A heading carries four controls -- the grip, the label, the funnel and the hide -- so the
// one that sorts is found by its own name rather than by its position among them.
const heading = page.getByRole('columnheader').nth(1)
const headingName = (await heading.innerText()).trim().split('\n')[0]
const headingButton = heading.getByRole('button', { name: headingName, exact: true })
const sortOf = () => page.getByRole('columnheader').nth(1).getAttribute('aria-sort')
if (await headingButton.count()) {
  await headingButton.click()
  await page.waitForTimeout(250)
  if ((await sortOf()) !== 'ascending')
    problems.push(`heading did not sort ascending, got ${String(await sortOf())}`)
  await headingButton.click()
  await page.waitForTimeout(250)
  if ((await sortOf()) !== 'descending')
    problems.push(`heading did not reverse, got ${String(await sortOf())}`)
  // The third press is the way back to the order the dataset built the rows in.
  await headingButton.click()
  await page.waitForTimeout(250)
  if ((await sortOf()) !== 'none')
    problems.push(`a third press did not unsort, got ${String(await sortOf())}`)
} else {
  problems.push('the second heading is not pressable')
}

// The funnel on that same heading, which is where a filter is reached from.
const funnel = page.getByRole('button', { name: /^Filter by/ }).first()
if (!(await funnel.count())) problems.push('no filter funnel on a column heading')

// What is being read: a strip of four in the toolbar, the way the charts choose a source.
// The behavior log is the one that replaced five hand-written tables.
const showing = page.getByRole('tablist', { name: 'Data' })
if (!(await showing.count())) problems.push('no Data strip in the toolbar')
const offered = await showing.getByRole('tab').allInnerTexts()
if (offered.length !== 4)
  problems.push(`the Data strip offers ${String(offered.length)}: ${offered.join(' | ')}`)
const behaviorRecords = showing.getByRole('tab', { name: 'Behaviors', exact: true })
if (!(await behaviorRecords.count())) problems.push('no Behaviors dataset')
await behaviorRecords.click()
await page.waitForTimeout(500)

// The summary shape: the child down the side and the kind across the top, which is exactly the
// "By week" table that used to be written by hand.
const crossed = page.getByRole('tab', { name: 'Summary' })
if (!(await crossed.count())) problems.push('no Summary shape control')
await crossed.click()
await page.waitForTimeout(400)

for (const label of ['Rows', 'Columns', 'Cells']) {
  if (!(await page.getByRole('combobox', { name: label }).count()))
    problems.push(`no ${label} picker`)
}

const across = page.getByRole('combobox', { name: 'Columns' })
await across.click()
await page.waitForTimeout(200)
const kind = page.getByRole('option', { name: 'Kind' })
if (await kind.count()) {
  await kind.click()
  await page.waitForTimeout(400)
  const headings = await page.getByRole('columnheader').allInnerTexts()
  if (!headings.some((h) => h.includes('Interfering')))
    problems.push(`crossing by kind gave no Interfering column: ${headings.join(' | ')}`)
} else {
  problems.push('no Kind option to cross by')
}

await page.screenshot({ path: shot, fullPage: false })

// Back to the details, to choose rows and read what they come to.
await page.getByRole('tab', { name: 'Details' }).click()
await page.waitForTimeout(400)

// Narrowing a column from the funnel on its own heading, through a searchable list.
const behaviorFunnel = page.getByRole('button', { name: 'Filter by behavior' }).first()
if (await behaviorFunnel.count()) {
  const before = await page.getByRole('row').count()
  await behaviorFunnel.click()
  await page.waitForTimeout(250)
  const firstValue = page.locator('[cmdk-item]').first()
  if (await firstValue.count()) {
    await firstValue.click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    const after = await page.getByRole('row').count()
    if (after >= before) problems.push(`narrowing did not reduce ${String(before)} rows`)
    // And it shows up in the rail as well, so it can be found from anywhere.
    if (!(await page.getByRole('button', { name: 'Behavior', exact: true }).count()))
      problems.push('the filter did not appear in the rail')
  } else {
    problems.push('the behavior funnel offered no values')
  }
} else {
  problems.push('no funnel on the behavior column')
}

// A second way to add one, offered in the rail because the summary shape has no column
// headings to reach for. It adds the column empty rather than guessing a value.
const addFilter = page.getByRole('combobox', { name: 'Add filter' })
if (!(await addFilter.count())) {
  problems.push('no way to add a filter from the rail')
} else {
  const rowsBeforeAdd = await page.getByRole('row').count()
  await addFilter.click()
  await page.waitForTimeout(250)
  const student = page.getByRole('option', { name: 'Student' })
  if (await student.count()) {
    await student.click()
    await page.waitForTimeout(400)
    if ((await page.getByRole('row').count()) !== rowsBeforeAdd)
      problems.push('adding a filter narrowed the table before anything was chosen')
    // And it can be thrown away, which is the only thing that removes it now: clearing the
    // last value leaves the control in place.
    const bin = page.getByRole('button', { name: 'Remove student filter' })
    if (!(await bin.count())) problems.push('an added filter offered no way to throw it away')
    else {
      await bin.click()
      await page.waitForTimeout(300)
      if (await page.getByRole('button', { name: 'Remove student filter' }).count())
        problems.push('the filter survived being thrown away')
    }
  } else {
    problems.push('the add-a-filter list offered no columns')
  }
}

// A date column is the app's own range picker: the grading periods by name, a custom pair
// of dates, and the way back to all of them. Not two boxes of its own, which is what it was
// before -- so what this checks is that the teacher meets one date control in this app.
const dateFunnel = page.getByRole('button', { name: 'Filter by date' }).first()
if (await dateFunnel.count()) {
  await dateFunnel.click()
  await page.waitForTimeout(300)
  if (!(await page.getByText('Quarter 1').first().count())) {
    problems.push('the date funnel offered no grading periods')
    console.log('date panel says:', await page.locator('[role="dialog"]').last().innerText())
  } else {
    const rowsBefore = await page.getByRole('row').count()
    // Whichever period leaves fewer rows than the whole year does.
    //
    // Not a named one: which quarter the class's records fall in is a fact about the
    // fixture, and pressing Quarter 1 proved nothing when every row was already inside it.
    // What is being checked is that choosing a period narrows the table at all.
    let narrowed = 0
    for (const name of ['Quarter 1', 'Quarter 2', 'Quarter 3', 'Quarter 4']) {
      const choice = page.getByText(name).first()
      if (!(await choice.count())) continue
      await choice.click()
      await page.waitForTimeout(450)
      narrowed = await page.getByRole('row').count()
      if (narrowed < rowsBefore) break
      await dateFunnel.click()
      await page.waitForTimeout(300)
    }
    if (narrowed >= rowsBefore)
      problems.push(`no grading period narrowed ${String(rowsBefore)} rows`)
    // And the way back. Pressed here so the rest of the walk has a table to work on rather
    // than an empty one.
    await dateFunnel.click()
    await page.waitForTimeout(300)
    const allDates = page.getByText('All dates').first()
    if (!(await allDates.count())) problems.push('a narrowed date column offered no way back')
    else {
      await allDates.click()
      await page.waitForTimeout(500)
      if ((await page.getByRole('row').count()) !== rowsBefore)
        problems.push('clearing the date range did not put the rows back')
    }
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
} else {
  problems.push('no funnel on a date column')
}

// The day of the week is five buttons rather than a list to open and search.
const weekdayFunnel = page.getByRole('button', { name: 'Filter by day of the week' }).first()
if (await weekdayFunnel.count()) {
  await weekdayFunnel.click()
  await page.waitForTimeout(250)
  const days = page.getByRole('button', { pressed: false })
  if ((await days.count()) < 1) problems.push('the weekday funnel offered no buttons')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
} else {
  problems.push('no funnel on the day of the week column')
}

// Taking a column off the table from its heading, and putting it back from the rail.
const headingsBefore = await page.getByRole('columnheader').count()
const hide = page.getByRole('button', { name: /^Hide / }).first()
if (await hide.count()) {
  const name = (await hide.getAttribute('aria-label'))?.replace('Hide ', '') ?? ''
  await hide.click()
  await page.waitForTimeout(300)
  const headingsAfter = await page.getByRole('columnheader').count()
  if (headingsAfter !== headingsBefore - 1)
    problems.push(`hiding a column left ${String(headingsAfter)} of ${String(headingsBefore)}`)
  // A hidden column has no heading left to press, so the way back is in the rail.
  const show = page.getByRole('button', { name: `Show ${name}` })
  if (!(await show.count())) {
    problems.push(`no way to bring ${name} back`)
  } else {
    await show.click()
    await page.waitForTimeout(300)
    if ((await page.getByRole('columnheader').count()) !== headingsBefore)
      problems.push('bringing the column back did not restore it')
  }
} else {
  problems.push('no way to hide a column from its heading')
}

// Moving a column by its grip. The keyboard path is the one worth walking, because it is
// the one a teacher who cannot drag has.
const firstHeadingText = async () =>
  (await page.getByRole('columnheader').nth(1).innerText()).trim()
const before = await firstHeadingText()
const grip = page.getByRole('button', { name: /^Move / }).nth(1)
if (await grip.count()) {
  await grip.focus()
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(300)
  if ((await firstHeadingText()) === before)
    problems.push(`moving a column did not change the order at ${before}`)
} else {
  problems.push('no grip to move a column by')
}

// Choosing rows, and the line that says what they come to.
const boxes = page.getByRole('checkbox')
const boxCount = await boxes.count()
if (boxCount > 2) {
  await boxes.nth(1).click()
  await boxes.nth(2).click()
  await page.waitForTimeout(300)
  const status = await says()
  if (!status.includes('chosen')) problems.push(`the summary did not report a choice: ${status}`)
} else {
  problems.push('no row checkboxes to choose with')
}

// Sweeping down the rows, which is the gesture a spreadsheet has taught every teacher.
// Whole rows rather than a block of cells: a row is the unit this table is made of.
const cells = page.locator('tbody td')
if ((await cells.count()) > 6) {
  const from = cells.nth(1)
  const to = cells.nth(5)
  const a = await from.boundingBox()
  const b = await to.boundingBox()
  if (a === null || b === null) {
    problems.push('could not find two cells to sweep between')
  } else {
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    const swept = await says()
    if (!swept.includes('chosen')) problems.push(`sweeping did not choose any rows: ${swept}`)
    // And a tally column has nothing to say about a set of rows: it holds a one in each.
    // Matched on the column's name alone, so the check does not go quiet the next time the
    // punctuation between a column and its figures changes -- it once read "Records:" and
    // silently stopped matching when that became a dash.
    if (/Records/.test(swept)) problems.push(`the figures reported a column of ones: ${swept}`)
    await page.screenshot({ path: shot.replace('.png', '-swept.png') })
  }
} else {
  problems.push('not enough cells to sweep across')
}

// Both files. A download is the one thing only a real browser can be asked for.
for (const [item, extension] of [
  ['Excel or Google Sheets', '.xlsx'],
  ['CSV file', '.csv'],
]) {
  await page.getByRole('button', { name: 'Download' }).click()
  await page.waitForTimeout(250)
  const waitFor = page.waitForEvent('download', { timeout: 5000 }).catch(() => undefined)
  await page.getByRole('menuitem', { name: new RegExp(item.split(' ')[0]) }).click()
  const download = await waitFor
  if (download === undefined) {
    problems.push(`no download for ${item}`)
    continue
  }
  const name = download.suggestedFilename()
  if (!name.endsWith(extension)) problems.push(`${item} gave ${name}`)
  const path = await download.path()
  const { size } = await (await import('node:fs/promises')).stat(path)
  if (size === 0) problems.push(`${item} downloaded an empty file`)
  else console.log(`${name}: ${String(size)} bytes`)
  await page.waitForTimeout(200)
}

// The way back. Present because a filter and a choice of rows are up by now.
const reset = page.getByRole('button', { name: 'Reset' })
if (await reset.count()) {
  const narrowedRows = await page.getByRole('row').count()
  await reset.click()
  await page.waitForTimeout(400)
  const afterReset = await page.getByRole('row').count()
  if (afterReset <= narrowedRows)
    problems.push(
      `reset did not put the rows back: ${String(narrowedRows)} then ${String(afterReset)}`,
    )
  if (await page.getByRole('button', { name: 'Reset' }).count())
    problems.push('reset is still offered with nothing left to undo')
} else {
  problems.push('no Reset once something has been changed')
}

console.log(problems.length === 0 ? 'walk clean' : `problems:\n- ${problems.join('\n- ')}`)
console.log(`shot: ${shot}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
