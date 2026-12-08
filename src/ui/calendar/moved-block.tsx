import { calendar, dates } from '@/copy'
import { type CalendarDate, type TimeOfDay, weekdayOf } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import { actions } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu'
import { formatDate } from '../lib/format'
import { planEdit } from './bulk-move'

// Where the blocks just dragged to, and which of their turns are meant to have followed.
//
// The hours are settled by the time this opens -- the teacher let go -- so the only thing
// left is the question every change to a repeating block asks: this Tuesday, this one and
// the rest, or the whole year. The same rows, in the same order, as saving, because a
// teacher who has learned them once should not meet a second wording.
//
// A list rather than one block, because a drag on one of several picked blocks carries all
// of them and one answer covers the set. Each move keeps its own date, which is what makes
// the answer mean anything; what they share is the reading.
//
// Parked at the point the blocks were dropped rather than anchored to any of them, which
// have already sprung back to where they were: the menu is about the place the pointer let
// go, and that is where it is drawn. The trigger is a zero-size fixed span, which is how the
// grades grid puts a menu at a point -- see cell-menu.
export type MovedOne = {
  readonly blockId: TimeBlockId
  readonly date: CalendarDate
  readonly times: { readonly start: TimeOfDay; readonly end: TimeOfDay }
}

export type Moved = {
  readonly moves: readonly MovedOne[]
  readonly x: number
  readonly y: number
}

export function MovedBlock({ moved, onClose }: { moved: Moved | null; onClose: () => void }) {
  const commit = useCommit()
  const gb = useGradebook()

  const apply = (how: actions.WhichOnes) => {
    if (moved === null) return
    // Where each row is going, looked up by the step rather than carried on it: the plan is
    // about which calls to make and the times are about which block, and a map keeps the two
    // from having to agree about order.
    const times = new Map(moved.moves.map((one) => [one.blockId, one.times]))
    const steps = planEdit(
      moved.moves.map((one) => ({ blockId: one.blockId, date: one.date })),
      how,
    )
    commit((d, at) => {
      for (const step of steps) {
        const to = times.get(step.blockId)
        if (to === undefined) continue
        actions.editOccurrence(d, step.blockId, step.date, how, to, at)
      }
    })
    onClose()
  }

  // The date the question names. One move names its own; several name none, because naming
  // one of them would be naming the wrong one.
  const only = moved !== null && moved.moves.length === 1 ? moved.moves[0] : undefined

  // The weekday "every Tuesday" would name, when there is one to name: every block moved
  // has a weekday to split off, and all of them were dropped on the same day of the week.
  const weekdays = new Set((moved?.moves ?? []).map((one) => weekdayOf(one.date)))
  const [weekday] = weekdays
  const splits =
    moved !== null &&
    weekdays.size === 1 &&
    moved.moves.every((one) => {
      const block = gb.timeBlocks[one.blockId]
      return block !== undefined && actions.canSplitWeekday(block)
    })

  return (
    <DropdownMenu
      open={moved !== null}
      modal={false}
      onOpenChange={(open) => {
        // Dismissed rather than answered, which is the teacher saying no: the blocks are
        // left where they were, because nothing has been written yet.
        if (!open) onClose()
      }}
    >
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none fixed block size-0"
          style={{ left: moved?.x ?? 0, top: moved?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {moved !== null && (
          <>
            <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
              {only === undefined
                ? calendar.panel.changeWhichMany(moved.moves.length)
                : calendar.panel.changeWhich(formatDate(only.date))}
            </DropdownMenuLabel>
            {(
              [
                ['justThisOne', calendar.panel.justThisOne],
                ...(splits && weekday !== undefined
                  ? ([
                      [
                        'thisWeekdayOnward',
                        calendar.panel.thisWeekdayOnward(dates.weekday(weekday)),
                      ],
                      ['thisWeekday', calendar.panel.thisWeekday(dates.weekday(weekday))],
                    ] as const)
                  : []),
                ['thisAndTheRest', calendar.panel.thisAndTheRest],
                ['everyOne', calendar.panel.everyOne],
              ] as const
            ).map(([how, said]) => (
              <DropdownMenuItem
                key={how}
                onSelect={() => {
                  apply(how)
                }}
              >
                {said}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
