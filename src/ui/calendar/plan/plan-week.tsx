import { useState } from 'react'

import { calendar, dates as dateWords } from '@/copy'
import { type CalendarDate, isWeekend, todayLocal, weekdayOf } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import type { PlannedDay } from '@/store'

import { useGradebook } from '../../app-context'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { formatDate } from '../../lib/format'
import { SIDE_PANEL_W, type Side, TODAY_CHIP } from '../calendar-geometry'
import { DayMarks } from '../day-marks'
import { LessonCard } from './lesson-card'
import { type Chosen, type Dragging, cardsFor, sameMeeting } from './plan-shared'

// The planbook: five days side by side, each a column of cards.
//
// A table rather than a second timetable, which is the whole difference between this and
// the Schedule's week. Drawn to scale a twenty-minute homeroom gets a sliver and an hour of
// Math gets more room than it needs, which puts the space where the time is rather than
// where the writing is.
//
// The week is the span that answers what the class is doing this week, and it answers it by
// being scannable sideways: five columns of the same shape, so a teacher reads down Monday
// and across Tuesday without the layout changing under them. The day is a different
// question -- it is the page the writing is done on -- and the month is a third, so each
// has a file of its own.

// How wide a column is before the week starts to scroll.
//
// A fixed floor rather than five equal shares of whatever is left. With the panel open the
// pane loses four hundred and eighty pixels, and five shares of the rest is a column too
// narrow to read a sentence in -- so the week scrolls under the panel instead, which is
// what the Schedule does and for the same reason.
//
// Wide enough that a third of it holds the longest weekday, because the heading is three
// equal columns and the middle one carries the name. The Schedule solves the same squeeze by
// stepping its type down as the week narrows; the planbook is a table and can scroll
// instead, so it keeps one size and takes the width it needs.
const COLUMN_W = 272

// The Schedule's heading height, borrowed rather than guessed: its roomy scale is a 46px
// head over a 21px line kept for the note whether or not the day has one, so the grid does
// not move as a teacher steps between weeks.
const HEADING_H = 67

