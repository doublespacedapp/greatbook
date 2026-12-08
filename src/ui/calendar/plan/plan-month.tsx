import { calendar, dates as dateWords } from '@/copy'
import { type CalendarDate, todayLocal } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import { type DayCoverage, plannedOn } from '@/store'

import { HoverHint } from '../../components/hover-hint'
import { formatFullDate } from '../../lib/format'
import { TODAY_CHIP } from '../calendar-geometry'
import type { Run } from '../month-dates'
import { useDateRun } from '../use-date-run'

// The month, which answers the one question the week cannot: how far ahead the planning
// actually goes.
//
// A date says how much of itself is planned and nothing else. It listed the objective of
// every block that had one, which read well on a date with two and overflowed a date with
// seven -- and answered the question in the least scannable way available, because finding
// the edge of the planning meant reading twenty-five cells of prose to see which had gone
// blank. A count and a row of dots is the same fact in a shape the eye compares.
//
// What it deliberately does not carry is anything about what makes a date different: the
// term bands, the one-off block names and the behavior marks the Schedule's month draws.
// Those answer a different question, a cell an inch tall cannot answer both, and they are
// all a tab-switch away.
//
// Each dot is the meeting it stands for: its hover names the block and what the lesson is
// for, and pressing it opens that meeting on the day. So the month is a way in as well as a
// reading, and the count is never the end of the answer -- a teacher who sees "2 of 5" can
// find out which two without leaving the screen.
//
// It cannot move a plan, and that is settled rather than missing. A press in a cell already
// means "start a run of dates" and one press cannot mean two things, so a dot has no drag
// left to give; and movePlanTo needs a target meeting, which a date does not name. Plans
// move on the day and the week, where there are whole cards to drag.

// The room a cell gives its dots, in pixels, at the narrowest the month is drawn.
//
// A cell is about a hundred and thirty wide and a hundred tall on a 1366px screen; this is
// what is left after the date, the note, the figures and a margin all round. Measured
// rather than guessed, and deliberately mean: the dots are supposed to sit inside the cell
// with air around them, not fill it to the edges.
const DOT_AREA = { width: 104, height: 50 }

// How big one dot may get, however few there are. Past this a two-block day draws two
// discs, which reads as a diagram of something rather than as a count.
const BIGGEST_DOT = 18

// The space between dots, and the same for every count.
//
// It used to close up once the dots got small, on the grounds that four pixels between
// six-pixel dots is more gap than dot. That made the arrangement go backwards: at nine
// meetings the block is three rows with the wide gap, at ten it is three rows with the
// narrow one, so the busier date drew the bigger dots. A date must never look quieter than
// the one beside it that has less on it -- see the test, which holds the whole range to it.
const DOT_GAP = 3

// How the dots are laid out for a given number of them.
//
// Every meeting gets one, however many there are. They used to stop being drawn past eight,
// which meant the busiest days -- the ones a teacher is most likely to be looking for --
// were the only ones showing nothing but a figure.
//
// Every arrangement is tried and the one that draws the biggest dot wins.
//
// The obvious rule -- a square block, columns being the square root -- wastes most of the
// cell. The room a date has is about twice as wide as it is tall, so a square block is
// limited by a height it has not used the width to avoid: eight meetings came out three by
// three at fourteen pixels, where four by two fits the same eight at eighteen and leaves
// less white space around them, not more.
//
// So the columns are searched rather than derived. There are never more than a few dozen
// meetings on a date, so trying every column count is a loop nobody will notice, and it is
// exactly right instead of nearly right.
//
// Ties go first to the arrangement with the fewest empty places in it, and then to the one
// shaped most like the space it sits in. Both matter and in that order: four dots drawn
// three-across leave two holes in the bottom row, which reads as two meetings that failed
// to draw rather than as a tidy block of four.
export function dotsFor(count: number): {
  columns: number
  rows: number
  size: number
  gap: number
} {
  const areaShape = DOT_AREA.width / DOT_AREA.height
  const many = Math.max(1, count)
  // How well one arrangement reads, as the three things that decide it in the order they
  // decide it. Bigger dots first, then fewer holes, then a block shaped like its cell.
  const rank = (columns: number, rows: number, size: number) => {
    const shape = (columns * size + (columns - 1) * DOT_GAP) / (rows * size + (rows - 1) * DOT_GAP)
    return [size, -(columns * rows - many), -Math.abs(shape - areaShape)] as const
  }
  let best = { columns: many, rows: 1, size: 0, gap: DOT_GAP }
  let bestRank = rank(many, 1, 0)

  for (let columns = 1; columns <= many; columns += 1) {
    const rows = Math.ceil(many / columns)
    const size = Math.max(
      // A floor, so a date with a great many blocks draws something rather than nothing.
      // Below about three pixels a dot is a smudge either way.
      3,
      Math.min(
        BIGGEST_DOT,
        Math.floor((DOT_AREA.width - (columns - 1) * DOT_GAP) / columns),
        Math.floor((DOT_AREA.height - (rows - 1) * DOT_GAP) / rows),
      ),
    )
    const here = rank(columns, rows, size)
    const better = here.findIndex((v, i) => v !== bestRank[i])
    if (better !== -1 && (here[better] ?? 0) > (bestRank[better] ?? 0)) {
      best = { columns, rows, size, gap: DOT_GAP }
      bestRank = here
    }
  }

  return best
}

