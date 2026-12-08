import { calendar, dates } from '@/copy'
import { type BehaviorMark, type ScheduledDay, forStudent } from '@/domain/compute'
import { type CalendarDate, type TimeOfDay, minutesOf, todayLocal } from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import { selectScheduleForDay, selectTerms } from '@/store'

import { useGradebook } from '../app-context'
import { HoverHint } from '../components/hover-hint'
import { formatTimeOfDay } from '../lib/format'
import { BehaviorSymbols } from './behavior-symbols'
import { type Run, weeksOf } from './month-dates'
import {
  type DayWindow,
  TODAY_CHIP,
  gridShape,
  outsideWindow,
  windowFor,
} from './calendar-geometry'
import { useDateRun } from './use-date-run'
import { useNow } from './use-now'

// The month, which is the school calendar.
//
// Giving it that job is what makes a third view worth having rather than a week zoomed
// out. What a teacher does here is mark the days that are not ordinary -- a holiday, a
// closure, a run of days off -- and see at a glance which days are different without
// opening each one. The shape of a day is a strip rather than a small week, because at
// this size the only thing worth reading is the silhouette.
type Props = {
  section: Section
  // Any date in the month on show.
  date: CalendarDate
  // The one student the tab is narrowed to, where it is. It has to reach here: a month
  // naming a speech session on the 14th while the week beside it showed an empty rail would
  // be the calendar disagreeing with the week about the same Tuesday.
  narrowTo?: StudentId | null | undefined
  // Which of the teacher's other classes to draw behind the month, as the key the selector
  // caches by. The month used to pass an empty one, so the toolbar's Other classes button
  // was enabled here and changed nothing. See alsoKeyFor.
  alsoKey?: string | undefined
  // The hours the teacher asked for, in minutes, where they asked. Either end, or neither.
  // The axis every bar and the now line are drawn against; obeyed exactly, so a block
  // outside them is not drawn.
  hours?: { from?: number | undefined; to?: number | undefined } | undefined
  onOpenDay: (date: CalendarDate) => void
  // The settled run of dates a drag picked up. Held by the tab, because the button that acts
  // on it is in the tab's toolbar. See MarkDayButton.
  picked: Run | undefined
  onPicked: (run: Run | undefined) => void
  // What happened on this month's days, already narrowed to the kinds the toolbar asked for
  // and to the student it is narrowed by. Empty where the teacher has not asked for any.
  marks?: readonly BehaviorMark[] | undefined
  onOpenBehavior?: ((mark: BehaviorMark) => void) | undefined
}

