import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { common } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { timeOfDay } from '@/domain/dates'
import type { ListId, StudentId } from '@/domain/ids'
import { createMemoryRepository } from '@/persistence'
import type { ListInput } from '@/domain/schema'
import { actions, createGradebookStore, createUiPrefsStore, listAnswer } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ListsView } from '@/ui/lists/lists-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The cells a teacher types into: a date, a time, a number, a note.
//
// These had no test of any kind, and the one that mattered most was the one that lost work.
// Every cell here shares a rule the check and choose cells do not have to think about: the
// field it opens reports "not a value yet" while a teacher is part-way through typing one,
// and a cell that reads that as "erase this" deletes a record on the first keystroke of
// correcting it. That is the most ordinary edit there is, so it is the first thing below.

function setUp(kinds: Record<string, ListInput>) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const doc = gradebook.getState().gradebook
  if (doc === null) throw new Error('replace left no gradebook')

  // The class the sample opens on, and its first student by the order the grid draws.
  const section = Object.values(doc.sections).find((s) => s.name === 'Room 14')
  if (section === undefined) throw new Error('the sample has no Room 14')
  const sectionId = section.id

  const made: Record<string, ListId> = {}
  gradebook.getState().commit((d, at) => {
    for (const [name, input] of Object.entries(kinds)) {
      const id = actions.addList(d, sectionId, name, input, at)
      if (id === undefined) throw new Error(`no list made for ${name}`)
      made[name] = id
    }
  })

  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    // Free, deliberately: the Lists tab is not a paid feature, and this is one of the
    // places that would fail if it quietly became one.
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <ListsView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )

  const answerOn = (listName: string, studentId: StudentId) => {
    const held = gradebook.getState().gradebook
    if (held === null) throw new Error('the gradebook went')
    const list = made[listName]
    if (list === undefined) throw new Error(`no list named ${listName}`)
    return listAnswer(held, list, studentId)
  }

  const someStudent = (): StudentId => {
    const held = gradebook.getState().gradebook
    if (held === null) throw new Error('the gradebook went')
    const enrolled = Object.values(held.enrollments).find((e) => e.sectionId === sectionId)
    if (enrolled === undefined) throw new Error('the class has nobody in it')
    return enrolled.studentId
  }

  return { gradebook, made, answerOn, someStudent, sectionId }
}

// The pencil on the first cell of a column, which is the only way into its editor: the cell
// at rest is its answer in words. See ListCell.
const openCell = async (user: ReturnType<typeof userEvent.setup>, listName: string) => {
  const pencil = screen.getAllByRole('button', { name: new RegExp(`^Edit ${listName}`) })[0]
  if (pencil === undefined) throw new Error(`no pencil on a ${listName} cell`)
  await user.click(pencil)
}

// The box an open cell types into. Not the only one on the screen: the grid's search is a
// box too, above the columns.
const answerBox = (): HTMLElement => {
  const box = screen
    .getAllByRole('textbox')
    .find((b) => b.getAttribute('aria-label') !== common.search)
  if (box === undefined) throw new Error('no cell is open for typing')
  return box
}

describe('correcting an answer a teacher already gave', () => {
  // The date cell's half of this rule is held by "takes a whole date" below rather than by a
  // test of its own. That one types a month into an empty cell, which is an incomplete date
  // for two keystrokes: a cell that cleared on those would close its own editor and the rest
  // of the date could not be typed at all. Checked by mutation -- flipping the date branch's
  // guard fails it -- which a direct test here did not manage, because DateField restores its
  // boxes from the stored value faster than an emptied box can be read back.
  it('keeps a stored time while the typed one is incomplete', async () => {
    const user = userEvent.setup()
    const { answerOn, someStudent, gradebook, made } = setUp({ 'Picked up at': { kind: 'time' } })
    const who = someStudent()
    const list = made['Picked up at']
    if (list === undefined) throw new Error('no list')
    gradebook.getState().commit((d, at) => {
      actions.setListAnswer(d, list, who, { kind: 'time', time: timeOfDay('15:30') }, at)
    })

    await openCell(user, 'Picked up at')
    // The hour, not the minute. An hour on its own is o'clock now, so emptying the minute
    // box still makes a whole time (3:00) and never reaches the "not a time yet" path this
    // is about -- which is exactly how the first version of this test passed either way.
    await user.clear(screen.getByLabelText(/hour/i))

    const held = answerOn('Picked up at', who)
    expect(held).toBeDefined()
    expect(held?.value).toEqual({ kind: 'time', time: timeOfDay('15:30') })
  })

  it('erases only when the teacher asks it to', async () => {
    const user = userEvent.setup()
    const { answerOn, someStudent, gradebook, made } = setUp({ 'Picked up at': { kind: 'time' } })
    const who = someStudent()
    const list = made['Picked up at']
    if (list === undefined) throw new Error('no list')
    gradebook.getState().commit((d, at) => {
      actions.setListAnswer(d, list, who, { kind: 'time', time: timeOfDay('15:30') }, at)
    })

    await openCell(user, 'Picked up at')
    await user.click(screen.getByRole('button', { name: /clear/i }))

    expect(answerOn('Picked up at', who)).toBeUndefined()
  })
})

describe('typing an answer for the first time', () => {
  it('takes a whole date', async () => {
    const user = userEvent.setup()
    const { answerOn, someStudent } = setUp({ 'Slip returned': { kind: 'date' } })
    const who = someStudent()

    await openCell(user, 'Slip returned')
    await user.type(screen.getByLabelText(/month/i), '9')
    await user.type(screen.getByLabelText(/^day/i), '3')
    await user.type(screen.getByLabelText(/year/i), '2026')

    expect(answerOn('Slip returned', who)?.value).toEqual({
      kind: 'date',
      date: '2026-09-03',
    })
  })

  it('takes a number', async () => {
    const user = userEvent.setup()
    const { answerOn, someStudent } = setUp({ Turns: { kind: 'number' } })
    const who = someStudent()

    await openCell(user, 'Turns')
    const box = answerBox()
    await user.type(box, '3')
    await user.keyboard('{Enter}')
    expect(answerOn('Turns', who)?.value).toEqual({ kind: 'number', amount: 3 })
  })

  it('takes a note, and trims it', async () => {
    const user = userEvent.setup()
    const { answerOn, someStudent } = setUp({ Note: { kind: 'text', multiline: false } })
    const who = someStudent()

    await openCell(user, 'Note')
    await user.type(answerBox(), '  sits by the window  ')
    await user.keyboard('{Enter}')

    expect(answerOn('Note', who)?.value).toEqual({
      kind: 'text',
      text: 'sits by the window',
    })
  })
})

describe('the Lists tab without a licence', () => {
  // Lists is free. Every store above is built unlicensed, and this says so out loud rather
  // than leaving it to the default of a test helper: a tab that quietly became paid would
  // otherwise break no test at all.
  it('is fully usable, with nothing switched off and no paid line', () => {
    setUp({ Note: { kind: 'text', multiline: false } })

    expect(screen.queryByText('A premium feature.')).not.toBeInTheDocument()
    // And the cells answer to a press rather than sitting inert.
    const cells = screen.getAllByLabelText(/Note/)
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) expect(cell).not.toBeDisabled()
  })
})
