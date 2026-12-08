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

// The tour walks each screen the way the screen is read: left to right, top to bottom.
//
// That rule is easy to state and easy to break, because it is a fact about two files at
// once -- the order the stops are listed in tours.ts, and the order the elements they
// point at happen to be in after somebody moves a control. Moving the grid/list switch to
// the front of a toolbar, or the report picker above the student list, breaks it silently:
// the tour still runs, still finds everything, and simply sends the teacher back up the
// screen between one card and the next.
//
// So it is checked against the document rather than against a list kept here. Each screen
// is rendered exactly as the runner sets it up, and the stops that point at it are
// required to be in the same order as the elements they point at.
//
// Two kinds of stop sit outside the rule and say so in tours.ts:
//
//   intro   points at the tab's own button in the strip above, not at anything on the
//           screen, and opens its group on purpose.
//   leads   the one or two stops that say what the tab is for, which lead their group
//           ahead of the toolbar over them.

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

const ordered = satisfiableStops(tabsTour, {
  gb: gradebookDoc,
  sectionId: tourSection(gradebookDoc, null),
  premium: { kind: 'free' },
}).filter((s) => s.anchor !== null && s.intro !== true && s.leads !== true)

// The screens the stops name, each with the stops that point at it, in the order the tour
// reads them.
type Where = { view: View; layout: WayOfLooking | undefined }
const byScreen = new Map<string, { where: Where; stops: { id: string; anchor: string }[] }>()
for (const stop of ordered) {
  // A stop with no tab of its own is read wherever the teacher already is, and the shell
  // opens on Grades.
  const where: Where = { view: stop.view ?? 'grid', layout: stop.layout }
  const key = `${where.view}${where.layout === undefined ? '' : ` (${where.layout})`}`
  const entry = byScreen.get(key) ?? { where, stops: [] }
  // A stop naming a row of controls is placed at the first of them, which is where the
  // eye reaches the row.
  const first = typeof stop.anchor === 'string' ? stop.anchor : stop.anchor?.[0]
  if (first !== undefined) entry.stops.push({ id: stop.id, anchor: first })
  byScreen.set(key, entry)
}

// Screens with one stop have no order to be in.
const screens = [...byScreen].filter(([, { stops }]) => stops.length > 1)

describe('the order the tour walks a screen', () => {
  for (const [name, { where, stops }] of screens) {
    it(`reads down ${name}`, async () => {
      const gradebook = createGradebookStore({ repository: createMemoryRepository() })
      gradebook.getState().replace(gradebookDoc)
      const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
      prefs.getState().setView(where.view)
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

      const found: { id: string; anchor: string; at: Element }[] = []
      for (const { id, anchor } of stops) {
        await waitFor(
          () => {
            expect(findAnchors(anchor as Parameters<typeof findAnchors>[0])).not.toHaveLength(0)
          },
          { timeout: 3000 },
        )
        const at = findAnchors(anchor as Parameters<typeof findAnchors>[0])[0]
        if (at !== undefined) found.push({ id, anchor, at })
      }

      for (let i = 1; i < found.length; i += 1) {
        const before = found[i - 1]
        const after = found[i]
        if (before === undefined || after === undefined) continue
        // A container and something inside it are in order: the container is where the
        // eye starts. Anything else has to come strictly later in the document.
        const relation = before.at.compareDocumentPosition(after.at)
        const inOrder =
          (relation & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 ||
          (relation & Node.DOCUMENT_POSITION_CONTAINED_BY) !== 0
        expect(
          inOrder,
          `on ${name} the tour reads "${before.id}" (${before.anchor}) before "${after.id}" (${after.anchor}), but the screen has them the other way round`,
        ).toBe(true)
      }
    })
  }
})
