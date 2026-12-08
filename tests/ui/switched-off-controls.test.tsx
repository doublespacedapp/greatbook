import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore, selectRoster } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ClassPanel } from '@/ui/setup/class-panel'
import { GradingPanel } from '@/ui/setup/grading-panel'
import { StudentsPanel } from '@/ui/setup/students-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// A control that is switched off says why on the screen, not on a hover.
//
// Both of these used to carry a `title` that appeared only in the disabled state, which is
// exactly the state a hover cannot be read in: `disabled:pointer-events-none` means the
// control reports no hover at all. PaidOnly states the rule this follows.

function setUp(node: React.ReactNode) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>{node}</TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook }
}

describe('the bottom row of a scale', () => {
  // The minimum on the bottom row cannot be typed, and the row cannot be removed. Neither
  // fact is on a hover, because neither control would report one, and neither is written
  // under the list either: the sentence that was there has gone with the rest of the hints.
  it('leaves the controls off with nothing on them to read', () => {
    setUp(<GradingPanel />)

    const minimums = screen.getAllByLabelText('Minimum percent')
    const bottom = minimums[minimums.length - 1]
    if (bottom === undefined) throw new Error('no levels')
    expect(bottom).toBeDisabled()
    expect(bottom).not.toHaveAttribute('title')
  })
})

describe('sorting a roster that is already sorted', () => {
  it('says so in the heading rather than on the button', () => {
    const { gradebook } = setUp(<StudentsPanel />)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const sectionId = Object.keys(gb.sections)[0]
    if (sectionId === undefined) throw new Error('fixture changed')

    const sort = screen.getByRole('button', { name: 'Sort A to Z' })
    const roster = selectRoster(gb, sectionId as never)
    const alphabetical = [...roster].every(
      (r, i, all) =>
        i === 0 || (all[i - 1]?.student.lastName ?? '').localeCompare(r.student.lastName) <= 0,
    )

    // Whichever the fixture happens to be, the sentence and the button agree: it is on the
    // screen when the button is off, and never on the button itself.
    expect(sort).not.toHaveAttribute('title')
    if (alphabetical) {
      expect(screen.getByText(/\d+ in .+\. Sorted by last name\./)).toBeInTheDocument()
    } else {
      expect(screen.queryByText(/\d+ in .+\. Sorted by last name\./)).not.toBeInTheDocument()
    }
  })
})

// The Setup row of the tab list is the third of these: a class with no Setup tab has
// nowhere to turn anything back on, so that row cannot be switched off. There is no
// switched-off switch, because a switched-off switch could not have said so.
describe('the one tab that cannot be switched off', () => {
  it('says so on the row, with no switch and no title', () => {
    setUp(<ClassPanel />)

    expect(screen.queryByRole('switch', { name: 'Setup' })).not.toBeInTheDocument()
    const said = screen.getByText('Always on.')
    expect(said).toBeInTheDocument()
    expect(said.closest('div')?.querySelectorAll('[title]')).toHaveLength(0)
    // The other rows do have one, so this is the Setup row being different rather than
    // the list having no switches at all.
    expect(screen.getByRole('switch', { name: 'Data' })).toBeInTheDocument()
  })
})
