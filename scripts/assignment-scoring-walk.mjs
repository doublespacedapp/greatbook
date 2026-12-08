// Walks a change of scoring on an assignment that already has marks, in a real browser:
// opens the sample class, opens an existing assignment from its column header, switches it
// from points to percent, and presses Save.
//
// Written for a report that the Save button did nothing. jsdom cannot answer that one: the
// panel, the confirm dialog it can raise, and the sample class's own full-screen layer are
// three stacked things, and a dialog that opens somewhere unreachable looks exactly like a
// button that is not wired up. Only a real browser has a z-order to get wrong.
//
//   pnpm dev                                   (in another terminal)
//   node scripts/assignment-scoring-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'assignment-scoring-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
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

// The column headers carry the assignment title as a button, with the due date and what it
// is scored out of underneath. Both are read before anything is pressed, because the units
// line is how the walk tells a save that worked from one that did nothing.
const headers = page.locator('[role="columnheader"]')
await headers
  .first()
  .waitFor({ timeout: 5000 })
  .catch(() => {
    problems.push('no assignment columns in the grid')
  })
const header = headers.filter({ hasText: 'pts' }).first()
if (!(await header.count())) {
  problems.push('no points-scored assignment column to open')
} else {
  const before = (await header.innerText()).replace(/\n/g, ' · ')
  notes.push(`header before: ${before}`)
  // The column is found again by its title afterwards, not by its position: converting it
  // to percent takes it out of the set this walk picked it from, and the columns either
  // side would then answer for it.
  const title = (await header.getByRole('button').first().innerText()).trim()

  // This column's marks, which is the claim worth checking: converting is supposed to leave
  // every grade exactly where it was, so each mark has to come out as the same share of
  // full marks it went in as.
  //
  // Counted from the end rather than the start. The assignment columns are the last of the
  // headers and the last of each row's cells, while what comes before them is a name and a
  // grade column that the toolbar can switch off -- so the offset from the left is a
  // setting, and the offset from the right is not.
  const headerCount = await headers.count()
  let index = -1
  for (let i = 0; i < headerCount; i += 1) {
    if ((await headers.nth(i).innerText()).includes(title)) {
      index = i
      break
    }
  }
  if (index < 0) problems.push('could not place the column among the headers')
  const fromEnd = headerCount - index
  const column = () =>
    page
      .locator(`[role="row"] [role="gridcell"]:nth-last-child(${String(fromEnd)})`)
      .allInnerTexts()
  const total = Number(/(\d+(?:\.\d+)?) pts/.exec(before)?.[1] ?? '0')
  const marksBefore = await column()
  if (marksBefore.length === 0) problems.push('no cells found in the column being converted')

  await header.getByRole('button').first().click()
  await page.waitForTimeout(400)

  // Scoped to the panel throughout. The top bar carries "Save and back up", which a
  // name-matched Save reaches as readily as the panel's own, and saving the gradebook
  // while leaving the panel open is precisely the symptom being chased.
  const panel = page.locator('aside[aria-label="Edit assignment"]')
  if (!(await panel.count())) {
    problems.push('the edit panel did not open from the column header')
  } else {
    const percentTab = panel.getByRole('tab', { name: 'Percent' })
    if (!(await percentTab.count())) problems.push('no Percent tab in the panel')
    else {
      await percentTab.click()
      await page.waitForTimeout(200)
      const selected = await percentTab.getAttribute('aria-selected')
      if (selected !== 'true') problems.push('the Percent tab did not take')
    }

    const save = panel.getByRole('button', { name: 'Save', exact: true })
    if (!(await save.count())) {
      problems.push('no Save button in the panel')
    } else {
      // Asked before pressing, because a disabled button and a dead one are different
      // faults with different fixes, and afterwards there is no telling them apart.
      if (await save.isDisabled()) problems.push('Save was disabled before it was pressed')
      await save.click()
      await page.waitForTimeout(600)

      // A question raised by the save, which has to be answerable: one that opens where
      // nothing can be pressed is indistinguishable from a button that does nothing, and
      // that is the fault this walk exists for.
      const asked = page.getByRole('dialog').filter({ hasText: /Converts \d+ scores? from/ })
      if (await asked.count()) {
        notes.push(`asked first: ${(await asked.first().innerText()).replace(/\n/g, ' · ')}`)
        const box = await asked.first().boundingBox()
        if (box === null)
          problems.push(
            'the question opened with no box on screen, so nothing can be pressed on it',
          )
        else if (box.y + box.height < 0 || box.y > 900 || box.x + box.width < 0 || box.x > 1366)
          problems.push(`the question opened off screen at ${JSON.stringify(box)}`)
        else {
          await asked
            .getByRole('button', { name: /Convert|Remove/ })
            .first()
            .click()
          await page.waitForTimeout(500)
        }
      }

      if (await panel.count()) problems.push('the panel is still open after saving')

      const moved = page.locator('[role="columnheader"]').filter({ hasText: title }).first()
      if (!(await moved.count())) {
        problems.push(`the ${title} column is gone after saving`)
      } else {
        const after = (await moved.innerText()).replace(/\n/g, ' · ')
        notes.push(`header after: ${after}`)
        if (!after.includes('percent'))
          problems.push(`${title} is not scored in percent after saving: ${after}`)
      }

      // Each mark, as the same share of full marks it was before. 7.6 out of 10 has to come
      // out as 76%, because a conversion that moved a grade would be the very thing the
      // dialog promises it is not.
      const marksAfter = await column()
      if (marksAfter.length !== marksBefore.length) {
        problems.push(`the column had ${marksBefore.length} cells and now has ${marksAfter.length}`)
      } else if (total > 0) {
        for (const [i, was] of marksBefore.entries()) {
          const now = marksAfter[i] ?? ''
          const points = Number(was)
          // Only the cells that held a number: M and Ex convert to themselves.
          if (was.trim() === '' || Number.isNaN(points)) {
            if (was !== now) problems.push(`cell ${String(i)} was ${was} and is now ${now}`)
            continue
          }
          const expected = `${String(Math.round((points / total) * 10000) / 100)}%`
          if (now !== expected)
            problems.push(
              `cell ${String(i)} was ${was} of ${String(total)} and is now ${now}, not ${expected}`,
            )
        }
        notes.push(
          `${String(marksBefore.length)} cells converted, every one to the share it earned`,
        )
      }

      // And now the thing the column was converted for: two papers marked out of different
      // totals, typed as the marks the teacher wrote, sitting in the one percent column.
      const cells = page.locator(
        `[role="row"] [role="gridcell"]:nth-last-child(${String(fromEnd)})`,
      )
      const typed = [
        { marks: '3/4', shows: '75%' },
        { marks: '5/6', shows: '83.33%' },
      ]
      for (const [i, { marks, shows }] of typed.entries()) {
        const cell = cells.nth(i)
        await cell.click()
        // Typing a character on a focused cell opens the editor with it, so the marks go
        // in exactly as a teacher would type them.
        await page.keyboard.type(marks)
        await page.keyboard.press('Enter')
        await page.waitForTimeout(250)
        const shown = (await cell.innerText()).trim()
        if (shown !== shows) problems.push(`typing ${marks} showed ${shown}, not ${shows}`)
      }
      if (problems.length === 0)
        notes.push(`3/4 and 5/6 in one percent column read as 75% and 83.33%`)
    }
  }
}

await page.screenshot({ path: shot, fullPage: false })
await browser.close()

for (const note of notes) console.log(`note: ${note}`)
if (problems.length === 0) console.log('\nno problems')
else {
  console.log('')
  for (const problem of problems) console.log(`problem: ${problem}`)
}
console.log(`\nshot: ${shot}`)
process.exit(problems.length === 0 ? 0 : 1)