function Cell({
  day,
  date,
  inMonth,
  chosen,
  onOpen,
  run,
}: {
  // Undefined for a date outside the range the month asked for, which cannot happen for a
  // date it draws -- but the type says so rather than the code assuming it.
  day: DayCoverage | undefined
  date: CalendarDate
  inMonth: boolean
  chosen: boolean
  // Into the day. A dot names the meeting it stands for; the cell itself names none.
  onOpen: (blockId?: TimeBlockId) => void
  run: ReturnType<ReturnType<typeof useDateRun>['cell']>
}) {
  const closed = day?.source.kind === 'closed'
  const isToday = date === todayLocal()
  // A date the class does not meet on at all draws its number and nothing else. A class
  // that meets on Mondays, Wednesdays and Fridays would otherwise carry a line of words on
  // two fifths of the month, where the month exists to show where the planning stops.
  const meets = day !== undefined && day.meetings.length > 0 && !closed
  const dots = dotsFor(day?.meetings.length ?? 0)

  return (
    <div
      role="button"
      tabIndex={0}
      // Double-click and Enter, as the Schedule's month opens a day. A single press has to
      // stay free for the run drag, which starts on the same surface.
      onDoubleClick={() => {
        onOpen()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen()
      }}
      {...run}
      data-date={date}
      data-outside={inMonth ? undefined : ''}
      className={
        'border-border relative flex min-w-0 flex-1 flex-col gap-1 overflow-hidden border-r border-b p-1 text-left last:border-r-0 ' +
        (chosen ? 'ring-primary bg-accent/50 ring-2 ring-inset ' : '') +
        (!inMonth ? 'bg-muted/30' : closed ? 'bg-muted' : 'bg-card')
      }
      aria-label={
        meets
          ? calendar.plan.monthCell(formatFullDate(date), plannedOn(day), day.meetings.length)
          : formatFullDate(date)
      }
    >
      {/* The date against the left edge with the note beside it, taking whatever width is
          left. In equal columns the number held a third of the cell it did not need and
          the note was cut off inside the third that remained, so "Early dismissal" read
          "Early di...". */}
      <div className="flex items-baseline gap-1.5">
        <span
          className={
            'flex-none text-xs font-semibold tabular-nums ' +
            (isToday ? TODAY_CHIP : inMonth ? '' : 'text-muted-foreground')
          }
        >
          {Number(date.slice(8, 10))}
        </span>
        {day?.note === undefined ? null : (
          <HoverHint hint={day.note}>
            <span className="bg-accent/50 min-w-0 truncate rounded px-1 text-[0.65rem]">
              {day.note}
            </span>
          </HoverHint>
        )}
      </div>

      {/* A date outside the month draws its number alone. It is drawn at all because the
          first and last rows have to be full weeks; it belongs to the month either side,
          and a cell that counted its classes invited a teacher to read September's edge
          off August. */}
      {!inMonth ? null : closed ? (
        <span className="text-muted-foreground text-[0.7rem]">{calendar.nothing.closed}</span>
      ) : !meets ? null : (
        // The dots in the middle of whatever the date and the note leave, with the figures
        // under them. Centred rather than stacked against the top edge, so a row of cells
        // reads as a row of marks at a glance instead of five ragged paragraphs.
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 py-0.5">
          {/* One dot per meeting, each a way into it. See dotsFor for the shape. */}
          <span
            className="grid justify-center"
            style={{
              gridTemplateColumns: `repeat(${String(dots.columns)}, auto)`,
              gap: dots.gap,
            }}
          >
            {day.meetings.map((meeting) => (
              <HoverHint
                key={meeting.blockId}
                hint={calendar.plan.monthDot(meeting.title, meeting.objective)}
              >
                <button
                  type="button"
                  aria-label={calendar.plan.monthDot(meeting.title, meeting.objective)}
                  // A press here means this meeting, not this date, so it must not also
                  // start a run of dates -- which is what the cell under it does with the
                  // same press.
                  onPointerDown={(e) => {
                    e.stopPropagation()
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpen(meeting.blockId)
                  }}
                  // The block's own colour, so a dot, the card on the week and the box on
                  // the schedule are one subject in one colour. Grey where the block has
                  // no colour of its own, rather than a house colour that would say this
                  // block was something it is not.
                  //
                  // Filled for a meeting that says something and hollow for one that does
                  // not, which is the reading the whole cell is for -- so the colour sits
                  // in the outline either way and only the middle changes.
                  style={{
                    borderColor: meeting.color ?? 'var(--color-muted-foreground)',
                    background: meeting.planned
                      ? (meeting.color ?? 'var(--color-muted-foreground)')
                      : 'transparent',
                    width: dots.size,
                    height: dots.size,
                  }}
                  className="hover:ring-ring flex-none rounded-full border hover:ring-2"
                />
              </HoverHint>
            ))}
          </span>
          <span className="text-muted-foreground text-[0.7rem] tabular-nums">
            {calendar.plan.covered(plannedOn(day), day.meetings.length)}
          </span>
        </div>
      )}
    </div>
  )
}

