import { setup } from '@/copy'
import type { HideableTab, TabBar, TabKey } from '@/domain/schema'

import { DragHandle } from '../components/reorder'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { useReorder } from '../hooks/use-reorder'
import { labelFor } from '../shell/tabs'

// Which tabs a class has, and the order its bar draws them in.
//
// One list rather than the block of five switches this replaced. Those could say only
// whether five of the nine tabs were there, and nothing at all about the order, which was
// the order an array in the view registry happened to be written in.
//
// Given the bar and told what changed, rather than reaching for the class itself, because
// the first-run wizard shows this too and has no class yet: a teacher arranging a bar
// there is arranging a draft. Two callbacks rather than one handing back a whole new bar,
// so each caller can answer the change it was actually given -- switching the contacts tab
// on hands the class its starter list of methods, which a caller comparing two bars
// afterwards would have to work out all over again.
export function TabList({
  bar,
  onReorder,
  onToggle,
}: {
  bar: TabBar
  onReorder: (order: TabKey[]) => void
  onToggle: (tab: HideableTab, shown: boolean) => void
}) {
  const reorder = useReorder(
    bar.map((choice) => choice.tab),
    (order) => {
      onReorder(order as TabKey[])
    },
  )

  // Where the tab would land, drawn as a line between two rows.
  //
  // The tint the other lists use says which row the pointer is over, which is not the
  // same question: dropping on a row puts the tab *at* that row, so the same hovered row
  // means above it coming down the list and below it going up. On a list with no
  // dividers the tint is also nearly invisible -- a two percent wash on a white card.
  // The line answers where, and can be seen.
  //
  // The hook works out the side, since a column header needed the same answer; this only
  // says it in the words a vertical list uses.
  const lineOn = (i: number): 'above' | 'below' | null => {
    const side = reorder.row(i)['data-over']
    if (side === undefined) return null
    return side === 'before' ? 'above' : 'below'
  }

  return (
    <div className="mt-8 border-t pt-4">
      <h3 className="mb-3 text-sm font-semibold">{setup.tabs.title}</h3>
      <div className="flex flex-col">
        {bar.map((choice, i) => {
          const label = labelFor(choice.tab)
          const line = lineOn(i)
          return (
            // Keyed by the tab rather than by its place in the list, which is what keeps
            // focus on the grip of the row that just moved: a teacher arrowing a tab down
            // three places goes on arrowing the same tab.
            <div
              key={choice.tab}
              className="data-[over]:bg-accent relative flex items-center gap-2 rounded-lg px-1 py-1.5"
              {...reorder.row(i)}
            >
              {/* Hidden from a reader: a teacher using a keyboard moves a row with the
                  arrows and is told where it went by the grip keeping focus, so a line
                  announcing itself would be noise about a gesture they are not making. */}
              {line !== null && (
                <div
                  aria-hidden
                  data-drop-line={line}
                  className={
                    'bg-primary pointer-events-none absolute inset-x-0 h-0.5 rounded-full ' +
                    (line === 'above' ? '-top-px' : '-bottom-px')
                  }
                />
              )}
              <DragHandle {...reorder.handle(i, label)} />
              <Label htmlFor={`tab-${choice.tab}`} className="flex-1">
                {label}
              </Label>
              {choice.tab === 'setup' ? (
                // No switch at all, rather than a switched-off one. A control that is off
                // reports no hover, so a greyed switch could only explain itself in a
                // title, which a teacher reading with a keyboard never reaches and which
                // the lint forbids anyway. The row says it instead.
                <span className="text-muted-foreground text-sm">{setup.tabs.alwaysOn}</span>
              ) : (
                <Switch
                  id={`tab-${choice.tab}`}
                  checked={choice.shown}
                  onCheckedChange={(on) => {
                    onToggle(choice.tab, on)
                  }}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
