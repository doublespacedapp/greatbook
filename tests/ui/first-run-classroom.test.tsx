import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { FirstRun } from '@/ui/first-run/first-run'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

import allGrades from '../fixtures/classroom/all-grades.csv?raw'

const BUTTON = 'Start from a Google Classroom download'

// The file picker is a hidden input and a dialog jsdom does not have, so the one function
// that opens it is replaced. Everything the teacher sees afterwards is real.
vi.mock('@/ui/lib/files', async () => {
  const actual = await vi.importActual<typeof import('@/ui/lib/files')>('@/ui/lib/files')
  return {
    ...actual,
    pickFile: () => Promise.resolve(new File([allGrades], 'all-grades.csv', { type: 'text/csv' })),
    readTextFile: () => Promise.resolve(allGrades),
  }
})

function renderFirstRun(paid: boolean) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const premium = testPremiumStore(paid)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium,
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <FirstRun />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// Getting to the class step, which is where the download is offered.
async function toClassStep() {
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
}

// A class has to be named before first run will go on, whether or not a download was
// used: the file this fixture stands for does not say what the class is called.
async function nameTheClass() {
  await userEvent.type(screen.getByLabelText('Class name'), 'Room 14')
}

describe('starting a new gradebook from a Google Classroom download', () => {
  // Free, and it used to be paid. A teacher who grades in Google Classroom should not
  // have to type their class list in at all, and that is true on the first screen they
  // ever see, before they could have bought anything.
  it('is offered on the class step to a teacher who has bought nothing', async () => {
    renderFirstRun(false)
    await toClassStep()
    expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled()
    expect(screen.queryByText('A premium feature.')).not.toBeInTheDocument()
  })

  it('fills the class list from the file, so the split of each name is still shown', async () => {
    renderFirstRun(true)
    await toClassStep()
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))

    expect(await screen.findByText('4 students')).toBeInTheDocument()
    // The same correctable name boxes a pasted roster gets, not a list of its own.
    expect(screen.getByLabelText('First name, row 1')).toHaveValue('Alexander')
    expect(screen.getByLabelText('Last name, row 1')).toHaveValue('Kim')
  })

  it('offers the assignments and marks as one question, ticked', async () => {
    renderFirstRun(true)
    await toClassStep()
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))

    const offer = await screen.findByRole('checkbox', {
      name: /Include 4 assignments and 11 marks/,
    })
    expect(offer).toBeChecked()
  })

  // The whole point of doing this at the end of first run rather than on the step: a
  // class, a grading period, a subject and a category have to exist before work can be
  // filed under them.
  it('creates the class with the students, the assignments and the marks', async () => {
    const stores = renderFirstRun(true)
    await toClassStep()
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))
    await screen.findByText('4 students')
    await nameTheClass()

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Open gradebook' }))

    const gb = stores.gradebook.getState().gradebook
    expect(gb).not.toBeNull()
    expect(Object.values(gb?.students ?? {})).toHaveLength(4)
    expect(
      Object.values(gb?.assignments ?? {})
        .map((a) => a.title)
        .sort(),
    ).toEqual(['Fractions Test', 'Quiz 1', 'Quiz 1', 'Reading Log'])
    expect(Object.values(gb?.scores ?? {})).toHaveLength(11)
    // Every student gained the link back to the download, so a later import of the same
    // class finds them rather than adding them again.
    expect(Object.values(gb?.students ?? {}).every((s) => s.source !== undefined)).toBe(true)
  })

  it('brings only the class list when the offer is unticked', async () => {
    const stores = renderFirstRun(true)
    await toClassStep()
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))
    await screen.findByText('4 students')

    await userEvent.click(
      screen.getByRole('checkbox', { name: /Include 4 assignments and 11 marks/ }),
    )
    await nameTheClass()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Open gradebook' }))

    const gb = stores.gradebook.getState().gradebook
    expect(Object.values(gb?.students ?? {})).toHaveLength(4)
    expect(Object.values(gb?.assignments ?? {})).toEqual([])
    expect(Object.values(gb?.scores ?? {})).toEqual([])
  })
})
