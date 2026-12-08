import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { TourOffer } from '@/ui/tour/tour-offer'
import { tourSection, walkingStops } from '@/ui/tour/steps'
import { tabsTour } from '@/ui/tour/tours'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { buildWizardGradebook, buildWorkingGradebook } from './wizard-gradebook'

// The walk through the app on a class that has everything: every stop the tour of the
// tabs shows, which is every stop but the details each tab keeps behind its question
// mark. Counted from the step list rather than written down, so adding a stop does not
// have to be remembered here as well.
function walkOn(doc: Gradebook) {
  return walkingStops(tabsTour, {
    gb: doc,
    sectionId: tourSection(doc, null),
    premium: { kind: 'free' },
  })
}

const walk = walkOn(buildWorkingGradebook())

// jsdom lays nothing out, so every rectangle it reports is zero by zero and the runner
// would never find an anchor it was pointing at. Given a size, the measuring, the
// placing and the spotlight all run for real.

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

function setUp(gradebookDoc: Gradebook) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(gradebookDoc)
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
        <TourProvider>
          <TourOffer />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// The first two stops, told apart by their bodies. Their titles are "Tour" and "Classes",
// and a card is matched on any part of its text, so a title that short would also match
// other cards.
const WELCOME_BODY = 'A short tour of each tab.'
const CLASSES_BODY = 'Switches the class every tab shows.'

describe('the offer to take a tour', () => {
  it('is made to a teacher who has not seen it', () => {
    setUp(buildWorkingGradebook())
    expect(screen.getByText('Guided tour')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take a tour' })).toBeInTheDocument()
  })

  it('says the sample class is what will be shown, when it is', () => {
    setUp(buildWizardGradebook())
    expect(screen.getByText(/Room 14, a sample class/)).toBeInTheDocument()
  })

  // Their own class needs no explaining, and saying so would be odd.
  it('says nothing about a sample when the tour is of their own class', () => {
    setUp(buildWorkingGradebook())
    expect(screen.queryByText(/a sample class/)).not.toBeInTheDocument()
  })

  // A card in the middle of the screen, not a line under the top bar, so it reads as the
  // tour offering itself rather than as one more notice along the top.
  it('is a card in the middle of the screen', () => {
    setUp(buildWorkingGradebook())
    const offer = screen.getByRole('dialog')
    expect(offer).toHaveAttribute('aria-modal', 'true')
    expect(offer).toHaveTextContent('Guided tour')
  })

  it('takes Escape for an answer, the same as the button', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(stores.prefs.getState().declinedTourStops).toEqual(walk.map((s) => s.id))
  })

  it('goes quiet when it is waved away, and stays quiet', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Guided tour')).not.toBeInTheDocument()
    // Written down, so a reload does not bring it back. The details are not among them:
    // they were never offered, so waving the offer away is no answer about them.
    expect(stores.prefs.getState().declinedTourStops).toEqual(walk.map((s) => s.id))
  })

  it('is not made once every stop has been read', () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildWorkingGradebook())
    const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
    prefs.getState().noteTourStopsSeen(tabsTour.stops.map((s) => s.id))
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
    expect(screen.queryByText('Guided tour')).not.toBeInTheDocument()
    expect(screen.queryByText('New features')).not.toBeInTheDocument()
  })
})

describe('running a tour', () => {
  it('opens on the first stop and walks forward and back', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))

    const card = await screen.findByRole('dialog')
    expect(card).toHaveTextContent(WELCOME_BODY)
    expect(screen.getByText(`Step 1 of ${String(walk.length)}`)).toBeInTheDocument()
    // Nowhere to go back to from the first stop.
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(CLASSES_BODY)
    })

    await user.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(WELCOME_BODY)
    })
  })

  it('records each stop as it is shown, so leaving halfway keeps it', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    await waitFor(() => {
      expect(stores.prefs.getState().seenTourStops).toEqual(['welcome'])
    })

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(stores.prefs.getState().seenTourStops).toEqual(['welcome', 'classes'])
    })

    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The two that were read stay read; the rest are still ahead.
    expect(stores.prefs.getState().seenTourStops).toEqual(['welcome', 'classes'])
  })

  // Otherwise the banner comes straight back announcing the rest of the tour that was
  // just left, which is no answer to a button marked Skip.
  it('takes the rest of the tour as declined when it is left early', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(stores.prefs.getState().seenTourStops).toEqual(['welcome', 'classes'])
    })
    await user.click(screen.getByRole('button', { name: 'Skip' }))

    // Everything that was not reached, and nothing that was.
    const declined = stores.prefs.getState().declinedTourStops
    expect(declined).not.toContain('welcome')
    expect(declined).not.toContain('classes')
    expect(declined).toContain('tabs')
    expect(declined).toContain('finish')

    expect(screen.queryByText('Guided tour')).not.toBeInTheDocument()
    expect(screen.queryByText('New features')).not.toBeInTheDocument()
  })

  // Reaching the end shows every stop, so there is nothing left to decline.
  it('declines nothing when it is read to the end', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    for (let i = 1; i < walk.length; i += 1) {
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }
    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(stores.prefs.getState().declinedTourStops).toEqual([])
    expect(stores.prefs.getState().seenTourStops).toHaveLength(walk.length)
  })

  it('leaves on Escape', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('walks with the arrow keys', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    await user.keyboard('{ArrowRight}')
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(CLASSES_BODY)
    })
    await user.keyboard('{ArrowLeft}')
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(WELCOME_BODY)
    })
  })

  it('takes the offer off the screen while it is running', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    expect(screen.queryByText('Guided tour')).not.toBeInTheDocument()
  })

  // The step count is the stops this gradebook can show, not the length of the list, so
  // it has to be counted rather than written down anywhere.
  it('counts only the stops this class can show', async () => {
    const user = userEvent.setup()
    // No benchmarks set up, so not one stop about that tab is among them: the one that
    // opens it, the grid, the bands, the list, all of it. A whole group goes, not one
    // stop out of the middle of it. Counted off the full walk rather than written down,
    // so a stop added to the group does not have to be remembered here too.
    const noBenchmarks = { ...buildWorkingGradebook(), benchmarks: {} }
    setUp(noBenchmarks)

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    const shorter = walkOn(noBenchmarks)
    expect(shorter.some((s) => s.view === 'benchmarks')).toBe(false)
    expect(shorter.length).toBe(walk.filter((s) => s.view !== 'benchmarks').length)
    expect(screen.getByText(`Step 1 of ${String(shorter.length)}`)).toBeInTheDocument()
  })
})
