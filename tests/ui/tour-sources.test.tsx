import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'
import { tabsTour } from '@/ui/tour/tours'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { buildWizardGradebook, buildWorkingGradebook } from './wizard-gradebook'

// How far in the first stop is that names a tab. The ones before it are about the shell
// -- the class picker, the strip, the buttons at the far end -- and are read wherever the
// teacher already is, so none of them moves anything.
const stopsBeforeATab = tabsTour.stops.findIndex((s) => s.view !== null)
// And the tab it arrives on, read off the list rather than written down, because which
// tab the bar draws first is a thing that moves.
const firstTab = tabsTour.stops[stopsBeforeATab]?.view

// A tour runs on the teacher's own gradebook wherever it has anything to show, and on a
// sample class held in memory where it does not. These are the two things that must hold
// whichever it picks: their gradebook is not written to, and their screen is put back.

// The strip above the sample class, matched on the half of it the offer banner does
// not also say.
const SAMPLE_STRIP = /Nothing here is saved/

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

function setUp(doc: Gradebook) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(doc)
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
          <Shell />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('a tour of the sample class', () => {
  it('is what a gradebook the wizard has just made gets, and says so', async () => {
    const user = userEvent.setup()
    setUp(buildWizardGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))

    await screen.findByRole('dialog')
    expect(screen.getByText(SAMPLE_STRIP)).toBeInTheDocument()
    // Room 14 is on screen, and their own class is not the one being shown.
    await waitFor(() => {
      expect(screen.getAllByText(/Room 14/).length).toBeGreaterThan(0)
    })
  })

  it('leaves the teacher own gradebook exactly as it was', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWizardGradebook())
    const before = JSON.stringify(stores.gradebook.getState().gradebook)
    const saveBefore = stores.gradebook.getState().saveStatus.kind

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Skip' }))

    expect(JSON.stringify(stores.gradebook.getState().gradebook)).toBe(before)
    // Nothing was marked as needing saving either, which is the part that would have
    // written the sample over their file.
    expect(stores.gradebook.getState().saveStatus.kind).toBe(saveBefore)
  })

  it('drives its own tabs and not the teacher own', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWizardGradebook())
    stores.prefs.getState().setView('trends')

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    // Several stops in, all of which name a tab of their own.
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(stores.prefs.getState().view).toBe('trends')
  })

  it('leaves out the banners, which have nothing to say about a demo', async () => {
    const user = userEvent.setup()
    setUp(buildWizardGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    // The offer itself is one of them, and it is the one that would otherwise appear
    // inside the tour it started.
    expect(screen.queryByText('Guided tour')).not.toBeInTheDocument()
    expect(screen.queryByText('Install Greatbook')).not.toBeInTheDocument()
  })

  it('is gone, with its class, when the tour is left', async () => {
    const user = userEvent.setup()
    setUp(buildWizardGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')

    await user.click(screen.getByRole('button', { name: 'Leave the tour' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(SAMPLE_STRIP)).not.toBeInTheDocument()
    // Their own class is back in front of them.
    expect(screen.getAllByText(/Room 12/).length).toBeGreaterThan(0)
  })
})

describe('a tour of the teacher own class', () => {
  it('is what a class with work in it gets, with no sample and no strip', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook())
    await user.click(screen.getByRole('button', { name: 'Take a tour' }))

    await screen.findByRole('dialog')
    expect(screen.queryByText(SAMPLE_STRIP)).not.toBeInTheDocument()
  })

  // It is driving their real preferences here, so this is the one it has to put back.
  it('puts the tab they were on back, when it is skipped', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    stores.prefs.getState().setView('trends')

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    // As far as the stop that opens the first tab, which is the first one that moves the
    // teacher anywhere: the ones before it are read wherever they already are.
    for (let i = 0; i < stopsBeforeATab; i += 1) {
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }
    await waitFor(() => {
      expect(stores.prefs.getState().view).toBe(firstTab)
    })

    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(stores.prefs.getState().view).toBe('trends')
  })

  it('puts it back on Escape too', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    stores.prefs.getState().setView('trends')

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    // As far as the stop that opens the first tab, which is the first one that moves the
    // teacher anywhere: the ones before it are read wherever they already are.
    for (let i = 0; i < stopsBeforeATab; i += 1) {
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }
    await waitFor(() => {
      expect(stores.prefs.getState().view).toBe(firstTab)
    })

    await user.keyboard('{Escape}')
    expect(stores.prefs.getState().view).toBe('trends')
  })

  // Nothing in the tour changes one, and the blocker over the screen is what keeps a
  // stray click from doing it. A narrowed grid left behind after a tour somebody only
  // read would be the worst kind of surprise.
  it('changes none of their filters', async () => {
    const user = userEvent.setup()
    const stores = setUp(buildWorkingGradebook())
    const before = JSON.stringify([
      stores.prefs.getState().shared,
      stores.prefs.getState().gradeFilters,
    ])

    await user.click(screen.getByRole('button', { name: 'Take a tour' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Skip' }))

    expect(
      JSON.stringify([stores.prefs.getState().shared, stores.prefs.getState().gradeFilters]),
    ).toBe(before)
  })
})

// Asking what one tab is for.
//
// This used to be decided by the spreadsheet for every tour, whichever tab was asked
// about: a teacher with no assignments got Room 14 even when the tab they pointed at was
// full of their own work. One tab is one source either way, so there is nothing to swap
// mid-run and nothing the all-or-nothing rule is protecting.
describe('the question mark on one tab', () => {
  // The other half of the same rule: a tab with nothing of theirs on it still falls back.
  it('still uses the sample for a tab with nothing of their own to show', async () => {
    const user = userEvent.setup()
    // Grades is where the shell opens, so this is the tab in front of them already.
    setUp(buildWizardGradebook())

    await user.click(screen.getByRole('button', { name: 'About this tab' }))

    await screen.findByRole('dialog')
    expect(screen.getByText(SAMPLE_STRIP)).toBeInTheDocument()
  })
})
