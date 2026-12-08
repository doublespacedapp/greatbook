import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { TourOffer } from '@/ui/tour/tour-offer'
import { tabsTour } from '@/ui/tour/tours'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { buildWorkingGradebook } from './wizard-gradebook'

// The card that says something is new, and what pressing it shows.
//
// It counted the stops the teacher had neither read nor waved away, said "a short tour of
// what has been added", and then started the whole tour from its first stop. Two of the
// three agreed; the one that mattered did not.

const SOMEWHERE: DOMRect = {
  top: 40,
  left: 60,
  width: 200,
  height: 30,
  bottom: 70,
  right: 260,
  x: 60,
  y: 40,
  toJSON: () => ({}),
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(SOMEWHERE)
})

afterEach(() => {
  vi.restoreAllMocks()
})

// Every stop but the two the Contacts tab has, which is the state a teacher is in the
// moment they turn that tab on: they have read the tour, and one tab of it is new.
const readEverythingBut = ['contacts-tab', 'contacts']

function setUp(seen: readonly string[]) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildWorkingGradebook())
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  prefs.getState().noteTourStopsSeen(seen)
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
          <TourOffer />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('the offer when one tab is new', () => {
  const seen = tabsTour.stops.map((s) => s.id).filter((id) => !readEverythingBut.includes(id))

  it('is worded as an addition rather than as a tour', () => {
    setUp(seen)
    expect(screen.getByText('New features')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take a tour' })).toBeInTheDocument()
  })

  it('shows the new stops and stops there, rather than replaying the tour', async () => {
    const user = userEvent.setup()
    setUp(seen)
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))

    const card = await screen.findByRole('dialog')
    // Two stops, not the whole tour, and the first is the one that says which tab this is.
    await waitFor(() => {
      expect(screen.getByText('Step 1 of 2')).toBeInTheDocument()
    })
    expect(card).toHaveTextContent('Contacts')
    // The welcome stop, by its body: its title is one word that other cards also hold.
    expect(card).not.toHaveTextContent('A short tour of each tab.')

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(screen.getByText('Step 2 of 2')).toBeInTheDocument()
    })
    // The second is the last, so the way out says Done.
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // The stop that opens the tab has been read before. It comes anyway, because a stop
  // pointing at a control on a tab the teacher is not looking at, shown with nothing
  // before it, is a jump rather than a tour.
  it('brings the stop that opens the tab, even though it was read', async () => {
    const user = userEvent.setup()
    const stores = setUp(seen)
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    await waitFor(() => {
      expect(stores.prefs.getState().seenTourStops).toContain('contacts-tab')
    })
  })
})
