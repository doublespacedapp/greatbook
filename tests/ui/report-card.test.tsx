import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ReportCardView } from '@/ui/report-card/report-card-view'

type GradebookStore = ReturnType<typeof createGradebookStore>

// Every report in the gradebook deleted, which is where a new class starts.
function withoutReports(gradebook: GradebookStore) {
  gradebook.getState().commit((d, at) => {
    for (const r of Object.values(d.reports)) actions.removeReport(d, r.id, at)
  })
}

// Every student taken out of every class.
function withoutStudents(gradebook: GradebookStore) {
  gradebook.getState().commit((d, at) => {
    for (const e of Object.values(d.enrollments))
      actions.removeStudentFromSection(d, e.sectionId, e.studentId, at)
  })
}

function setup(prepare?: (gradebook: GradebookStore) => void) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  prepare?.(gradebook)
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const q1 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
    (t) => t.name === 'Quarter 1',
  )
  if (q1 !== undefined)
    prefs.getState().setShared({ range: { start: q1.startDate, end: q1.endDate } })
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
          <ReportCardView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('the Reports tab with nothing to show', () => {
  it('offers Add report when the class has no report', async () => {
    const user = userEvent.setup()
    setup(withoutReports)

    expect(screen.getByRole('heading', { name: 'No reports yet' })).toBeInTheDocument()
    const add = screen.getAllByRole('button', { name: 'Add report' })
    expect(add).toHaveLength(2)

    const underTheWords = add[1]
    if (underTheWords === undefined) throw new Error('no second Add report button')
    await user.click(underTheWords)

    expect(await screen.findByPlaceholderText('New report')).toBeInTheDocument()
  })

  it('sends a class with no students to the Students panel in Setup', async () => {
    const user = userEvent.setup()
    const { prefs } = setup(withoutStudents)

    expect(screen.getByRole('heading', { name: 'No students yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add report' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to Setup' }))

    expect(prefs.getState().view).toBe('setup')
    expect(prefs.getState().setupPanel).toBe('students')
  })

  it('asks for students first when the class has neither', () => {
    setup((gradebook) => {
      withoutReports(gradebook)
      withoutStudents(gradebook)
    })

    expect(screen.getByRole('heading', { name: 'No students yet' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No reports yet' })).not.toBeInTheDocument()
  })
})

describe('report card', () => {
  it('shows the first student with every subject that has work', () => {
    setup()
    expect(screen.getByRole('article', { name: 'Report card for Avery Chen' })).toBeInTheDocument()
    for (const name of ['Math', 'Reading', 'Writing', 'Science']) {
      expect(screen.getByRole('heading', { name: new RegExp(name) })).toBeInTheDocument()
    }
    expect(screen.getByText('4.NBT.B.5')).toBeInTheDocument()
  })

  it('steps to the next student with the arrow button', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Next student' }))
    expect(
      screen.getByRole('article', { name: 'Report card for Jordan Brooks' }),
    ).toBeInTheDocument()
  })

  it('saves a grade and comment, then finalizes and reopens', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const grade = screen.getByLabelText('Math report card grade')
    await user.type(grade, 'A-')
    await user.tab()
    const comment = screen.getByLabelText('Math comment')
    await user.type(comment, 'Strong quarter.')
    await user.tab()
    const card = () => Object.values(gradebook.getState().gradebook?.reportCards ?? {})[0]
    expect(card()?.subjects[0]).toMatchObject({ assignedGrade: 'A-', comment: 'Strong quarter.' })

    await user.click(screen.getByRole('button', { name: 'Finalize' }))
    expect(card()?.finalizedAt).toBeDefined()
    // The banner says the day the card was settled, which the bare status chip does not.
    expect(screen.getByText(/^Grades as of \w+ \d+, \d+\.$/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Math report card grade')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reopen' }))
    expect(card()?.finalizedAt).toBeUndefined()
    expect(screen.getByLabelText('Math report card grade')).toHaveValue('A-')
  })

  it('keeps a line on a finalized card after its standard is deleted', async () => {
    // A finalized card is meant to be the account as it stood. Its rows were read from the
    // live standards tree, though, with the frozen numbers looked up against it by id, so
    // deleting a standard in the spring took a whole line off a card issued in the autumn
    // -- the line, not the numbers -- and a parent holding the paper had a row the reprint
    // did not.
    const user = userEvent.setup()
    const { gradebook } = setup()

    await user.click(screen.getByRole('button', { name: 'Finalize' }))
    const card = Object.values(gradebook.getState().gradebook?.reportCards ?? {})[0]
    const frozen = card?.subjects.flatMap((s) => s.computed?.standards ?? [])[0]
    if (frozen?.label === undefined) throw new Error('the card froze no standards')
    expect(screen.getByText(frozen.label)).toBeInTheDocument()

    gradebook.getState().commit((d, at) => {
      actions.removeStandard(d, frozen.standardId, at)
    })

    expect(gradebook.getState().gradebook?.standards[frozen.standardId]).toBeUndefined()
    expect(screen.getByText(frozen.label)).toBeInTheDocument()
  })
})