export function PlanMonth({
  days,
  weeks,
  month,
  picked,
  onPicked,
  onOpenDay,
}: {
  days: readonly DayCoverage[]
  // The dates the grid draws, in rows, including the ones either side of the month. Worked
  // out by the caller, which already does it for the Schedule's month.
  weeks: readonly (readonly CalendarDate[])[]
  // Any date in the month on show, which is what tells the dates either side of it apart.
  month: CalendarDate
  // The settled run of dates a drag picked up. Held by the tab, because the button that
  // acts on it is in the tab's toolbar. See MarkDayButton.
  picked: Run | undefined
  onPicked: (run: Run | undefined) => void
  // A date, and the meeting a dot named where one was pressed.
  onOpenDay: (date: CalendarDate, blockId?: TimeBlockId) => void
}) {
  const run = useDateRun(picked, onPicked)
  const byDate = new Map(days.map((d) => [d.date, d]))
  const thisMonth = month.slice(5, 7)

  return (
    // The frame the Schedule's month has, so the two readings of September sit in the same
    // box on the page.
    <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
      <div className="border-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border">
        <div className="border-border flex flex-none border-b">
          {[1, 2, 3, 4, 5].map((d) => (
            <div
              key={d}
              className="bg-muted border-border min-w-0 flex-1 truncate border-r py-1 text-center text-sm font-semibold last:border-r-0"
            >
              {/* The whole word, as the Schedule's month and the week's columns say it.
                  This view was the one saying "Mon" while the other two said Monday. */}
              {dateWords.weekday(d)}
            </div>
          ))}
        </div>
        {/* Not selectable, because the gesture that builds a run is also the gesture for
            selecting text. The release is here rather than on a cell so that letting go
            anywhere settles the run -- see useDateRun. */}
        <div className="flex min-h-0 flex-1 flex-col select-none" onPointerUp={run.release}>
          {weeks.map((week) => (
            <div key={week[0]} className="flex min-h-0 flex-1">
              {week.map((date) => (
                <Cell
                  key={date}
                  day={byDate.get(date)}
                  date={date}
                  inMonth={date.slice(5, 7) === thisMonth}
                  chosen={run.holds(date)}
                  onOpen={(blockId) => {
                    onOpenDay(date, blockId)
                  }}
                  run={run.cell(date)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
