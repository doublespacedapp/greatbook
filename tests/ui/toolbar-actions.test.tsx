import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { assignments, behaviors, benchmarks, contacts, lists } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { type Layout, type UiPrefs, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BehaviorsView } from '@/ui/behaviors/behaviors-view'
import { BenchmarksView } from '@/ui/benchmarks/benchmarks-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ContactsView } from '@/ui/contacts/contacts-view'
import { GradesView } from '@/ui/grid/grades-view'
import { ListsView } from '@/ui/lists/lists-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The thing a tab is for should be reachable from either of its layouts, be called the
// same thing in both, and look like the same kind of control on every tab.
//
// Each of these buttons was written out once per layout, and they had drifted: the
// contacts list had no way to record a contact at all, the benchmarks list had no way to
// add a session, two of them had no plus, and the benchmarks toolbar renamed its own
// button from "Add benchmark" to "New benchmark" once the class had one test.
//
// Driven through the real views rather than checked in the copy table, because the drift
// was never in the words -- both layouts read the same key -- but in which layout rendered
// them at all.
const TABS = [
  {
    name: 'grades',
    view: <GradesView />,
    setLayout: (p: UiPrefs, l: Layout) => {
      p.setGradesLayout(l)
    },
    actions: [assignments.add],
  },
  {
    name: 'benchmarks',
    view: <BenchmarksView />,
    setLayout: (p: UiPrefs, l: Layout) => {
      p.setBenchmarksLayout(l)
    },
    actions: [benchmarks.addBenchmark, benchmarks.addSitting],
  },
  {
    name: 'behaviors',
    view: <BehaviorsView />,
    setLayout: (p: UiPrefs, l: Layout) => {
      p.setBehaviorsLayout(l)
    },
    actions: [behaviors.record],
  },
  {
    name: 'contacts',
    view: <ContactsView />,
    setLayout: (p: UiPrefs, l: Layout) => {
      p.setContactsLayout(l)
    },
    actions: [contacts.record],
  },
  {
    name: 'lists',
    view: <ListsView />,
    setLayout: (p: UiPrefs, l: Layout) => {
      p.setListsLayout(l)
    },
    actions: [lists.add],
  },
]

const LAYOUTS: Layout[] = ['grid', 'list']

function setup(tab: (typeof TABS)[number], layout: Layout) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  // Set through the store rather than by clicking the switch, so a broken switch cannot
  // make both cases pass by leaving them on the same layout.
  tab.setLayout(prefs.getState(), layout)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  return render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>{tab.view}</TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

describe('what each tab is for, in both of its layouts', () => {
  for (const tab of TABS) {
    for (const layout of LAYOUTS) {
      it(`${tab.name} offers its actions in the ${layout} layout, each with a plus`, async () => {
        const { unmount } = setup(tab, layout)
        for (const label of tab.actions) {
          // findBy rather than getBy: the grades list arrives lazily.
          const button = await screen.findByRole('button', { name: label })
          // The plus is the shape these share across tabs. lucide draws it as an svg.
          expect(button.querySelector('svg'), `${label} has no icon`).not.toBeNull()
        }
        unmount()
      })
    }
  }

  // Counted totals sat in two of these toolbars and nowhere else, which made those two
  // look like they were reporting something the others withheld.
  for (const tab of TABS) {
    for (const layout of LAYOUTS) {
      it(`${tab.name} does not count what is listed in the ${layout} layout`, async () => {
        const { unmount } = setup(tab, layout)
        for (const label of tab.actions) await screen.findByRole('button', { name: label })
        expect(screen.queryByText(/^\d+ assignments$/)).not.toBeInTheDocument()
        expect(screen.queryByText(/^\d+ benchmarks?$/)).not.toBeInTheDocument()
        unmount()
      })
    }
  }
})
