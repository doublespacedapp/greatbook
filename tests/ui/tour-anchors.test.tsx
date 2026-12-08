import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import { type View, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { findAnchors } from '@/ui/tour/anchors'
import { type WayOfLooking, writeLayout } from '@/ui/tour/view-layout'
import { satisfiableStops, tourSection } from '@/ui/tour/steps'
import { TourProvider } from '@/ui/tour/tour-context'
import { tabsTour } from '@/ui/tour/tours'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { buildWorkingGradebook } from './wizard-gradebook'

// Every element a stop points at has to be on the screen its stop names.
//
// This is the check that was missing when a stop named an element nothing rendered: the
// only symptom was that stop quietly not appearing. It appears now, in the middle of the
// screen with nothing ringed, which is better for the teacher and no easier to notice.
// Nothing else would catch the same mistake next time an anchor is renamed.
//
// A stop names the tab its anchor is on and, for the tabs with two layouts, which of them.
// Both are set here, exactly as the runner sets them, because a stop about the spreadsheet
// genuinely has nothing to point at while the list is showing and that is not a fault.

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
  // findAnchors takes a zero-sized element for a view still arriving, and jsdom reports
  // every element as zero by zero.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(SOMEWHERE)
})

const gradebookDoc = buildWorkingGradebook()

// Only the stops this gradebook can show. A stop whose predicate is false is one whose
// anchor is not meant to be on the screen, and looking for it would be testing the
// opposite of what the predicate says.
const shownStops = satisfiableStops(tabsTour, {
  gb: gradebookDoc,
  sectionId: tourSection(gradebookDoc, null),
  premium: { kind: 'free' },
})

// The screens the stops name -- a tab, and the layout inside it where that matters --
// each with the stops that expect to find something there.
type Where = { view: View; layout: WayOfLooking | undefined }
const byScreen = new Map<string, { where: Where; stops: { id: string; anchor: string }[] }>()
for (const stop of shownStops) {
  if (stop.anchor === null) continue
  const names = typeof stop.anchor === 'string' ? [stop.anchor] : stop.anchor
  // A stop with no tab of its own is read wherever the teacher already is, and the shell
  // opens on Grades.
  const where: Where = { view: stop.view ?? 'grid', layout: stop.layout }
  const key = `${where.view}${where.layout === undefined ? '' : ` (${where.layout})`}`
  const entry = byScreen.get(key) ?? { where, stops: [] }
  for (const anchor of names) entry.stops.push({ id: stop.id, anchor })
  byScreen.set(key, entry)
}

describe('the elements the tour points at', () => {
  for (const [name, { where, stops }] of byScreen) {
    it(`are all on ${name}`, async () => {
      const gradebook = createGradebookStore({ repository: createMemoryRepository() })
      gradebook.getState().replace(gradebookDoc)
      const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
      prefs.getState().setView(where.view)
      // Setup parked on a row other than the one the stop is about, which is a state a
      // teacher leaves it in and the one this test would otherwise never see: a fresh
      // shell opens on Class, so a stop about the Class panel would be found whether or
      // not the runner had opened anything. Starting somewhere else is what makes the
      // writeLayout below load-bearing.
      prefs.getState().setSetupPanel('lists')
      // Set the way the runner sets it, before the first render, because switching a
      // layout swaps a lazily loaded half of the tab in.
      // Through writeLayout rather than a chain of ifs per tab, which is what the runner
      // itself uses: one place knows how to put a tab into a way of looking, and a fifth
      // tab with three of them does not have to be added here too.
      if (where.layout !== undefined) writeLayout(prefs.getState(), where.view, where.layout)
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

      // Every tab but Grades arrives lazily.
      await waitFor(() => {
        expect(screen.getByRole('banner')).toBeInTheDocument()
      })

      for (const { id, anchor } of stops) {
        await waitFor(
          () => {
            expect(
              findAnchors(anchor as Parameters<typeof findAnchors>[0]),
              `the stop "${id}" points at "${anchor}", which nothing on ${name} renders`,
            ).not.toHaveLength(0)
          },
          { timeout: 3000 },
        )
      }
    })
  }
})