export function MonthGrid({
  section,
  date,
  narrowTo,
  alsoKey,
  hours: setHours,
  onOpenDay,
  picked,
  onPicked,
  marks,
  onOpenBehavior,
}: Props) {
  const gb = useGradebook()
  // Dragging across the cells to pick up a run of dates. Shared with the plan month, which
  // is marked from the same toolbar button -- see useDateRun.
  const run = useDateRun(picked, onPicked)

  const weeks = weeksOf(date)
  const month = Number(date.slice(5, 7))
  // The clock, ticking. Read during render and never again, the now line below sat where it
  // was at whatever minute some unrelated re-render last happened. See useNow.
  const now = useNow()
  const today = todayLocal()
  const terms = selectTerms(gb, section.id)

  // Every day of the month resolved once, here rather than one cell at a time.
  //
  // A cell used to ask for its own day, which was enough while a cell only drew itself. It
  // is not enough to say what makes a day different, because that is a question about the
  // month: a name is only worth printing on the 14th if the other days do not have it too.
  // The selector caches per gradebook version, so this is the same work in one place.
  const resolved = new Map<CalendarDate, ScheduledDay>()
  for (const on of weeks.flat()) {
    const day = selectScheduleForDay(gb, section.id, on, alsoKey ?? '')
    resolved.set(on, narrowTo === null || narrowTo === undefined ? day : forStudent(day, narrowTo))
  }
  const standsOut = standoutNames(
    weeks.flat().filter((on) => Number(on.slice(5, 7)) === month),
    resolved,
  )

  // The month's records bucketed by day, in one pass, for the reason the days above are
  // resolved in one: thirty-five cells each filtering the whole month's list is thirty-five
  // passes over it. The list arrives already in the order things happened, so each bucket
  // keeps that order.
  const marksByDate = new Map<CalendarDate, BehaviorMark[]>()
  for (const mark of marks ?? []) {
    const bucket = marksByDate.get(mark.date)
    if (bucket === undefined) marksByDate.set(mark.date, [mark])
    else bucket.push(mark)
  }

  // The hours every cell in the month is drawn against, and the axis the now line shares.
  //
  // One window for the month rather than one per cell, which is what makes two cells
  // comparable: on its own scale, a Tuesday whose blocks finish early would draw its
  // afternoon at the same place the 14th draws its lunch.
  // No pane height: a month cell is not drawn to a scale, so there is nothing to pad to and
  // the chosen hours are the whole of the axis. See gridShape.
  const hours = gridShape(windowFor([...resolved.values()]), setHours)
  const nowMinutes = minutesOf(now)
  // Undefined outside school hours, where a line pinned to an edge would say the wrong time.
  const nowAt =
    nowMinutes < hours.from || nowMinutes > hours.to
      ? undefined
      : (nowMinutes - hours.from) / (hours.to - hours.from)

  return (
    // Padding around the calendar and a frame on it. The cells only ever carried a right
    // and a bottom border, so the grid had no outer left or top edge at all and bled off
    // all four sides of the window -- which reads as part of the furniture rather than as
    // the one object on the screen.
    //
    // Nothing above it. The toolbar's own bottom edge is the line the calendar hangs from,
    // and a gap under that edge leaves a bar of the page's gray between two borders.
    <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
      <div className="border-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border">
        {/* Monday to Friday. The weekend columns went with the rest of the weekend: a school
            calendar that spends two sevenths of its width on the days a class never meets is
            a calendar whose school days are each two sevenths narrower for nothing. Nothing
            is lost with them -- a block cannot fall on a Saturday, and the run of dates a
            drag picks up already counted school days only. */}
        <div className="border-border flex flex-none border-b">
          {[1, 2, 3, 4, 5].map((d) => (
            <div
              key={d}
              className="bg-muted border-border min-w-0 flex-1 truncate border-r py-1 text-center text-sm font-semibold last:border-r-0"
            >
              {/* The whole word, as the week's column headings say it and as the day's own
                  heading says it. Three views of one schedule were naming the days three ways
                  -- Monday over a column, Mon over a cell, Monday again in the toolbar --
                  which is a difference a teacher notices and then has to decide whether it
                  means anything. */}
              {dates.weekday(d)}
            </div>
          ))}
        </div>

        {/* Not selectable. A run of days off is entered by dragging across the cells, which
            is also the gesture for selecting text, so marking winter break used to leave
            half the calendar highlighted behind it. */}
        <div className="flex min-h-0 flex-1 flex-col select-none" onPointerUp={run.release}>
          {weeks.map((week) => (
            <div key={week[0]} className="flex min-h-0 flex-1">
              {week.map((on) => (
                <MonthCell
                  key={on}
                  day={resolved.get(on)}
                  standsOut={standsOut.get(on) ?? []}
                  on={on}
                  inMonth={Number(on.slice(5, 7)) === month}
                  isToday={on === today}
                  window={hours}
                  nowAt={on === today ? nowAt : undefined}
                  chosen={run.holds(on)}
                  marks={marksByDate.get(on)}
                  onOpenBehavior={onOpenBehavior}
                  termStart={terms.find((t) => t.startDate === on)?.name}
                  onOpen={() => {
                    onOpenDay(on)
                  }}
                  run={run.cell(on)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function MonthCell({
  day,
  standsOut,
  on,
  inMonth,
  isToday,
  window,
  nowAt,
  chosen,
  marks,
  onOpenBehavior,
  termStart,
  onOpen,
  run,
}: {
  // Resolved by the month rather than by the cell. See the note where it is built.
  day: ScheduledDay | undefined
  // What this day has that the rest of the month does not. See standoutNames.
  standsOut: readonly string[]
  on: CalendarDate
  inMonth: boolean
  isToday: boolean
  // The month's hours, shared by every cell so that two cells can be compared by eye, and
  // by the now line so that its position means the same thing as the bars under it.
  window: DayWindow
  // Where the clock is across this cell, as a share of its width. Only ever set on today,
  // and only while the clock is inside school hours.
  nowAt: number | undefined
  chosen: boolean
  // This day's records, in the order they happened. Bucketed by the month rather than
  // filtered per cell, for the reason the resolved days are: thirty-five cells each walking
  // the whole month's list is thirty-five passes over it.
  marks: readonly BehaviorMark[] | undefined
  onOpenBehavior: ((mark: BehaviorMark) => void) | undefined
  termStart: string | undefined
  onOpen: () => void
  // The two handlers that build a run of dates, spread onto the cell. See useDateRun.
  run: ReturnType<ReturnType<typeof useDateRun>['cell']>
}) {
  if (day === undefined) return null
  const closed = day.source.kind === 'closed'
  const cycleName = day.source.kind === 'usual' ? day.source.cycleName : ''

  return (
    <div
      role="button"
      tabIndex={0}
      onDoubleClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen()
      }}
      {...run}
      // The date this cell is, for a test or a walk that has to aim at one. The label is a
      // date too, but only here: the plan month's label is a sentence about how much of the
      // date is planned, and the run gesture is the same on both.
      data-date={on}
      className={
        'border-border relative flex min-w-0 flex-1 flex-col overflow-hidden border-r border-b p-1 text-left last:border-r-0 ' +
        (chosen ? 'ring-primary bg-accent/50 ring-2 ring-inset ' : '') +
        (!inMonth ? 'bg-muted/30' : closed ? 'bg-muted' : 'bg-card')
      }
      aria-label={on}
    >
      {/* Three parts in three places: the date against the left edge, whatever the teacher
          has called this day in the middle, and what the rotation calls it against the
          right.
          No weekday. The column says which day it is, five times across the top of the grid,
          and repeating it in twenty-five cells spends the middle of every one of them saying
          what the cell is already under -- where the day's own note, which is the thing only
          that date knows, had been pushed onto a line of its own below. */}
      {/* A row rather than three equal columns. In thirds the date and the cycle day each
          held a third of the cell they did not need and the note was cut off inside the
          third that was left, so a day called "Early dismissal" read "Early di...". The two
          short things take what they need and the note takes the rest. */}
      <div className="flex items-baseline gap-1">
        <span
          className={
            'flex-none text-sm tabular-nums ' +
            (isToday ? `${TODAY_CHIP} ` : '') +
            (inMonth
              ? closed
                ? 'text-muted-foreground'
                : 'text-foreground font-semibold'
              : 'text-muted-foreground/60')
          }
        >
          {Number(on.slice(8, 10))}
        </span>
        {/* A note can be longer than a cell is wide, so the whole of it is on the hover --
            through the app's own card rather than a native title, which is the thing
            HoverHint exists to have replaced. */}
        <HoverHint hint={inMonth ? day.note : undefined}>
          <span className="min-w-0 flex-1 truncate text-center text-xs">
            {inMonth ? (day.note ?? '') : ''}
          </span>
        </HoverHint>
        {/* What the rotation calls the day, which is the thing a teacher on an A-G cycle
            comes to a calendar for: the date they already know. Nothing at all for a
            weekly class, whose days are named across the top of the grid. */}
        <span className="text-muted-foreground flex-none text-xs font-semibold">
          {inMonth ? cycleName : ''}
        </span>
      </div>
      {termStart === undefined ? null : (
        <div className="text-primary truncate text-xs">{calendar.month.begins(termStart)}</div>
      )}
      {closed ? (
        <div className="text-muted-foreground text-xs">{calendar.nothing.closed}</div>
      ) : null}
      <StandsOut names={standsOut} inMonth={inMonth} />
      {/* The two strips share one push to the bottom of the cell. Given a margin each they
          were two things with a claim on the same slack and the free space was divided
          between them, which put a gap through the middle of what is meant to read as one
          silhouette with its context under it. */}
      {/* The symbols, then the bars, then the now line through the bars only.
          Two boxes rather than one, because the now line is positioned against its parent
          and overhangs it by a few pixels: with the symbols in the same box the line grew to
          cover them as well, and a red rule through a row of triangles reads as one of them
          having been struck out. The inner box is the bars, which is what the line is a mark
          on. */}
      <div className="mt-auto flex flex-none flex-col gap-0.5">
        {!inMonth || marks === undefined ? null : (
          // Above the bars, on the bars' own axis, so a triangle lines up with the block it
          // happened during. See BehaviorSymbols.
          <BehaviorSymbols
            marks={marks}
            window={window}
            onOpen={(mark) => {
              onOpenBehavior?.(mark)
            }}
          />
        )}
        <div className="relative flex flex-col gap-0.5">
          {!inMonth ? null : (
            <>
              <Strip
                blocks={day.classBlocks}
                window={window}
                height="h-3"
                fill={ownFill}
                hint={(block) => [block.title, blockWhen(block)]}
              />
              {/* The other classes under this class's own, on the same axis. A row of their
                own rather than segments added to the bar above: two classes both meeting at
                nine occupy the same stretch of one axis, and one bar cannot hold both
                without one hiding the other. */}
              <Strip
                blocks={day.elsewhere}
                window={window}
                height="h-2"
                mark="data-elsewhere"
                fill={borrowedFill}
                hint={(block) => [
                  block.title,
                  blockWhen(block),
                  ...(block.className === undefined ? [] : [calendar.others.from(block.className)]),
                ]}
              />
            </>
          )}
          {/* Where the clock is, through today's bars. The month is the one span with no sense
            of the time of day in it -- a cell is a whole day and its bar is a silhouette --
            so a teacher checking the calendar at half past one could not see that half the
            day had gone.
            Vertical, because a month cell's horizontal is its day: the bars run left to
            right through the morning, so a line across the cell would be a line across
            nothing. It shares the bars' axis, which is what makes the position mean
            something -- see the note on Strip for what it meant before.
            Through the bars and a little past them, rather than the full height of the cell.
            Down the whole cell it read as a divider between two days, or as a cell that had
            been marked -- the height of a cell says nothing about a time, and only the bars
            have a horizontal that does. The overhang is what makes it a mark on the bars
            instead of a gap in them.
            The same red the day and the week draw their now line in, and out of the
            pointer's way so it does not take a press meant for the cell. */}
          {nowAt === undefined ? null : (
            <div
              className="bg-destructive pointer-events-none absolute z-10 w-0.5"
              style={{ left: `${String(nowAt * 100)}%`, top: -NOW_OVERHANG, bottom: -NOW_OVERHANG }}
              aria-hidden="true"
            />
          )}
        </div>
      </div>
    </div>
  )
}

// How far past the bars the now line runs, top and bottom.
const NOW_OVERHANG = 3

// The one-off things on this day.
//
// The question a month is opened with is not "what happens on the 14th" -- the week answers
// that, in full, and a cell this size never will. It is "which days are not like the
// others", and the answer a calendar can give in an inch is the things that happen once.
// See standoutNames.
//
// Three at most. A cell is an inch across and a fourth line pushes the bar off the bottom.
const AT_MOST = 3

function StandsOut({ names, inMonth }: { names: readonly string[]; inMonth: boolean }) {
  if (!inMonth || names.length === 0) return null
  const shown = names.slice(0, AT_MOST)
  const rest = names.length - shown.length
  return (
    <ul className="min-h-0 overflow-hidden leading-tight">
      {shown.map((name) => (
        <li key={name} className="truncate text-xs font-medium">
          {name}
        </li>
      ))}
      {rest > 0 ? (
        <li className="text-muted-foreground text-xs">{calendar.month.andMore(rest)}</li>
      ) : null}
    </ul>
  )
}

// The things that happen once in the whole month, on the day each of them falls.
//
// Count every block the month draws by name; a name counted once is a one-off, and that is
// what a cell prints. The assembly, the field trip, the Thursday the speech group met an
// extra time, the one day Art ran -- those are what a teacher opens a month to find, and
// they are exactly the names with a count of one.
//
// Anything that recurs is printed nowhere, however rare. Art every Tuesday is four blocks in
// a month and says the same thing about all four of those days, which is to say nothing
// about any one of them -- and a cell an inch wide has room for what is singular or for what
// is merely infrequent, not both.
//
// Two earlier rules were wrong in the same direction and are worth naming so they are not
// tried again. "Not on every other day" leaves nothing ordinary as soon as one day in the
// month is odd, and every month has one, so every cell printed the whole timetable. "On
// fewer than half the days" kept Art and Speech, which recur perfectly reliably and are not
// news.
function standoutNames(
  inMonth: readonly CalendarDate[],
  resolved: ReadonlyMap<CalendarDate, ScheduledDay>,
): Map<CalendarDate, string[]> {
  const everything = (day: ScheduledDay) => [
    ...day.classBlocks,
    ...day.groupBlocks,
    ...day.outBlocks,
  ]

  const times = new Map<string, number>()
  for (const on of inMonth) {
    const day = resolved.get(on)
    if (day === undefined) continue
    for (const block of everything(day)) times.set(block.title, (times.get(block.title) ?? 0) + 1)
  }

  const standsOut = new Map<CalendarDate, string[]>()
  for (const on of inMonth) {
    const day = resolved.get(on)
    if (day === undefined) continue
    const once = everything(day)
      .filter((block) => times.get(block.title) === 1)
      .sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
      .map((block) => block.title)
    if (once.length > 0) standsOut.set(on, once)
  }
  return standsOut
}

// The shape of a day: one bar across the cell, each block sitting where its hours are and
// as wide a share of the bar as it is of the school day.
//
// One dimension rather than two. A stack of bars per day turns a month into a barcode, and
// at this size the silhouette is the only thing a teacher can actually read.
//
// Placed against the month's window rather than grown to fill the bar. Growing them was the
// arithmetic this comment already claimed not to be doing -- "as wide a share as the block is
// of the day" -- because flex shares a bar out between the blocks that are in it and knows
// nothing of the hours around them. Three things were wrong with it. A day of one block
// painted that block from edge to edge, so a class meeting only at nine looked like a class
// meeting all day. Two cells were on two different scales, so the 14th and the 15th could not
// be compared by eye, which is the whole job of a calendar. And the now line drawn over the
// bar was in a third scale again: at noon over a nine-o'clock block it landed halfway along
// a block that had finished two hours before. One axis for the bar, the line and every cell
// in the month fixes all three at once.
//
// One component for this class's blocks and for the other classes' -- two near-copies before,
// differing only in height, fill and what the hover says.
function Strip({
  blocks,
  // The month's hours, which every cell and the now line share. See the note above.
  window,
  // Half height for another class's, which is what makes it read as context. Faintness was
  // tried and at six pixels over an untinted track it was a stray underline: too dim to be
  // information and too odd to be nothing.
  height,
  // For the browser walks. What this draws is a bar of colour with no text on it, and a walk
  // that found it by its height broke the first time the height changed. See
  // scripts/schedule-others-spans.mjs.
  mark,
  fill,
  hint,
}: {
  blocks: readonly StripBlock[]
  window: DayWindow
  height: string
  mark?: string | undefined
  fill: (block: StripBlock) => { background: string; opacity: number }
  hint: (block: StripBlock) => string[]
}) {
  // Only what the hours on show have room for. A bar cannot clip a segment usefully -- a
  // block before the window would be laid out at a negative offset -- and the count beside
  // the toolbar's Hours button is what says one is missing. See outsideWindow.
  const shown = blocks.filter((b) => !outsideWindow(window, b))
  if (shown.length === 0) return null
  const span = window.to - window.from
  // Where a block sits across the bar, clipped to the hours a block may occupy -- the same
  // rule the day and the week place theirs by, so a block reaching in from outside them
  // starts at the edge of the bar rather than off it. See boxIn.
  const across = (block: StripBlock) => {
    const start = Math.max(window.clip.from, minutesOf(block.start))
    const end = Math.min(window.clip.to, minutesOf(block.end))
    return {
      left: `${String(((start - window.from) / span) * 100)}%`,
      width: `${String(((end - start) / span) * 100)}%`,
    }
  }
  return (
    <div
      {...(mark === undefined ? {} : { [mark]: '' })}
      className={`bg-muted relative shrink-0 overflow-hidden rounded-xs ${height}`}
    >
      {shown.map((block) => (
        // One hover per segment, naming the block and when it is.
        //
        // The bar is a silhouette and was only ever that: a teacher could see that the 14th
        // had a long block in the middle of it and had no way to find out what it was short
        // of opening the day. A cell an inch wide cannot print four names, and a hover is the
        // room the cell has not got.
        //
        // No wrapper on the HoverHint: that renders a span around the child, and the span
        // rather than the segment would be what carries the placement.
        <HoverHint key={block.blockId} hint={hint(block)}>
          <div className="absolute inset-y-0" style={{ ...across(block), ...fill(block) }} />
        </HoverHint>
      ))}
    </div>
  )
}

// What a bar needs off a block: when it is, what colour, and something to key on. Both a
// ScheduledBlock and an ElsewhereBlock satisfy it.
type StripBlock = {
  readonly blockId: string
  readonly start: TimeOfDay
  readonly end: TimeOfDay
  readonly color?: string | undefined
  readonly place?: 'here' | 'away' | undefined
  readonly title: string
  readonly className?: string | undefined
}

// When a block is, as a hover says it.
function blockWhen(block: StripBlock): string {
  return `${formatTimeOfDay(block.start)}–${formatTimeOfDay(block.end)}`
}

// This class's own blocks: full height, its subject colours, gray where the class is away.
const ownFill = (block: StripBlock) => ({
  background: block.place === 'away' ? 'rgba(0,0,0,0.13)' : (block.color ?? 'var(--color-border)'),
  opacity: block.place === 'away' ? 1 : 0.7,
})

// Another class's: held back from full strength, the way a borrowed block is dashed rather
// than filled on the week and the day. At full strength a segment here read as one of this
// class's own.
const borrowedFill = (block: StripBlock) => ({
  background: block.color ?? 'var(--color-border)',
  opacity: 0.6,
})

// weeksOf, Run and schoolDaysIn are in month-dates.ts: the toolbar counts a dragged run
// too, and a file that exports a component and a plain function cannot be hot-reloaded.
