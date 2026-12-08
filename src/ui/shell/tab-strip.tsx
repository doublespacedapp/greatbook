import { UnfinishedMark } from '../components/unfinished-mark'
import type { View } from '@/store'
import { leftUnfinished } from '@/store/busy-store'

import { anchor, tabAnchors } from '../tour/anchors'
import type { ViewSpec } from './tabs'

// The row of tabs in the top bar. Every tab is drawn at every width.
//
// When the row is too narrow for all of them, the tabs wrap onto a second line and the bar
// grows by that line. The strip does not scroll and has no menu of the tabs that did not
// fit.
export function TabStrip({
  tabs,
  view,
  onPick,
  unfinished,
  grow = false,
}: {
  tabs: readonly ViewSpec[]
  view: View
  onPick: (key: View) => void
  // The tabs left with something open on them, by key. See BusyState.
  unfinished?: Readonly<Record<string, number>> | undefined
  // Take the row's leftover width, holding whatever follows against the right edge. For
  // the top bar, where the alternative is a spacer element whose own gaps sit between the
  // tabs and the buttons whether or not there is any room to spare.
  grow?: boolean
}) {
  return (
    <nav
      // self-stretch so that on one line the tabs are as tall as the bar and the open tab's
      // underline sits on the bar's bottom edge. On two lines each line takes the tabs' own
      // minimum height.
      className={'flex min-w-0 flex-wrap items-stretch self-stretch' + (grow ? ' flex-1' : '')}
      {...anchor('tab-strip')}
    >
      {tabs.map((t) => {
        // Every tab in the bar has one; the table is exhaustive over View, and the two
        // entries that are null are the two views that are not tabs and so never reach
        // here.
        const own = tabAnchors[t.key]
        const open = view === t.key
        return (
          <button
            key={t.key}
            type="button"
            data-open={open}
            aria-current={open ? 'page' : undefined}
            {...(own === null ? {} : anchor(own))}
            onClick={() => {
              onPick(t.key)
            }}
            // shrink-0 and nowrap so a tab moves to the next line whole.
            className={
              'mx-1.5 min-h-9 shrink-0 border-b-2 px-0.5 text-sm whitespace-nowrap ' +
              (open
                ? 'border-primary text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground border-transparent')
            }
          >
            {t.label}
            {/* Something was left open on this tab, or on a part of it. Not on the tab
                being looked at: what is open on it is in plain sight, and a part of it
                that is not is marked on the switch that leads to it. */}
            {!open && unfinished !== undefined && leftUnfinished(unfinished, t.key) && (
              <UnfinishedMark on={t.label ?? ''} />
            )}
          </button>
        )
      })}
    </nav>
  )
}
