import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { WayIn } from '@/ui/first-run/way-in'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Looking at the sample class before setting anything up.
//
// This used to replace the open gradebook with Room 14 and drop the teacher into the
// grid, so a look around became the thing they would then be marking in -- and the screen
// that asks where a gradebook should be kept had to carry an exception for it. Now it runs
// on its own in-memory stores and the teacher's own gradebook is untouched.

function setUp() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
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
      <TooltipProvider>
        {/* The sandbox renders the whole shell, which asks for the tour's context the
            same way it does in the app. */}
        <TourProvider>
          <WayIn />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('the offer to try a sample class', () => {
  it('says plainly that nothing in it is saved', async () => {
    const user = userEvent.setup()
    setUp()

    await user.click(screen.getByRole('button', { name: 'Try a sample' }))

    expect(screen.getByText('Room 14, a sample class. Nothing here is saved.')).toBeInTheDocument()
  })

  it('leaves the teacher no gradebook of their own', async () => {
    const user = userEvent.setup()
    const stores = setUp()

    await user.click(screen.getByRole('button', { name: 'Try a sample' }))

    // The whole point. Replacing it was what made the sample durable, dirty, and the
    // teacher's, none of which they asked for by looking at it.
    expect(stores.gradebook.getState().gradebook).toBeNull()
  })

  it('goes back to the first screen, where it was left', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(screen.getByRole('button', { name: 'Try a sample' }))

    await user.click(screen.getByRole('button', { name: 'Back to the start' }))

    expect(screen.getByRole('heading', { name: 'Welcome to Greatbook' })).toBeInTheDocument()
  })
})

// Asking what a tab is for while looking at the sample.
//
// The question mark is the only way to a tab's own stops, and the sample is where somebody
// deciding about the app is pressing it. It opened nothing at all: the tour's provider sits
// above the sample and looked at the teacher's own gradebook, which in first run is none.
describe('the question mark inside the sample', () => {
  it(`opens that tab's stops, against the sample`, async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(screen.getByRole('button', { name: 'Try a sample' }))

    await user.click(
      screen.getAllByRole('button', { name: 'About this tab' })[0] ?? screen.getByText('missing'),
    )

    // A card, and its first stop is about the tab that was asked about rather than about
    // whatever the walk through the whole app starts with.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('leaves the sample open when the tour is done', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(screen.getByRole('button', { name: 'Try a sample' }))
    await user.click(
      screen.getAllByRole('button', { name: 'About this tab' })[0] ?? screen.getByText('missing'),
    )

    // Skip is the quickest way out of a card, and what it must not take with it is the
    // sample: the teacher opened that themselves, and the tour is a guest in it.
    const skip = screen.queryByRole('button', { name: /Skip|Done/ })
    if (skip !== null) await user.click(skip)

    expect(screen.getByText('Room 14, a sample class. Nothing here is saved.')).toBeInTheDocument()
  })
})
