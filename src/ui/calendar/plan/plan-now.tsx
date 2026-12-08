import { calendar } from '@/copy'
import { type TimeOfDay, minutesOf } from '@/domain/dates'
import type { PlannedBlock } from '@/store'

import { formatTimeOfDay } from '../../lib/format'
import { useNow } from '../use-now'

// What a teacher wants at half past ten with the plan open: the block they are in and the
// one after it, each said with what it is for.
//
// The Schedule's day has a strip of its own and this is not it. That one answers three
// questions off a resolved day -- the class now, the class next, and who is out of the room
// -- because the Schedule's question is where everybody is. This one is read while teaching
// from the page, so it names the objective: "Now: Math" tells a teacher nothing they cannot
// see, and "Now: Math -- compare fractions with unlike denominators" is the line they came
// to the day for. Two shapes of two different facts, sharing the clock and the words.

// The block a time falls in, and the first one after it.
//
// Pure, and exported so it can be tested at a time of day rather than at whatever o'clock
// the suite happens to run: faking the clock and driving a pointer in one test is two
// kinds of pretending at once.
export function nowAndNext(
  blocks: readonly PlannedBlock[],
  now: TimeOfDay,
): { readonly current: PlannedBlock | undefined; readonly next: PlannedBlock | undefined } {
  const at = minutesOf(now)
  // Already in the order the day runs in -- see plannable, which sorts by start -- so the
  // first match either way is the right one.
  return {
    current: blocks.find((b) => minutesOf(b.block.start) <= at && minutesOf(b.block.end) > at),
    next: blocks.find((b) => minutesOf(b.block.start) > at),
  }
}

// One half of the strip: a word, what the block is called, and what it is for.
function Says({ lead, planned, when }: { lead: string; planned: PlannedBlock; when: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="text-muted-foreground flex-none">{lead}</span>
      <strong className="flex-none">{planned.block.title}</strong>
      <span className="text-muted-foreground flex-none">{when}</span>
      {planned.lesson?.objective === undefined ? null : (
        <span className="min-w-0 truncate">{planned.lesson.objective}</span>
      )}
    </span>
  )
}

export function PlanNowStrip({ blocks }: { blocks: readonly PlannedBlock[] }) {
  // Ticking, like the Schedule's. Read once at render it went on naming a block that had
  // finished an hour before. See useNow.
  const { current, next } = nowAndNext(blocks, useNow())
  if (current === undefined && next === undefined) return null

  return (
    <div className="border-border bg-accent/40 flex flex-none flex-wrap items-baseline gap-x-6 gap-y-1 border-b px-3 py-1.5 text-sm">
      {current === undefined ? null : (
        <Says
          lead={calendar.now}
          planned={current}
          when={calendar.until(formatTimeOfDay(current.block.end))}
        />
      )}
      {next === undefined ? null : (
        <Says
          lead={calendar.next}
          planned={next}
          when={calendar.at(formatTimeOfDay(next.block.start))}
        />
      )}
    </div>
  )
}
