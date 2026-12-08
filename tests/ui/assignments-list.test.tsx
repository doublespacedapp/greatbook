import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { AssignmentsView } from '@/ui/assignments/assignments-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const ASSIGNMENT = 'Place value check'

// A comment on one score, because the fixture writes none and the comments are the
// reason a teacher opens a row rather than switching to the grid.
function setup(comment = 'Retake on Friday.') {
  const doc = buildElementaryGradebook()
  const assignment = Object.values(doc.assignments).find((a) => a.title === ASSIGNMENT)
  if (assignment === undefined) throw new Error(`The fixture has no "${ASSIGNMENT}"`)
  const scored = Object.values(doc.scores).find((s) => s.assignmentId === assignment.id)
  if (scored === undefined) throw new Error('The fixture scored nobody on it')
  doc.scores[scoreKey(scored.studentId, assignment.id)] = { ...scored, comment }
  const commentedOn = doc.students[scored.studentId]
  if (commentedOn === undefined) throw new Error('That score belongs to nobody')

  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(doc)
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <AssignmentsView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, assignment, commentedOn }
}

describe('the assignments list', () => {
  it('keeps the scores hidden until the row is opened', async () => {
    const user = userEvent.setup()
    const { commentedOn } = setup()
    const last = commentedOn.lastName

    expect(screen.queryByText(new RegExp(`^${last},`))).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `Show scores for ${ASSIGNMENT}` }))
    expect(screen.getByText(new RegExp(`^${last},`))).toBeInTheDocument()
  })

  it('shows the comment, which the grid can only show one cell at a time', async () => {
    const user = userEvent.setup()
    setup('Retake on Friday.')
    await user.click(screen.getByRole('button', { name: `Show scores for ${ASSIGNMENT}` }))
    expect(screen.getByText('Retake on Friday.')).toBeInTheDocument()
  })

  // The row says "18 of 22" and the list under it has to hold those same 22, or the two
  // contradict each other on one screen. Read off the row rather than recounting the
  // roster, because the count deliberately leaves out anyone who joined after the due
  // date and a second rule here would only be the first rule retyped.
  it('lists exactly the students the row counted, scored or not', async () => {
    const user = userEvent.setup()
    setup()
    // Down to the one row. Two counts read "n of m" once it is filtered: the toolbar's
    // "1 of 14" assignments first, then the row's own "scores in", which is the one meant.
    await user.type(screen.getByRole('textbox', { name: 'Search' }), ASSIGNMENT)
    const counts = screen.getAllByText(/^\d+ of \d+$/)
    const counted = counts[counts.length - 1]?.textContent ?? ''
    const enrolled = Number(counted.split(' of ')[1])
    expect(enrolled).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: `Show scores for ${ASSIGNMENT}` }))
    expect(screen.getAllByText(/^[^,]+, /)).toHaveLength(enrolled)
  })

  it('closes again', async () => {
    const user = userEvent.setup()
    const { commentedOn } = setup()
    await user.click(screen.getByRole('button', { name: `Show scores for ${ASSIGNMENT}` }))
    await user.click(screen.getByRole('button', { name: `Hide scores for ${ASSIGNMENT}` }))
    expect(screen.queryByText(new RegExp(`^${commentedOn.lastName},`))).not.toBeInTheDocument()
  })

  it('removes the assignment and its scores from the row', async () => {
    const user = userEvent.setup()
    const { gradebook, assignment } = setup()

    await user.click(screen.getByRole('button', { name: `Remove ${ASSIGNMENT}` }))

    // It has scores, so the row asks first, as the assignment panel does.
    expect(gradebook.getState().gradebook?.assignments[assignment.id]).toBeDefined()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))

    const doc = gradebook.getState().gradebook
    expect(doc?.assignments[assignment.id]).toBeUndefined()
    expect(
      Object.values(doc?.scores ?? {}).filter((s) => s.assignmentId === assignment.id),
    ).toHaveLength(0)
    expect(screen.queryByRole('button', { name: ASSIGNMENT })).not.toBeInTheDocument()
  })

  // Grading is what the grid is for, and the row's own title still opens the editor.
  it('offers no Grade button', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Grade' })).not.toBeInTheDocument()
  })

  it('opens the editor from the title', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: ASSIGNMENT }))
    expect(screen.getByDisplayValue(ASSIGNMENT)).toBeInTheDocument()
  })
})

// The list and the grid are two views of one class's work, so they share one order and
// the list is where a row can be dragged into a different place in it.
describe('arranging the list', () => {
  // The rows as drawn, read off the grips.
  const drawn = (): string[] =>
    screen
      .getAllByRole('button', { name: /^Move .+\. Drag it/ })
      .map((g) => /^Move (.+?)\. Drag it/.exec(g.getAttribute('aria-label') ?? '')?.[1] ?? '')

  const gripFor = (title: string): HTMLElement =>
    screen.getByRole('button', { name: new RegExp(`^Move ${title}\\.`) })

  // Enough of a DataTransfer for the handlers, which set effectAllowed and one value.
  const carrying = () => ({
    dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
  })

  it('drops a row where it was carried', () => {
    setup()
    const before = drawn()
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two rows')

    fireEvent.dragStart(gripFor(first), carrying())
    const target = gripFor(second).parentElement
    if (target === null) throw new Error('the grip is in no row')
    fireEvent.dragOver(target, carrying())
    fireEvent.drop(target, carrying())

    expect(drawn()).toEqual([second, first, ...before.slice(2)])
  })

  it('moves a row with the up and down arrows', async () => {
    const user = userEvent.setup()
    setup()
    const before = drawn()
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two rows')

    gripFor(first).focus()
    await user.keyboard('{ArrowDown}')
    expect(drawn()).toEqual([second, first, ...before.slice(2)])

    gripFor(first).focus()
    await user.keyboard('{ArrowUp}')
    expect(drawn()).toEqual(before)
  })

  // The control that offered four ways to sort is gone: the list holds the order the
  // teacher arranged, and a sort that fought it would mean arranging the work twice.
  it('offers no way to sort the list instead', () => {
    setup()
    for (const word of ['Newest first', 'Grading period']) {
      expect(screen.queryByRole('combobox', { name: new RegExp(word) })).toBeNull()
    }
  })
})
