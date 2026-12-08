import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { common, grid } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Assignment, Gradebook, Section } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { AssignmentPanel } from '@/ui/grid/assignment-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Changing how work that is already marked is scored, through the panel a teacher does it
// in. The marks are asserted on the store rather than on the grid: what this is about is
// what ends up written down, and the grid is another component's business.
function setup(base: Gradebook, section: Section, assignment: Assignment) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <AssignmentPanel section={section} assignment={assignment} onClose={() => undefined} />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// A points assignment out of ten that already has marks on it, which is the case every one
// of these is about.
function markedInPoints() {
  const base = buildElementaryGradebook()
  const assignment = Object.values(base.assignments).find(
    (a) => a.scoreType.kind === 'points' && a.scoreType.total > 0,
  )
  if (assignment === undefined) throw new Error('fixture changed')
  const section = base.sections[assignment.sectionId]
  if (section === undefined) throw new Error('fixture changed')
  const marks = Object.values(base.scores).filter(
    (s) => s.assignmentId === assignment.id && s.status.kind === 'scored',
  )
  if (marks.length === 0) throw new Error('fixture changed: the assignment has no marks')
  return { base, section, assignment, marks }
}

function scoresOn(stores: AppStores, assignmentId: string) {
  const gb = stores.gradebook.getState().gradebook
  if (gb === null) throw new Error('the store has a gradebook')
  return Object.values(gb.scores).filter((s) => s.assignmentId === assignmentId)
}

function scoringOf(stores: AppStores, assignmentId: string) {
  const gb = stores.gradebook.getState().gradebook
  if (gb === null) throw new Error('the store has a gradebook')
  return gb.assignments[assignmentId]?.scoreType
}

describe('changing how a marked assignment is scored', () => {
  it('asks first, naming both ways of scoring and how much is marked', async () => {
    const user = userEvent.setup()
    const { base, section, assignment, marks } = markedInPoints()
    const total = assignment.scoreType.kind === 'points' ? assignment.scoreType.total : 0
    setup(base, section, assignment)

    await user.click(screen.getByRole('tab', { name: grid.assignment.percent }))
    await user.click(screen.getByRole('button', { name: common.save }))

    expect(screen.getByText(grid.assignment.rescoreTitle(assignment.title))).toBeInTheDocument()
    expect(
      screen.getByText(
        grid.assignment.rescoreBody(marks.length, `${String(total)} pts`, 'percent'),
        { exact: false },
      ),
    ).toBeInTheDocument()
  })

  it('converts every mark to the share it earned once the teacher agrees', async () => {
    const user = userEvent.setup()
    const { base, section, assignment, marks } = markedInPoints()
    const total = assignment.scoreType.kind === 'points' ? assignment.scoreType.total : 1
    // What each mark was worth going in, so the assertion is against the marks themselves
    // rather than against a number copied out of the fixture.
    const shares = new Map(
      marks.map((s) => [s.key, s.status.kind === 'scored' ? s.status.value / total : 0]),
    )

    const stores = setup(base, section, assignment)
    await user.click(screen.getByRole('tab', { name: grid.assignment.percent }))
    await user.click(screen.getByRole('button', { name: common.save }))
    await user.click(screen.getByRole('button', { name: grid.assignment.rescoreConfirm }))

    expect(scoringOf(stores, assignment.id)).toEqual({ kind: 'percent' })
    for (const score of scoresOn(stores, assignment.id)) {
      if (score.status.kind !== 'scored') continue
      expect(score.status.value).toBeCloseTo(shares.get(score.key) ?? -1)
    }
  })

  it('leaves everything alone when the teacher backs out', async () => {
    const user = userEvent.setup()
    const { base, section, assignment } = markedInPoints()
    const stores = setup(base, section, assignment)

    await user.click(screen.getByRole('tab', { name: grid.assignment.percent }))
    await user.click(screen.getByRole('button', { name: common.save }))
    await user.click(screen.getByRole('button', { name: common.cancel }))

    expect(scoringOf(stores, assignment.id)).toEqual(assignment.scoreType)
  })

  it('asks nothing when the scoring has not changed', async () => {
    const user = userEvent.setup()
    const { base, section, assignment } = markedInPoints()
    const stores = setup(base, section, assignment)

    await user.clear(screen.getByLabelText(common.name))
    await user.type(screen.getByLabelText(common.name), 'Renamed')
    await user.click(screen.getByRole('button', { name: common.save }))

    expect(screen.queryByText(grid.assignment.rescoreTitle('Renamed'))).toBeNull()
    const gb = stores.gradebook.getState().gradebook
    expect(gb?.assignments[assignment.id]?.title).toBe('Renamed')
  })

  it('says that a changed total moves grades, without asking', async () => {
    const user = userEvent.setup()
    const { base, section, assignment, marks } = markedInPoints()
    const stores = setup(base, section, assignment)

    const box = screen.getByLabelText(grid.assignment.pointsPossibleLabel)
    await user.clear(box)
    await user.type(box, '20')

    // Said while the number is being typed, because no mark moves and there is nothing to
    // agree to -- only every grade on the work to be warned about.
    expect(screen.getByText(grid.assignment.totalChanged(marks.length))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: common.save }))
    expect(screen.queryByText(grid.assignment.rescoreTitle(assignment.title))).toBeNull()
    expect(scoringOf(stores, assignment.id)).toEqual({ kind: 'points', total: 20 })
    // The marks stand exactly where they were; only what they are out of has moved.
    for (const score of scoresOn(stores, assignment.id)) {
      const before = marks.find((m) => m.key === score.key)
      if (before === undefined || score.status.kind !== 'scored') continue
      expect(score.status).toEqual(before.status)
    }
  })
})
