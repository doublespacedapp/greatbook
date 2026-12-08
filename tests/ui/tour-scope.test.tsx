import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import type { Gradebook } from '@/domain/schema'
import { type UiPrefs, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'
import { satisfiableStops, tourSection } from '@/ui/tour/steps'
import { tabsTour } from '@/ui/tour/tours'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { buildWorkingGradebook } from './wizard-gradebook'

// What a run of the tour holds, and what it puts back.
//
// Three questions, and all three used to have the same wrong answer -- the whole tour,
// from the first stop, on whatever screen the teacher happened to have left behind:
//
//   - the question mark on a tab, which asks about that tab,
//   - the offer saying something is new, which counted only the new stops,
//   - and a stop pointing into a spreadsheet, on a tab left showing the list.

// Longer than the five seconds vitest allows by default, for this file only.
//
// Each of these renders the whole shell and then walks a tour through it, which takes about
// three seconds on a quiet machine and more than five on a busy one -- so the suite failed
// here now and again with nothing wrong, which is worse than a slow test: a gate that cries
// wolf is a gate people stop reading. Still bounded, so a tour that genuinely hangs is still
// caught.
vi.setConfig({ testTimeout: 20_000 })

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
  // jsdom lays nothing out, so without this the runner never finds an anchor it points at.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(SOMEWHERE)
})

afterEach(() => {
  vi.restoreAllMocks()
})

function setUp(doc: Gradebook, seen: readonly string[] = [], settle?: (p: UiPrefs) => void) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(doc)
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  // Everything already read unless a test says otherwise, so the offer is not sitting over
  // the screen answering for the button under test.
  if (seen.length > 0) prefs.getState().noteTourStopsSeen(seen)
  // Before the first render, because the two Grades layouts arrive lazily and switching
  // between them mid-test swaps the toolbar out from under whatever was just found on it.
  settle?.(prefs.getState())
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
          <Shell />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

const everyStop = tabsTour.stops.map((s) => s.id)

// What the question mark on Grades runs: every stop on that tab this class can show,
// details included. Counted from the step list rather than written down, because adding a
// stop to Grades should not have to be remembered here as well.
const workingDoc = buildWorkingGradebook()
const gradesStops = satisfiableStops(tabsTour, {
  gb: workingDoc,
  sectionId: tourSection(workingDoc, null),
  premium: { kind: 'free' },
}).filter((s) => s.view === 'grid')

describe('the question mark on a tab', () => {
  it('walks that tab and no other, numbered from one', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook(), everyStop)

    await user.click(screen.getByRole('button', { name: /about this tab/i }))

    const card = await screen.findByRole('dialog')
    // Everything about Grades, not the seven of it the walk through the app uses.
    expect(gradesStops.length).toBeGreaterThan(7)
    expect(card).toHaveTextContent(`Step 1 of ${String(gradesStops.length)}`)
    // And it opens by saying what the tab is, rather than at the beginning of the tour.
    expect(card).toHaveTextContent('Grades')
    // The welcome stop, by its body: its title is one word that other cards also hold.
    expect(card).not.toHaveTextContent('A short tour of each tab.')
  })

  it('ends at the end of that tab rather than carrying on to the next', async () => {
    const user = userEvent.setup()
    setUp(buildWorkingGradebook(), everyStop)
    await user.click(screen.getByRole('button', { name: /about this tab/i }))
    await screen.findByRole('dialog')

    for (let i = 1; i < gradesStops.length; i += 1) {
      await user.click(screen.getByRole('button', { name: 'Next' }))
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
    }
    // The last of them is the last, so the button says so rather than carrying on to
    // Benchmarks.
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('a stop that points into a spreadsheet', () => {
  it('switches the tab to it, and puts the teacher back on the list afterwards', async () => {
    const user = userEvent.setup()
    // The tab as this teacher left it: the assignment list, where none of the stops
    // about entering scores has anything to point at.
    const stores = setUp(buildWorkingGradebook(), everyStop, (p) => {
      p.setGradesLayout('list')
    })
    expect(stores.prefs.getState().gradesLayout).toBe('list')

    await user.click(await screen.findByRole('button', { name: /about this tab/i }))
    await screen.findByRole('dialog')
    // Past the stop that opens the tab and onto the first one that points into the grid.
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => {
      expect(stores.prefs.getState().gradesLayout).toBe('grid')
    })
    // The entering-scores stop, by its body. Its title is "Scores", which the stop before
    // it also says in its body.
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'Type a score and press Enter to move down the column.',
      )
    })

    await user.click(screen.getByRole('button', { name: 'Skip' }))
    // Their own screen, as they left it.
    expect(stores.prefs.getState().gradesLayout).toBe('list')
  })
})
