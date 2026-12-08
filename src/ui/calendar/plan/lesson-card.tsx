import type { PlannedBlock } from '@/store'

import { LessonSummary } from './lesson-fields'

import { formatTimeShort } from '../../lib/format'

// One meeting on the week, as a card in a column.
//
// A card sized to its writing rather than to its length in minutes, which is the whole
// difference between this and the Schedule's week. Drawn to scale, a twenty-minute
// homeroom gets a sliver and an hour of Math gets more room than it needs, which puts the
// space where the time is rather than where the writing is.
//
// The week's alone, now. The day drew these too and took a `full` prop to stop the clamping
// -- which made the day a card read at a larger size, when what a teacher does on a day is
// write. What the two still share is the reading: see LessonSummary, which is the inside of
// this card and the inside of a day's closed row.

type Props = {
  planned: PlannedBlock
  chosen?: boolean
  onOpen: () => void
  // What the block is called, resolved by the caller: every card on a week needs it and
  // resolving it here would look a subject up once per card.
  title: string
  // The work this meeting set. Passed in rather than asked for per card, for the reason
  // the title is.
  //
  // What a card deliberately does not carry is what is *due* that day. It was here and it
  // was noise: a planbook is what the class is doing, the due date is on the work itself
  // and on the Grades tab, and a week with a red line under half its cards read as a week
  // full of warnings.
  set?: readonly string[]
  // The codes of the standards this meeting covers, resolved by the caller for the reason
  // the title is: a card that looked them up itself would do it once per card per render.
  codes?: readonly string[]
  // Moving a plan, which is a drag rather than a button.
  //
  // A card with writing on it can be picked up; every card can be dropped on, written or
  // not, because the meeting is the destination whatever is on it. Dropping on a written
  // one replaces it -- see movePlanTo, which explains why it cannot merge.
  onDragStart?: () => void
  onDropHere?: () => void
  // Fired while a drag is held over this card, so the view can mark it as the one that
  // will take the drop.
  onOverHere?: () => void
  // Whether a drag is over this card, so it says it will take the drop before it does.
  over?: boolean
}

export function LessonCard({
  planned,
  chosen,
  onOpen,
  title,
  set = [],
  codes = [],
  onDragStart,
  onDropHere,
  onOverHere,
  over,
}: Props) {
  const { block, lesson } = planned
  const written = lesson !== undefined

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={title}
      data-chosen={chosen === true ? '' : undefined}
      // Only a card with something written on it is worth picking up, and a drag from an
      // empty one would look like it was doing something and do nothing.
      draggable={written && onDragStart !== undefined}
      onDragStart={(e) => {
        // Something has to be set or Firefox refuses the drag. What it is does not matter:
        // the two meetings are held by the view, which knows which card started it.
        e.dataTransfer.setData('text/plain', title)
        e.dataTransfer.effectAllowed = 'move'
        onDragStart?.()
      }}
      onDragOver={(e) => {
        if (onDropHere === undefined) return
        // Both, because the browser's default is to refuse a drop and it asks twice.
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        onOverHere?.()
      }}
      onDrop={(e) => {
        if (onDropHere === undefined) return
        e.preventDefault()
        onDropHere()
      }}
      className={[
        'flex w-full flex-none flex-col gap-0.5 rounded-md border border-l-[3px] px-2 py-1.5 text-left',
        'focus-visible:ring-ring hover:brightness-97 focus-visible:ring-2 focus-visible:outline-none',
        chosen === true ? 'ring-ring ring-2' : '',
        // Says it will take the drop before it takes it, which is the only thing telling a
        // teacher where a dragged lesson is about to land.
        over === true ? 'ring-primary ring-2' : '',
        // Unplanned reads as unplanned rather than as missing: the block is on the
        // timetable whether or not anybody has written in it.
        written ? '' : 'border-dashed',
      ].join(' ')}
      // The block's own colour, mixed exactly as the Schedule mixes it, so one subject is
      // one colour across both readings of the calendar. A white card beside a tinted block
      // read as two different things rather than as the same block twice.
      style={{
        borderLeftColor: block.color ?? 'var(--color-border)',
        // Always solid, whatever the rest of the outline is doing. An unplanned card is
        // drawn dashed, and once the coloured edge became a border class rather than an
        // inline one the dashes ran through the subject's colour too -- so the thing that
        // says "this is Math" started saying "this is a draft".
        borderLeftStyle: 'solid',
        ...(block.color === undefined
          ? {}
          : {
              backgroundImage: `linear-gradient(color-mix(in oklab, ${block.color} 12%, transparent), color-mix(in oklab, ${block.color} 12%, transparent))`,
            }),
      }}
    >
      <span className="flex items-center gap-1.5">
        {block.symbol === undefined ? null : (
          <span aria-hidden className="text-xs">
            {block.symbol}
          </span>
        )}
        <span
          className={`truncate text-xs font-semibold ${written ? '' : 'text-muted-foreground'}`}
        >
          {title}
        </span>
        <span className="flex-1" />
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {formatTimeShort(block.start)}&ndash;{formatTimeShort(block.end)}
        </span>
      </span>

      <LessonSummary lesson={lesson} set={set} codes={codes} clamp />
    </button>
  )
}