// The heading, which is the way into the day rather than a label for it.
//
// The same control the Schedule's week puts over each column, opening the same three rows:
// which classes, what the day is, and the note. A teacher who marks a snow day from the
// Schedule and one who marks it from the plan are pressing the same thing, and the note
// they write is the one row both modes read -- see Lesson, which deliberately has no note
// of its own.
//
// Tall enough to keep a line for that note whether or not this day has one, so stepping
// between weeks does not move the grid under the pointer.
function DayHeading({ section, day }: { section: Section; day: PlannedDay }) {
  const [marking, setMarking] = useState(false)
  const isToday = day.date === todayLocal()
  const cycleName = day.source.kind === 'usual' ? day.source.cycleName : ''

  return (
    <Popover open={marking} onOpenChange={setMarking}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="bg-muted border-border hover:bg-accent sticky top-0 z-20 flex w-full flex-none flex-col justify-start gap-0.5 overflow-hidden border-b px-1.5 py-1.5"
          // The Schedule's own heading height, so the two readings of the week line up
          // where a teacher switches between them.
          style={{ height: HEADING_H }}
          aria-label={calendar.markDay(formatDate(day.date))}
        >
          {/* Three parts, each against its own edge, which is what makes the row scannable
              sideways: down five columns the dates line up under one another and so do the
              cycle days. Centred together, every column put its date somewhere different
              because the weekday names are different lengths. */}
          {/* Two equal sides with the name between them, which centres it in the column
              exactly as the Schedule's equal thirds do -- and, unlike thirds, gives the name
              whatever width it needs, so "Wednesday" is not cut short at the one size this
              heading draws. Sized to what was left after the date and the cycle day, the
              middle was centred in the gap between them instead: the day's note sits under
              the middle of the column, so the two stopped lining up. */}
          <span className="grid w-full grid-cols-[1fr_auto_1fr] items-baseline gap-1 leading-snug">
            <span
              className={
                'justify-self-start truncate text-xs tabular-nums ' +
                (isToday ? TODAY_CHIP : 'text-muted-foreground')
              }
            >
              {formatDate(day.date)}
            </span>
            {/* The whole name, at the size the Schedule's heading uses. "Mon" was this
                column's own abbreviation and nothing else in the app says it. */}
            <span className="truncate text-center text-base font-semibold">
              {dateWords.weekday(weekdayOf(day.date))}
            </span>
            <span className="text-primary truncate text-right text-xs font-semibold">
              {cycleName}
            </span>
          </span>
          {day.note === undefined ? null : (
            <span className="text-muted-foreground w-full truncate text-center text-xs leading-snug">
              {day.note}
            </span>
          )}
        </button>
      </PopoverTrigger>
      {/* Down the column rather than beside it, so the popover over Monday does not cover
          Tuesday, which is the day a teacher is about to mark next. */}
      <PopoverContent align="start" className="w-72">
        <DayMarks
          sectionId={section.id}
          dates={[day.date]}
          shape={day.source.kind === 'closed' ? 'closed' : 'asUsual'}
          note={day.note ?? ''}
          onClose={() => {
            setMarking(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function DayColumn({
  section,
  day,
  chosen,
  onOpen,
  drag,
}: {
  section: Section
  day: PlannedDay
  chosen: Chosen
  onOpen: (blockId: TimeBlockId, date: CalendarDate) => void
  drag: Dragging
}) {
  const gb = useGradebook()
  const cards = cardsFor(gb, day)

  return (
    <div className="flex min-w-0 flex-1 flex-col border-l first:border-l-0">
      <DayHeading section={section} day={day} />
      <div className="flex min-h-0 flex-1 flex-col gap-1 p-1.5">
        {day.source.kind === 'closed' ? (
          <p className="text-muted-foreground px-1 py-2 text-xs">{calendar.nothing.closed}</p>
        ) : cards.length === 0 ? (
          // Three different facts, told apart here the way the Schedule tells them apart:
          // the school is shut, it is not a school day, or the class has nothing arranged.
          // One sentence for all three would say the timetable was missing on a Saturday.
          <p className="text-muted-foreground px-1 py-2 text-xs">
            {isWeekend(day.date) ? calendar.nothing.weekend : calendar.nothing.nothingSetUp}
          </p>
        ) : (
          cards.map((card) => (
            <LessonCard
              key={card.planned.block.blockId}
              planned={card.planned}
              title={card.title}
              codes={card.codes}
              set={card.set}
              chosen={chosen?.blockId === card.planned.block.blockId && chosen.date === day.date}
              onOpen={() => {
                onOpen(card.planned.block.blockId, day.date)
              }}
              over={sameMeeting(drag.over, {
                blockId: card.planned.block.blockId,
                date: day.date,
              })}
              onDragStart={() => {
                drag.onStart(card.planned.block.blockId, day.date)
              }}
              onOverHere={() => {
                drag.onOver(card.planned.block.blockId, day.date)
              }}
              onDropHere={() => {
                drag.onDrop(card.planned.block.blockId, day.date)
              }}
            />
          ))
        )}
      </div>
    </div>
  )
}

export function PlanWeek({
  section,
  days,
  chosen,
  onOpen,
  pane,
  covered,
  drag,
}: {
  section: Section
  days: readonly PlannedDay[]
  chosen: Chosen
  onOpen: (blockId: TimeBlockId, date: CalendarDate) => void
  // The scrolling pane, held by the tab rather than here, because the tab is what scrolls
  // it to the uncovered edge when the panel opens.
  pane: React.RefObject<HTMLDivElement | null>
  // Which edge the panel is against while it is open, so the pane can stop at it.
  covered: Side | undefined
  drag: Dragging
}) {
  return (
    <div
      ref={pane}
      className="bg-card border-border mx-2 mb-2 min-h-0 flex-1 overflow-auto rounded-md border"
      // Stopped at the panel's edge rather than running underneath it, which is what the
      // Schedule's week does: a pane the full width put its sideways scrollbar under the
      // panel, so a teacher could see that the week scrolled and not see how far.
      style={
        covered === 'right'
          ? { marginRight: SIDE_PANEL_W }
          : covered === 'left'
            ? { marginLeft: SIDE_PANEL_W }
            : undefined
      }
      data-plan-scroller=""
    >
      {/* The canvas takes back exactly the width the panel took, so the columns are the
          size they were before it opened and the week scrolls under it instead of
          squeezing. That is what the Schedule's week does, and a plan whose columns
          narrowed every time a lesson was opened made the writing reflow under the
          pointer. */}
      <div
        className="flex min-h-full"
        style={{
          minWidth:
            covered === undefined
              ? COLUMN_W * days.length
              : `calc(100% + ${String(SIDE_PANEL_W)}px)`,
        }}
      >
        {days.map((day) => (
          <DayColumn
            key={day.date}
            section={section}
            day={day}
            chosen={chosen}
            onOpen={onOpen}
            drag={drag}
          />
        ))}
      </div>
    </div>
  )
}
