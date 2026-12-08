import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import type { Question } from '@/domain/bring-together'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { type Disagreement, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext, useDestinations } from '@/ui/app-context'
import { TwoCopiesBanner } from '@/ui/shell/two-copies'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What a teacher is shown when two copies both moved on.
//
// The notice used to offer one thing: keep this computer or use the other, each of which
// sets an afternoon aside. It now offers the two or three things that genuinely differ,
// and those two buttons are what is left when even that cannot be done.
//
// These render the notice directly with a difference already raised, because what is under
// test is what a teacher reads and presses. That the difference is raised correctly in the
// first place, and that answering it lands the document, is settled in the store's own
// tests.

const marked = (gb: Gradebook, value: number): { gradebook: Gradebook; key: string } => {
  const enrollment = Object.values(gb.enrollments)[0]
  const assignment = Object.values(gb.assignments).find(
    (one) => one.sectionId === enrollment?.sectionId,
  )
  if (enrollment === undefined || assignment === undefined) throw new Error('fixture changed')
  const key = scoreKey(enrollment.studentId, assignment.id)
  return {
    key,
    gradebook: produce(gb, (draft) => {
      draft.scores[key] = {
        key,
        studentId: enrollment.studentId,
        assignmentId: assignment.id,
        status: { kind: 'scored', value },
        late: false,
        updatedAt: gb.meta.updatedAt,
      }
    }),
  }
}

function alsoAboutTheName(): Question {
  return {
    key: 'aThingAboutTheGradebook:name',
    cells: [],
    answers: ['here', 'there'],
    because: { kind: 'aThingAboutTheGradebook', field: 'name' },
  }
}

function aDifferenceAboutAMark() {
  const base = buildElementaryGradebook()
  const here = marked(base, 18)
  const there = marked(base, 16)
  const question: Question = {
    key: `changedOnBoth:scores:${here.key}`,
    cells: [{ map: 'scores', id: here.key }],
    answers: ['here', 'there'],
    because: { kind: 'changedOnBoth', map: 'scores', id: here.key },
  }
  return { here: here.gradebook, there: there.gradebook, question }
}

function show(gradebookHere: Gradebook, disagreement: Disagreement) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(gradebookHere)
  const destinations = testDestinations(gradebook)
  destinations.setState({ disagreement })
  const stores: AppStores = {
    gradebook,
    destinations,
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TheNotice />
    </StoresContext.Provider>,
  )
  return { destinations }
}

// Read from the store, which is how the shell renders it -- and the reason it matters here
// is that an answer is recorded in the store: a test holding its own copy of the difference
// would press a button and see nothing change, and would have called that passing.
function TheNotice() {
  const disagreement = useDestinations((s) => s.disagreement)
  if (disagreement === undefined) return null
  return <TwoCopiesBanner disagreement={disagreement} />
}

const withDifferences = (questions: readonly Question[], asItIsThere: Gradebook): Disagreement => ({
  where: 'drive',
  location: { kind: 'nameOnly', name: 'gradebook.greatbook.json' },
  differentGradebooks: false,
  differences: { questions, asItIsThere },
  answered: new Map(),
})

describe('the notice when two copies both moved on', () => {
  it('says what was combined and how much is left, rather than offering a whole year', () => {
    const { here, there, question } = aDifferenceAboutAMark()

    show(here, withDifferences([question], there))

    expect(screen.getByText(/The rest was combined automatically/)).toBeInTheDocument()
    expect(screen.getByText(/1 difference to settle/)).toBeInTheDocument()
    // The two buttons that each set an afternoon aside are not the offer any more.
    expect(screen.queryByRole('button', { name: /Keep what is on this computer/ })).toBeNull()
  })

  it('names the child and the work rather than the row the rule was about', async () => {
    // "changedOnBoth:scores:elem-stu-01:elem-asg-03" is what the merge calls it, and no
    // teacher can answer that.
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    const child = Object.values(here.students)[0]
    show(here, withDifferences([question], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(`${child?.firstName ?? ''} ${child?.lastName ?? ''}`)
    expect(dialog).toHaveTextContent(/was changed on both computers/)
  })

  it('shows what each copy holds, so the choice is made on the marks', async () => {
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    show(here, withDifferences([question], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))
    const dialog = await screen.findByRole('dialog')

    expect(dialog).toHaveTextContent('On this computer')
    expect(dialog).toHaveTextContent('18')
    expect(dialog).toHaveTextContent('On the other computer')
    expect(dialog).toHaveTextContent('16')
  })

  it('says nothing changes until every one of them is answered', async () => {
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    show(here, withDifferences([question], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))

    expect(await screen.findByText(/Nothing changes until all of them are answered/)).toBeVisible()
  })

  it('lights the side that was chosen and leaves both ways on screen', async () => {
    // Both stay, rather than the choice collapsing into a sentence about what was picked:
    // a teacher going down a list of four wants to see which way each went and to change
    // any of them with one press. Lit is said with aria-pressed as well as with color,
    // because a color says nothing to a screen reader.
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    const { destinations } = show(here, withDifferences([question], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))
    await user.click(await screen.findByRole('button', { name: 'Keep this one' }))

    expect(destinations.getState().disagreement?.answered.get(question.key)).toBe('here')
    expect(screen.getByRole('button', { name: 'Keep this one' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Use the other' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('will not combine anything until every difference has an answer', async () => {
    // The press that applies the set is its own, and it waits. Applying on the last answer
    // closed the panel under a teacher who was still looking at what they had chosen.
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    show(here, withDifferences([question, alsoAboutTheName()], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))
    const combine = await screen.findByRole('button', { name: 'Finish' })
    expect(combine).toBeDisabled()
    expect(screen.getByText('2 still to answer')).toBeInTheDocument()

    const keep = () => screen.getAllByRole('button', { name: 'Keep this one' })
    await user.click(keep()[0] ?? combine)

    expect(screen.getByText('1 still to answer')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finish' })).toBeDisabled()

    await user.click(keep()[1] ?? combine)

    expect(screen.getByRole('button', { name: 'Finish' })).toBeEnabled()
    expect(screen.queryByText(/still to answer/)).toBeNull()
  })

  it('changes the answer when the other side is pressed', async () => {
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    const { destinations } = show(here, withDifferences([question], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))
    await user.click(await screen.findByRole('button', { name: 'Keep this one' }))
    await user.click(screen.getByRole('button', { name: 'Use the other' }))

    expect(destinations.getState().disagreement?.answered.get(question.key)).toBe('there')
  })

  it('offers only the side the merge offered, where the other would erase marking', async () => {
    // A child removed on the other computer with marks entered for her here can be kept;
    // accepting the removal would take the marks with her, and there is nothing a teacher
    // gains from a button that does that.
    const user = userEvent.setup()
    const { here, there, question } = aDifferenceAboutAMark()
    show(here, withDifferences([{ ...question, answers: ['here'] }], there))

    await user.click(screen.getByRole('button', { name: 'Review differences' }))

    expect(await screen.findByRole('button', { name: 'Keep this one' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use the other' })).toBeNull()
  })

  it('still offers the choice between the two copies when there is nothing better', () => {
    // Two copies that could not be combined at all, which is what the old notice was for
    // and still the honest offer when the app has nothing else to say.
    const { here, there } = aDifferenceAboutAMark()
    show(here, { ...withDifferences([], there), differences: undefined })

    expect(
      screen.getByRole('button', { name: 'Keep what is on this computer' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Review differences' })).toBeNull()
  })
})
