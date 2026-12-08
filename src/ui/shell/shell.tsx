import { Suspense, useState } from 'react'

import { shell } from '@/copy'
import { shownTabs } from '@/domain/tabs'

import { usePrefs } from '../app-context'
import { useCurrentSection } from '../hooks/use-current-section'
import { useSaveKeys } from '../hooks/use-save-keys'
import { useUndoKeys } from '../hooks/use-undo-keys'
import { Banners } from './banners'
import { TopBar } from './top-bar'
import { KeptView } from './kept-view'
import { keepStep, nothingKept } from './kept-views'
import { specFor, tabOf, viewFor } from './tabs'
import { TourOffer } from '../tour/tour-offer'

// embedded is the tour's sample class, which puts the shell inside a container that has
// already said what it is rather than directly on the page. Two things follow from that,
// and both are about being a guest: it fills its parent instead of the window, and it
// leaves off the banners, which are all about the teacher's own gradebook and the
// copies kept of it and so have nothing to say about a demo.
export function Shell({ embedded = false }: { embedded?: boolean }) {
  const chosen = usePrefs((p) => p.view)
  const section = useCurrentSection()
  const active = viewFor(chosen, section)
  const shownTab = tabOf(active)

  // The tabs the teacher has been on, kept so each is found as it was left. Adjusted
  // while rendering rather than in an effect: the list is worked out from what is on the
  // screen, and an effect would draw one frame with the new tab missing from it.
  const [kept, setKept] = useState(nothingKept)
  const keeping = keepStep(kept, section?.id, shownTab, shownTabs(section))
  if (keeping !== kept) setKept(keeping)

  // Ctrl+Z, Ctrl+Y and Ctrl+S. Both shells can be mounted at once, so each hook is told
  // which one this is and works out which of them the keyboard belongs to.
  useUndoKeys(embedded)
  useSaveKeys(embedded)

  return (
    <div
      className={
        // overflow-hidden and min-w-0 together are what make a grid scroll itself rather
        // than the window. Without them a table wider than the screen widens every box it
        // sits in, all the way out to the page, and the whole app slides left with the top
        // bar on it. With them the shell is pinned to the window and the only thing that
        // can scroll sideways is the box that says it may.
        // app-shell carries no styling. It is the handle the print stylesheet uses to
        // undo the two below, because paper has no window to fill and a report card
        // longer than the screen has to print past its first page.
        'app-shell bg-background text-foreground flex min-w-0 flex-col overflow-hidden ' +
        (embedded ? 'min-h-0 flex-1' : 'h-screen')
      }
    >
      <TopBar />
      {/* One line at most, ranked rather than stacked: see banners.tsx. */}
      {!embedded && <Banners />}
      {/* A card in the middle of the screen rather than a line up here, so it looks like
          the tour it is offering. Fixed, so where it sits in the markup does not matter;
          it is here because this is where the shell decides what a teacher is shown. */}
      {!embedded && <TourOffer />}
      {/* print-flow: see the print block in index.css. Every box between the page and a
          report card has to give up its screen-shaped height, or the card prints one page
          and stops. */}
      <div className="print-flow flex min-h-0 min-w-0 flex-1 flex-col">
        {keeping.keys.map((tab) => {
          const { component: Kept, label = '' } = specFor(tab)
          return (
            <KeptView key={tab} name={tab} label={label} shown={tab === shownTab} of={section?.id}>
              <Kept />
            </KeptView>
          )
        })}
        {/* Settings and adding a class are not tabs and are not kept: each is somewhere a
            teacher goes to do one thing, and finding it half done a week later would be
            a surprise rather than a place. */}
        {shownTab === undefined && (
          <Suspense
            fallback={<div className="text-muted-foreground p-6 text-sm">{shell.opening}</div>}
          >
            <active.component />
          </Suspense>
        )}
      </div>
    </div>
  )
}
