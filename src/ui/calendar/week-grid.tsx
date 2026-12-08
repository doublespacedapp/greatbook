import { useState } from 'react'

import type { BehaviorMark, Interval, ScheduledBlock, ScheduledDay } from '@/domain/compute'
import {
  type TimeOfDay,
  minutesOf,
  timeOfDayFromMinutes,
  todayLocal,
  weekdayOf,
} from '@/domain/dates'
import { calendar, dates } from '@/copy'

import { HoverHint } from '../components/hover-hint'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { anchor } from '../tour/anchors'
import { formatDate, formatDuration, formatTimeOfDay, formatTimeShort } from '../lib/format'
import { DayMarks } from './day-marks'
import { BehaviorBlock, markAsLaneable } from './behavior-block'
import { HourLines } from './hour-lines'
import { NowLine } from './now-line'
import { Elsewhere } from './other-classes'
import { COLUMN_MARK, type Drawing, TRACK_MARK, grabDepth } from './use-drag-block'
import { Ghost, Sweep } from './ghosts'
import { alsoThereOn, blockHint, emptyWord, shapeOf } from './day-words'
import type { BlockSelection } from './use-block-selection'
import {
  type DayWindow,
  weekText,
  headHeight,
  AXIS_W,
  PANEL_W,
  SPINE_W,
  TODAY_CHIP,
  blockBox,
  boxIn,
  columnHeight,
  hoursIn,
  labelSitsAbove,
  labelTopOf,
  type Lane,
  type Side,
  lanesFor,
  WHOLE_WIDTH,
  outsideWindow,
} from './calendar-geometry'

// The week: a time axis, then one column per school day, each laid out as three tracks.
//
// Not virtualized. Five columns and six hours of a day, which is the same call
// behaviors/behavior-grid.tsx made and wrote down: a quarter is around forty-five columns
// and this is five, so the machinery would cost more than it saved.

type Props = {
  days: readonly ScheduledDay[]
  // The scrolling pane, held by the tab rather than by the grid.
  //
  // It is the thing the scale is fitted to, and the scale has to be one answer: the drag
  // turns a pointer into minutes and the grid turns minutes into pixels, so a grid that
  // worked out its own scale while the drag used the unfitted one drew every ghost at the
  // wrong height -- a press at eleven o'clock on a tall window drew a box an hour and a half
  // down the column. Fitted once where both can see it, that cannot happen.
  pane: React.RefObject<HTMLDivElement | null>
  // Trimmed to the blocks, and at the size a minute is actually drawn. See useFittedScale.
  window: DayWindow
  // Which block is open in the panel, drawn as chosen.
  // Which blocks are picked out. Two answers per block, not one: the occurrences the
  // teacher chose ring strongly, and the same block on its other days rings faintly, so the
  // week says both "this is what I picked" and "these five boxes are one row".
  chosen: BlockSelection
  onPick: (block: ScheduledBlock, day: ScheduledDay, alsoThis: boolean) => void
  // Where a drag has got to, if one is happening. Drawn on every day it covers, with the
  // readout on the one the pointer is in.
  drawing?: Drawing | undefined
  // The block the editor is about to add, drawn on every column it would land on while the
  // editor is open. See Preview in block-panel: it is the drag left on the page, and ticking
  // another day puts a copy of it there.
  preview?:
    { from: number; to: number; slots: readonly number[]; place: 'here' | 'away' } | undefined
  // Pressing the block being added, on the column it was pressed on: it comes off that day,
  // or goes away entirely when that was the only day it was on. The same gesture as pressing
  // an open block a second time. See onPick and drop in block-panel.
  onPressPreview?: ((column: number) => void) | undefined
  onDrawStart?:
    | ((slot: number, minutes: number, event: React.PointerEvent, place?: 'here' | 'away') => void)
    | undefined
  // Whether the week is narrowed to one student, which is the only thing that changes what
  // the all-in marks are called: narrowed, they are the stretches that child is here for.
  narrowed?: boolean | undefined
  // What happened on these days, already narrowed to the kinds the toolbar asked for and to
  // the student it is narrowed by. Empty where the teacher has not asked for any.
  marks?: readonly BehaviorMark[] | undefined
  onOpenBehavior?: ((mark: BehaviorMark) => void) | undefined
  // Which edge the editor is covering, where it is open. The week is not squeezed to make
  // room for it -- see the note on the canvas below.
  covered?: Side | undefined
  // Delete and Escape, which act on the selection. Held by the view, because the selection
  // is.
  onKeyDown?: ((event: React.KeyboardEvent) => void) | undefined
}

export function WeekGrid({
  days,
  pane,
  window,
  chosen,
  onPick,
  drawing,
  preview,
  onPressPreview,
  onDrawStart,
  narrowed,
  marks,
  onOpenBehavior,
  covered,
  onKeyDown,
}: Props) {
  // The two rails the tour points at, on one day rather than on all five.
  //
  // findAnchors deliberately takes every element of a name so a stop can ring a row of
  // controls, which is right for a toolbar and wrong for these: five rails a week apart
  // union into a box the width of the grid, so the stop about the narrow strip at the
  // edge of a column lit the whole week and said nothing.
  //
  // A day with something in it, because a ring around an empty rail teaches less than no
  // ring at all -- in a week where only Tuesday has a pull-out, Monday's rail is the one
  // square that cannot explain itself.
  const outExample = (days.find((d) => d.outBlocks.length > 0) ?? days[0])?.date
  const hereExample = (days.find((d) => d.allInClass.length > 0) ?? days[0])?.date
  // Whether the week is split into two tracks at all: whether anything on it happens away
  // from this room.
  //
  // A class that never leaves keeps the whole width of every column for its lessons. This
  // replaces the same call the rail used to make about its own width, and makes it about
  // more: the rail widened for a pull-out and now the column divides for anything away,
  // which on an ordinary primary week is lunch and recess and so is nearly always.
  //
  // Decided over the week rather than per day, because five columns have to line up: a
  // Tuesday split and a Monday whole would put the two days' hours at different widths and
  // the row would read crooked.
  const showsAway = days.some(
    (d) =>
      d.outBlocks.length > 0 || [...d.classBlocks, ...d.ownBlocks].some((b) => b.place === 'away'),
  )

  // Whether any day this week carries a note, which is what decides how the headings sit in
  // their row.
  //
  // Top aligned where one does, so the day names read straight across whatever is under
  // them: centred, a column with a second line put its name half a line above its
  // neighbours. Centred where none does, because with every heading a single line the top
  // alignment left them all sitting against the ceiling of a box drawn for two.
  //
  // Over the week rather than per column, for the same reason the rail is: the five have to
  // agree or the row is a staircase.
  const anyNote = days.some((d) => d.note !== undefined)
  // One height for the whole row, and the same one in every week: the five columns and the
  // two axes have to line up, and stepping to the week of the assembly must not move the
  // grid down a line. See headHeight.
  const headH = headHeight(weekText(window))

  // Scrolls, because a school day can be taller than the pane: the window is trimmed to
  // the blocks, but a class that runs eight till four on a small display still overflows,
  // and the alternative -- squeezing a minute until it fits -- makes a fifteen-minute
  // block too short to read or to grab.
  //
  // The day names stay put while it scrolls, so a teacher who has scrolled to the
  // afternoon can still see which column is Thursday.
  //
  // No padding above them, which is what made them look as though they floated. A sticky
  // element sticks to the top of the scrollport rather than to the top of the content, so
  // eight pixels of padding up here became an eight-pixel strip the headings did not cover
  // -- and the day scrolled past behind them through it.
  return (
    // Nothing here is selectable text. Drawing a block is a press and a drag across the
    // grid, which is also the gesture for selecting text, so every drag left a trail of
    // half-highlighted day names and block titles behind the block being drawn.
    <div
      ref={pane}
      // The grid's own ground under it, and a frame around it at a margin from the window.
      //
      // The margin is outside the scrollport, not padding inside it, which is the difference
      // that matters: padding inside showed a strip of the page's gray down each side and
      // along the bottom -- where the scrollbar's room is kept whether or not one is showing
      // -- and three bars of gray around a white grid read as furniture rather than as the
      // nothing they were. A margin with a frame on it reads as the edge of one object.
      //
      // Smaller than the month's, because a week of six hours is nearer to filling its pane
      // and has a sideways scrollbar inside the frame to leave room for. Nothing above it:
      // the toolbar's bottom edge is the line the grid hangs from, and a gap under that edge
      // leaves a bar of the page's gray between two borders.
      className="bg-card border-border mx-2 mb-2 min-h-0 flex-1 overflow-auto rounded-md border select-none"
      // Stopped at the editor's edge while it is open, rather than running underneath it.
      //
      // The panel is drawn over the week, so a pane the full width put its sideways
      // scrollbar under the panel with the far end of the bar hidden: a teacher could see
      // that the week scrolled and not see how far. The pane ends where the panel begins and
      // the canvas below takes that width back, so the columns keep the size they had and
      // the bar is whole.
      style={
        covered === 'right'
          ? { marginRight: PANEL_W }
          : covered === 'left'
            ? { marginLeft: PANEL_W }
            : undefined
      }
      // Focusable, so a key press has somewhere to land. The grades grid does the same on
      // its own scroller and for the same reason: the blocks are buttons and reachable, but
      // a sweep leaves the focus on a track rather than on any of them, and Delete has to
      // work straight after one. Named so a test can give it a size -- jsdom lays nothing
      // out, which is why the grid marks its scroller too.
      tabIndex={0}
      data-calendar-scroller=""
      onKeyDown={onKeyDown}
      {...anchor('calendar-week')}
    >
      {/* A canvas as wide as the pane, plus the panel's width while the panel is open, with
          that much blank at the edge the panel covers.

          The two together are what makes the editor an overlay rather than a sixth column:
          the week keeps the width it had before the panel opened, so no column is squeezed
          and none of them move, and the blank at the covered edge is what a teacher scrolls
          the hidden column out into. Without the extra width there is nothing to scroll and
          the column under the panel is simply unreachable; without the blank, scrolling runs
          out before the column clears the panel. */}
      {/* At least as tall as the pane, so the lines between the days and the ground of a day
          off run to the bottom of it rather than stopping where the last hour does. The week
          is a set of columns; a column that ends two thirds of the way down reads as a table
          that has run out rather than as a day with nothing later in it. */}
      <div
        className="flex min-h-full"
        style={covered === undefined ? { width: '100%' } : { width: `calc(100% + ${PANEL_W}px)` }}
      >
        <Axis window={window} headH={headH} />
        {days.map((day, i) => (
          <DayColumn
            key={day.date}
            day={day}
            slot={day.source.kind === 'usual' && day.drawsAs !== undefined ? i : -1}
            showsAway={showsAway}
            anyNote={anyNote}
            headH={headH}
            last={i === days.length - 1}
            showsOutRail={day.date === outExample}
            showsHereTrack={day.date === hereExample}
            window={window}
            chosen={chosen}
            onPick={onPick}
            drawing={drawing}
            preview={preview}
            onPressPreview={onPressPreview}
            onDrawStart={onDrawStart}
            narrowed={narrowed}
            marks={marks}
            onOpenBehavior={onOpenBehavior}
          />
        ))}
        <Axis window={window} headH={headH} />
      </div>
    </div>
  )
}

// The hours, down both edges of the week.
//
// Two of them rather than one. Friday is the far side of five columns from a single axis on
// the left, and reading a block's time off it means tracking a line across the whole week --
// which is the thing a paper timetable does not make you do, because the page is narrow
// enough not to. The right-hand one is the same numbers, read the other way.
//
// Each is a column of the week at its own end of it, and neither is pinned sideways. Pinned
// was tried first and is worse: scrolled, an axis stays at the edge of the pane and is drawn
// over whatever column has arrived under it, so a strip of hours floats across the blocks it
// is meant to be read against. Unpinned, the week always has an axis at whichever end of it
// is in view, which is what mattered.
function Axis({ window, headH }: { window: DayWindow; headH: number }) {
  return (
    <div className="bg-card flex flex-none flex-col">
      {/* The corner over the axis, in the headings' own color and carrying their border,
          so the row that sticks reads as one bar rather than four gray panels and a white
          square. */}
      <div
        className="bg-muted border-border sticky top-0 z-10 flex-none border-b"
        style={{ height: headH }}
      />
      <TimeAxis window={window} />
    </div>
  )
}

function TimeAxis({ window }: { window: DayWindow }) {
  return (
    <div className="relative flex-none" style={{ width: AXIS_W, height: columnHeight(window) }}>
      {hoursIn(window).map((m) => (
        <div
          key={m}
          // Centred in the axis, and the same at both ends of the week. They used to be set
          // against the inner edge, each reading towards the columns it belongs to, which
          // put the two rows of hours in different places relative to their own strip -- a
          // week read left to right therefore had its times drift in and out.
          className={
            'text-muted-foreground absolute inset-x-0 text-center tabular-nums ' +
            weekText(window).axis
          }
          style={labelSitsAbove(window, m) ? { bottom: 0 } : { top: labelTopOf(window, m) }}
        >
          {formatTimeOfDay(timeOfDayFromMinutes(m))}
        </div>
      ))}
    </div>
  )
}

type ColumnProps = Omit<Props, 'days' | 'pane'> & {
  // Where the column sits in the week, which is the name the drag knows it by, or -1 for
  // a column no block can be drawn on. See slots in calendar-view.
  slot: number
  day: ScheduledDay
  // Whether the week is split into a room track and an away track. See the note in WeekGrid.
  showsAway: boolean
  // Whether any day this week has a note under its name. See the note in WeekGrid.
  anyNote: boolean
  headH: number
  // Whether this is the last day of the week, which is the one that closes the row.
  last: boolean
  // Whether this is the one column the tour rings. See the note in WeekGrid.
  showsOutRail: boolean
  showsHereTrack: boolean
}

function DayColumn({
  slot,
  day,
  showsAway,
  anyNote,
  headH,
  last,
  showsOutRail,
  showsHereTrack,
  window,
  chosen,
  onPick,
  drawing,
  preview,
  onPressPreview,
  onDrawStart,
  narrowed,
  marks,
  onOpenBehavior,
}: ColumnProps) {
  // What the column is called: the weekday, the date, and the rotation's name for the day
  // where the class runs one.
  //
  // All three, where the cycle name used to stand in place of the weekday. A teacher on an
  // A-G cycle still thinks in Mondays -- the rotation is the school's word for the day, not
  // a replacement for it -- and a week headed C, D, E, A, B with no dates on it could not be
  // matched against anything else a teacher has: a diary, a duty roster, an email about
  // Thursday.
  const cycleName = day.source.kind === 'usual' ? day.source.cycleName : ''
  const weekday = dates.weekday(weekdayOf(day.date))
  const shortDate = formatDate(day.date)
  const label =
    cycleName === '' ? `${weekday} ${shortDate}` : `${weekday} ${shortDate} ${cycleName}`
  const nothing = emptyWord(day)
  // A drag in progress, where it reaches this column.
  //
  // Nothing at all while a selection is being slid: that one is drawn by the blocks
  // themselves moving, which is both truer and the only thing that could work -- the set is
  // spread over days the drag never entered, and a ghost is one box in one column.
  const ghost =
    drawing?.slots.includes(slot) === true && drawing.shift === undefined ? drawing : undefined
  // How far the blocks a teacher has picked are being slid, in minutes. Every column, not
  // just the one the pointer is in. See shift on Drawing.
  const sliding = drawing?.shift
  // The block the editor is about to add, left where it was drawn -- and in the half of the
  // column it is going to be saved into.
  //
  // It was always drawn among the lessons, whichever half it had been dragged out in, so a
  // pull-out drawn in the away track sat on the wrong side of the divider for as long as the
  // editor was open and then jumped across it on Save. The preview is an offer, and an offer
  // has to be made in the place it is about. See place on Preview.
  //
  // Never at the same time as a drag in progress -- see the note where it is handed over.
  const previewBox =
    preview?.slots.includes(slot) !== true ? null : (
      <Ghost
        window={window}
        from={preview.from}
        to={preview.to}
        days={0}
        readout={false}
        // Named after what pressing it does, which depends on whether it is the only one:
        // off this day, or away altogether. It read "Cancel" before, which is what a screen
        // reader announced for a box sitting in the middle of a Tuesday.
        pressed={
          preview.slots.length > 1 ? calendar.block.takeOffDay(weekday) : calendar.block.stopAdding
        }
        onPress={() => {
          onPressPreview?.(slot)
        }}
      />
    )
  const previewHere = preview?.place === 'away' ? null : previewBox
  const previewAway = preview?.place === 'away' ? previewBox : null
  // Read back off the resolved day rather than out of the dayPlans map, so the buttons
  // agree with the column under them even where no plan row exists.
  const shape = shapeOf(day)
  // Held here rather than left to the popover, because Enter in its note box closes it.
  // The toolbar's MarkDayButton does the same for the same reason.
  const [marking, setMarking] = useState(false)
  // Worked out once per column over everything drawn in the middle track, because a lane
  // is a fact about the whole cluster rather than about one block.
  // Only what the hours on show have room for. Nothing is dropped unless a teacher set the
  // hours themselves -- the default window is worked out from these blocks. See
  // outsideWindow.
  const shows = <T extends { start: TimeOfDay; end: TimeOfDay }>(blocks: readonly T[]) =>
    blocks.filter((b) => !outsideWindow(window, b))
  // This day's behavior marks, packed into the same lanes the blocks are.
  //
  // One call over both rather than two calls, so a record at ten past nine during a nine
  // o'clock lesson takes the lane beside it instead of landing on top of it. lanesFor keys
  // by blockId and a mark's key is its record id, so the one map answers for both -- see
  // Laneable.
  const dayMarks = (marks ?? []).filter((m) => m.date === day.date)
  const markSpans = dayMarks
    .map((m) => markAsLaneable(m))
    .filter((s): s is NonNullable<typeof s> => s !== undefined)
    .filter((s) => !outsideWindow(window, s))
  // The day, split by where the people on each block are rather than by how many of them
  // there are.
  //
  // This is the division the column draws, and it used to be a different one: the track
  // held every whole-class block whether or not the class was in the room, and the rail
  // held only the children who had left. So "away" was in both halves -- Art in the track
  // with a hatch on it, Speech in the rail -- and which half a block landed in was decided
  // by how many children it named. A teacher reading the divider as in and out of the room
  // was reading it as the thing it looked like and not the thing it was.
  //
  // Both lists are still the resolver's, untouched: what changes is which of them each
  // track draws. A group on the rug is in the room and goes left with the lessons; the
  // class at Art is out of it and goes right with the pull-outs.
  const inRoom = shows([
    ...day.classBlocks.filter((b) => b.place === 'here'),
    ...day.groupBlocks,
    // The teacher's own time is drawn where it happens, like everything else: prep at your
    // own desk is in the room and a staff meeting down the corridor is away. It is kept out
    // of the class's own list by the resolver so that nothing counts it -- see ownBlocks --
    // and the column it lands in is a separate question from what it counts towards.
    ...day.ownBlocks.filter((b) => b.place === 'here'),
  ])
  const elsewhere = shows([
    ...day.classBlocks.filter((b) => b.place === 'away'),
    ...day.outBlocks,
    ...day.ownBlocks.filter((b) => b.place === 'away'),
  ])
  // A lane per track rather than one over the whole day: two blocks at the same hour in
  // opposite tracks are side by side already, and packing them together would leave each
  // of them half the width of its own half for no reason.
  //
  // The behavior marks go in with the room, because a record is something that happened to
  // a child in front of the teacher. A mark during a specialist period draws against the
  // empty stretch the lesson left, which is where it belongs and reads as what it is.
  const lanes = lanesFor([...inRoom, ...markSpans])
  const awayLanes = lanesFor(elsewhere)
  const drawnMarks = dayMarks.filter((m) => lanes.has(m.recordId))
  const words = weekText(window)
  const isToday = day.date === todayLocal()

  return (
    // A floor on the width as well as a share of it. Five columns still divide the pane
    // when there is room, but the editor now opens over the week rather than beside it, so
    // the week keeps its full width and scrolls sideways underneath -- and a column squeezed
    // to eighty pixels to fit behind a panel is a column whose block names are three letters.
    // A rule between the days that can actually be seen, because five columns of blocks with
    // a hairline between them read as one field of boxes: a block at the right edge of
    // Tuesday and one at the left edge of Wednesday looked like two halves of the same thing.
    // Two pixels of the border color was still not it -- that color is drawn to disappear
    // into a card, which is what a card's own edge wants and the opposite of what a division
    // between two days wants. The last column carries its own right edge, so the week is
    // closed at both ends.
    <div
      // A line down the left of every day, and one down the right of the last of them, so
      // the week is closed at both ends.
      //
      // Told which one is last rather than styled with last:, because the day columns are not
      // the last children of the row: an axis of hours follows them, so the rule never
      // matched and Friday had an open right edge.
      className={
        'border-muted-foreground/40 flex min-w-36 flex-1 flex-col border-l-2' +
        (last ? ' border-r-2' : '')
      }
      {...{ [COLUMN_MARK]: '' }}
    >
      {/* The heading is the way into the day, not a label.
          A teacher building a testing two weeks had to leave the week, open each day, type
          the note and come back; the same controls the Day view shows in a strip are
          behind this, so a week is marked up without leaving the week. */}
      <Popover open={marking} onOpenChange={setMarking}>
        <PopoverTrigger asChild>
          <button
            type="button"
            // Against the top where any day this week has a note, and centred where none
            // does. See anyNote in WeekGrid.
            // Against the top where any day this week has a note, and centred where none
            // does. See anyNote in WeekGrid.
            //
            // The box itself is the same height either way -- it keeps a line for a note
            // whether or not this week has one, so stepping between weeks does not move the
            // grid -- and what changes within it is only where the words sit in that line.
            className={
              'bg-muted border-border hover:bg-accent sticky top-0 z-20 flex w-full flex-none flex-col overflow-hidden border-b px-1.5 py-1.5 ' +
              (anyNote ? 'justify-start' : 'justify-center')
            }
            style={{ height: headH }}
            aria-label={calendar.markDay(label)}
          >
            {/* Three parts, each against its own edge, rather than a row of words centred
                together. Down a week of five columns the dates line up under one another and
                so do the cycle days, which is what makes the row scannable sideways; centred,
                every column put its date in a different place because the weekday names are
                different lengths. The middle keeps the day's name, which is what the column
                is called. */}
            {/* leading-snug rather than leading-tight, because each of the three is
                truncated and a truncated span clips to its own line box: at leading-tight
                the box is shorter than the letters, so the tail of a "y" in Tuesday and the
                "p" in Sep were cut off along a straight line. */}
            <span className="grid w-full grid-cols-3 items-baseline gap-1 leading-snug">
              {/* Today's date in a chip, which is how the month and the toolbar mark theirs.
                  The week marked it nowhere, so the same Thursday was plain here and blue on
                  the calendar -- one app saying two things about one date. Kept on the date
                  rather than on the whole heading: a column tinted end to end reads as a day
                  that has been marked, which is what No school does.
                  justify-self-start because a grid item stretches to its track by default,
                  which would draw the pill the full width of the column. */}
              <span
                className={
                  `justify-self-start truncate tabular-nums ${words.date} ` +
                  (isToday ? TODAY_CHIP : 'text-muted-foreground')
                }
              >
                {shortDate}
              </span>
              <span className={`truncate text-center font-semibold ${words.head}`}>{weekday}</span>
              <span className={`text-primary truncate text-right font-semibold ${words.date}`}>
                {cycleName}
              </span>
            </span>
            {day.note === undefined ? null : (
              <span
                className={`text-muted-foreground w-full truncate text-center leading-snug ${words.date}`}
              >
                {day.note}
              </span>
            )}
          </button>
        </PopoverTrigger>
        {/* Down the column rather than beside it, so the popover over Monday does not
            cover Tuesday, which is the day a teacher is about to mark next. */}
        {/* The same three rows the toolbar's button opens, at the same width, so marking a
            day from a heading and marking one from the toolbar are the same control. */}
        <PopoverContent align="start" className="w-72">
          <DayMarks
            sectionId={day.sectionId}
            dates={[day.date]}
            shape={shape}
            note={day.note ?? ''}
            onClose={() => {
              setMarking(false)
            }}
          />
        </PopoverContent>
      </Popover>
      {/* What each half of the column is, said once under the day's own name.
          Only where the column is actually divided, and in the smallest muted type there
          is: it is a key to the layout rather than part of the week, and a week that shouts
          its own structure five times over is a week with two extra words on every day.
          The divider between them is left unnamed -- the bands on it carry a hover of their
          own, and three labels over a hundred and forty pixels is a header, not a hint. */}
      {nothing === undefined && showsAway ? (
        <div
          className={`text-muted-foreground flex gap-0.5 px-0.5 leading-none ${words.date}`}
          aria-hidden
        >
          <span className="min-w-0 flex-1 truncate">{calendar.tracks.inRoom}</span>
          <span className="flex-none" style={{ width: SPINE_W }} />
          <span className="min-w-0 flex-1 truncate">{calendar.tracks.away}</span>
        </div>
      ) : null}
      {nothing !== undefined ? (
        // Ruled like every other column, with the word over the rules. A holiday drawn as a
        // blank box broke the week's hours in the middle: the rules ran up to Tuesday,
        // stopped, and started again on Thursday, so a teacher reading along ten o'clock lost
        // the line at the day they were reading past.
        <div
          className={
            'text-muted-foreground bg-muted/40 relative flex flex-1 items-start justify-center pt-4 ' +
            words.small
          }
          style={{ minHeight: columnHeight(window) }}
        >
          <HourLines window={window} />
          <span className="relative z-10">{nothing}</span>
          {/* A day off is swept over like any other. Nothing on it can be selected, so the
              wash says only that the sweep reached this far -- which is the thing a teacher
              dragging across a week needs to see, and a column that stayed blank while its
              neighbours washed read as the drag having stopped at the holiday. */}
          {ghost?.kind === 'sweep' ? (
            <Sweep window={window} from={ghost.from} to={ghost.to} />
          ) : null}
        </div>
      ) : (
        <div className="bg-card relative flex flex-1 gap-0.5 px-0.5">
          <div
            className="relative min-w-0 flex-1"
            // Which half of the column this is. A column is two tracks and a divider between
            // them now, so its middle is the divider and not a surface anything can be drawn
            // on -- see the walk scripts, which aimed at the middle of a column for a year
            // and then reported that drawing had stopped working.
            {...{ [TRACK_MARK]: 'here' }}
            style={{ height: columnHeight(window) }}
            onPointerDown={(event) => {
              if (onDrawStart === undefined || slot < 0) return
              const box = event.currentTarget.getBoundingClientRect()
              onDrawStart(slot, event.clientY - box.top, event)
            }}
          >
            <HourLines window={window} />
            {inRoom.map((block) => (
              <Block
                key={block.blockId}
                block={block}
                day={day}
                window={window}
                lane={lanes.get(block.blockId) ?? WHOLE_WIDTH}
                chosen={chosen.has(block.blockId, day.date)}
                sameBlock={chosen.hasAnyOf(block.blockId)}
                quiet={drawing !== undefined}
                onPick={onPick}
              />
            ))}
            {/* Another class's blocks, in the right half of the track. See Elsewhere in
                other-classes.tsx, which the day draws these with too. */}
            {shows(day.elsewhere).map((block) => (
              <Elsewhere key={block.blockId} block={block} window={window} words={words} />
            ))}
            {/* What happened, in the lanes worked out above. After the lessons and before
                the now line: a record is the thing a teacher is looking for when they have
                turned these on, and a block drawn over one would hide it. */}
            {drawnMarks.map((mark) => (
              <BehaviorBlock
                key={mark.recordId}
                mark={mark}
                window={window}
                lane={lanes.get(mark.recordId) ?? WHOLE_WIDTH}
                words={words}
                onOpen={(m) => {
                  onOpenBehavior?.(m)
                }}
              />
            ))}
            {/* Where the clock is, in this column only. The week had no mark for now at
                all, so the view a teacher keeps open all day was the one that could not say
                where in the day they were -- the day view has had this line the whole
                time. Over the blocks rather than under them, because a line hidden behind
                the block it runs through is a line drawn in the one place it is wanted. */}
            {isToday ? <NowLine window={window} /> : null}
            {previewHere}
            {/* Where each picked block would land, while one of them is being dragged.
                One outline per block rather than the blocks themselves moving, which is what
                a move of a single block already draws: the thing being dragged stays where
                it is until the answer is given, and the outline is the offer. A set spread
                over five days needs five of them, so they are drawn here, in the track each
                block lives in, and not as one ghost in the column the pointer is in. */}
            {sliding === undefined
              ? null
              : inRoom
                  .filter((b) => chosen.has(b.blockId, day.date))
                  .map((b) => (
                    <Ghost
                      key={`slid-${b.blockId}`}
                      window={window}
                      from={minutesOf(b.start) + sliding}
                      to={minutesOf(b.end) + sliding}
                      days={0}
                      readout={false}
                    />
                  ))}
            {/* The box being drawn, moved or stretched, in the track it belongs to. A sweep
                is not drawn here: it is about the whole column and is washed over both
                tracks below. */}
            {ghost === undefined || ghost.kind === 'sweep' || ghost.place !== 'here' ? null : (
              <Ghost
                window={window}
                from={ghost.from}
                to={ghost.to}
                days={ghost.slots.length}
                readout={ghost.pointerSlot === slot}
              />
            )}
          </div>
          {/* The divider, and the bands on it.
              The two tracks either side of it are the day's own division -- in this room,
              and away from it -- so the line between them is the one place a mark about
              the whole day can sit without belonging to either half. The stretches when
              nobody is out are exactly that kind of mark: they are a fact about the roster
              rather than about a block, and they answer a question neither column asks.

              A band is a margin mark and is drawn at the width of one. Given the width of a
              track it reads as a block -- the biggest thing on the day and the only thing on
              it with no name -- which is what a spine of its own was for before the bands
              moved onto it.

              It goes with the away track rather than standing when that track is gone. A
              band says which stretches nobody is out for, so on a week where nobody is ever
              out it runs the full height of every day: a mark that is always on marks
              nothing, and it would be the only thing left drawn on a divider with nothing on
              the other side of it. */}
          {!showsAway ? null : (
            <div
              className="border-border relative flex-none border-l border-dashed"
              style={{ width: SPINE_W, height: columnHeight(window) }}
              {...(showsHereTrack ? anchor('calendar-here-track') : {})}
            >
              {/* The same rules as the tracks either side. Without them the divider is a
                  blank strip between two ruled columns and a band's top edge cannot be read
                  against an hour, which is the one thing a band is for. */}
              <HourLines window={window} />
              {day.allInClass.map((span) => (
                <HereMark key={span.from} span={span} window={window} narrowed={narrowed} />
              ))}
            </div>
          )}
          {/* Away from this room: the class at Art, lunch, recess, and the children who are
              pulled out. Drawn only where the week has something in it, the call the rail
              it replaces already made -- a column split down the middle to say that nobody
              went anywhere is half the width of the week spent saying nothing.
              Decided over the whole week rather than per day, because five columns have to
              line up: a Tuesday split and a Monday not would make the hours read crooked. */}
          {!showsAway ? null : (
            <div
              className="relative min-w-0 flex-1"
              {...{ [TRACK_MARK]: 'away' }}
              style={{ height: columnHeight(window) }}
              onPointerDown={(event) => {
                if (onDrawStart === undefined || slot < 0) return
                const box = event.currentTarget.getBoundingClientRect()
                // Drawn away, because that is the half of the column it was drawn in.
                // Without this the track is either dead to the drag -- half the week a
                // teacher cannot start a block in -- or it draws an in-room block that
                // jumps to the other side the moment it is saved.
                onDrawStart(slot, event.clientY - box.top, event, 'away')
              }}
              {...(showsOutRail ? anchor('calendar-out-rail') : {})}
            >
              <HourLines window={window} />
              {elsewhere.map((block) => (
                <Block
                  key={block.blockId}
                  block={block}
                  day={day}
                  window={window}
                  lane={awayLanes.get(block.blockId) ?? WHOLE_WIDTH}
                  chosen={chosen.has(block.blockId, day.date)}
                  sameBlock={chosen.hasAnyOf(block.blockId)}
                  quiet={drawing !== undefined}
                  onPick={onPick}
                />
              ))}
              {/* Where each picked block would land, while one of them is being dragged.
                  One outline per block rather than the blocks themselves moving, which is what
                  a move of a single block already draws: the thing being dragged stays where
                  it is until the answer is given, and the outline is the offer. A set spread
                  over five days needs five of them, so they are drawn here, in the track each
                  block lives in, and not as one ghost in the column the pointer is in. */}
              {sliding === undefined
                ? null
                : elsewhere
                    .filter((b) => chosen.has(b.blockId, day.date))
                    .map((b) => (
                      <Ghost
                        key={`slid-${b.blockId}`}
                        window={window}
                        from={minutesOf(b.start) + sliding}
                        to={minutesOf(b.end) + sliding}
                        days={0}
                        readout={false}
                      />
                    ))}
              {previewAway}
              {/* And the same in this track, for a block drawn, moved or stretched away
                  from the room. It used to be drawn in the other one whatever track the
                  drag was in, so Alt-drawing a pull-out showed the box growing under the
                  lessons and then saved it beside them. */}
              {ghost === undefined || ghost.kind === 'sweep' || ghost.place !== 'away' ? null : (
                <Ghost
                  window={window}
                  from={ghost.from}
                  to={ghost.to}
                  days={ghost.slots.length}
                  readout={ghost.pointerSlot === slot}
                />
              )}
              {isToday ? <NowLine window={window} /> : null}
            </div>
          )}
          {/* And the sweep, over the whole column rather than inside either track. */}
          {ghost?.kind === 'sweep' ? (
            <Sweep window={window} from={ghost.from} to={ghost.to} />
          ) : null}
        </div>
      )}
    </div>
  )
}

// The stretches when nobody is out of class.
//
// A band and nothing written on it. The minutes used to be printed inside it on their side,
// turned ninety degrees because the spine was sixteen pixels wide and there was no other
// way to fit them -- which is a number a teacher has to tilt their head to read, in the one
// place on the week where the type could not be made bigger.
//
// It says the same thing on hover instead, through the card the rest of the app uses, so
// the figure is full size and the right way up when it is wanted and takes no room when it
// is not. See HoverHint.
function HereMark({
  span,
  window,
  narrowed,
}: {
  span: Interval
  window: DayWindow
  narrowed?: boolean | undefined
}) {
  const box = boxIn(window, span.from, span.to)
  const height = box.height
  const what = narrowed === true ? calendar.inClass : calendar.allInClass
  const howLong = formatDuration(span.to - span.from)
  return (
    <HoverHint hint={[what, howLong]}>
      {/* A tint and no edge. The hard two-pixel rule down its left was how the band marked
          itself off when it lay against the inner edge of the rail, with the blocks on one
          side of it and nothing on the other. On the divider it has a column either side,
          so the rule reads as a third thing drawn between them rather than as a mark on the
          line -- and a saturated stripe down the middle of every day is the loudest thing
          on a week whose blocks are what a teacher came to read. */}
      <div
        className="absolute inset-x-0 overflow-hidden rounded-xs bg-[color-mix(in_oklab,var(--color-primary)_13%,transparent)]"
        style={{ top: box.top, height: height - 2 }}
        aria-label={`${what}, ${howLong}`}
      />
    </HoverHint>
  )
}

function Block({
  block,
  day,
  window,
  lane,
  chosen,
  sameBlock,
  quiet,
  onPick,
}: {
  block: ScheduledBlock
  day: ScheduledDay
  window: DayWindow
  lane: Lane
  chosen: boolean
  // Another day of the same row is chosen, but not this one.
  sameBlock: boolean
  // A drag is under way somewhere on the week, so this block says nothing on hover.
  //
  // Radix opens a tooltip again on the next pointerenter, and a block being dragged across
  // its neighbours enters every one of them: without this a move left a trail of cards
  // behind the pointer, over the very columns the teacher is trying to aim at.
  quiet: boolean
  onPick: (block: ScheduledBlock, day: ScheduledDay, alsoThis: boolean) => void
}) {
  // Read once so the names narrow: a block for some students is the only one that has any.
  const names = block.who.kind === 'theseStudents' ? block.who.names : undefined
  const group = names !== undefined
  const words = weekText(window)
  const box = blockBox(window, block)
  const height = box.height
  // The box as it is actually drawn, which is two pixels shorter than the span it covers:
  // the gap between one block and the next. Every rung below is measured against this and
  // not against the span, because the span is not what the words have to fit inside -- two
  // pixels is the difference between a fifteen-minute block printing its name and printing
  // the top two thirds of it.
  const drawn = height - 2
  const alsoThere = alsoThereOn(block)
  const withoutYou = block.teacher === 'notWithThem'
  // Under a line of its own text the block says nothing at all, rather than printing its
  // name through its own bottom edge. See showsName, and the hover that holds the words
  // the box has stopped holding.
  const silent = drawn < words.showsName
  // Whether the block has room for an nth line, counting the name as the first.
  //
  // Each line was gated on its own number before, and the numbers did not stack: the note
  // asked for one more line than the students but the adults asked for exactly as much as
  // the students did, so a pull-out with both printed four lines in a box measured for
  // three. Counted instead, which is what they were always approximating -- one more line
  // is one more line, whichever line it is.
  //
  // The second line is the block's own kind of second line: a lesson's times, or a group's
  // children. They are not the same height of ask, because a group's first line is set in
  // the small type and a lesson's is not.
  const fits = (line: number) =>
    drawn >= (group ? words.showsNames : words.showsTimes) + (line - 2) * words.noteH
  return (
    <HoverHint hint={quiet ? undefined : blockHint(block)}>
      <button
        type="button"
        // What the drag needs to know about this block, read off the element the press landed
        // on. The press is handled by the track underneath -- see the note below about not
        // guarding it -- so the track has no other way to tell which block it began over.
        data-block-id={block.blockId}
        data-block-date={day.date}
        data-block-start={minutesOf(block.start)}
        data-block-end={minutesOf(block.end)}
        onClick={(event) => {
          // Shift gathers blocks without opening any of them, which is what makes picking out
          // four lessons to take off one press each rather than four panels.
          onPick(block, day, event.shiftKey)
        }}
        // No guard on the press. A block used to stop it reaching the column, which made a
        // block the one part of the week a new one could not be drawn over -- and that is
        // where a teacher rearranging a day starts. The press goes through, and what it meant
        // is settled by whether it moved: still, this button's own click opens the block;
        // moved, a new one is drawn and the click that would have followed is swallowed. See
        // onBlock in use-drag-block.
        //
        // The card's ground under every block, always.
        //
        // A block's color used to be its whole background, at a twelfth strength over whatever
        // was behind it -- which is the hour rules. So each rule carried on across the blocks
        // it passed, and the week looked ruled through rather than ruled between. The tint
        // goes on as an image over the ground instead, which paints over it rather than
        // through it.
        // The hatch says the teacher is not with them, and no longer says the class is away.
        //
        // It marked "away" when away had nowhere else to be said -- the block sat in the same
        // track as the lessons and had to carry the difference on its own face. Away has a
        // column now, so the hatch over every box in that column would be the column's own
        // heading repeated, and the same mark on the whole-class blocks but not the pull-outs
        // beside them made one column look like two.
        //
        // What it says instead is the thing that has no column and reads badly as words: a
        // line of text under half the blocks on a week, saying the ordinary thing about each
        // of them, is a line a teacher stops seeing. As a mark it works the way the hatch
        // always did -- the eye finds the odd one out -- and it crosses both tracks, which is
        // right: an aide covering the room and a specialist taking the class are the same
        // fact about the teacher in two different places.
        className={
          // A group, so the two ends can show themselves when the pointer is over the block
          // and stay out of the way when it is not. See the handles at the foot of this.
          'group bg-card absolute overflow-hidden rounded-xs border px-1 py-0.5 text-left ' +
          // Two strengths. The occurrence a teacher picked is ringed; the same block on its
          // other days is outlined faintly, which is what keeps a repeating block legible as
          // one row without claiming those days are about to be deleted too.
          (chosen ? 'ring-primary ring-2 ' : sameBlock ? 'ring-primary/30 ring-1 ' : '') +
          (group ? 'border-l border-dashed ' : 'border-l-[3px] ') +
          (withoutYou
            ? 'bg-[repeating-linear-gradient(135deg,rgba(0,0,0,0.03)_0_5px,rgba(0,0,0,0.06)_5px_10px)]'
            : '')
        }
        style={{
          top: box.top,
          height: height - 2,
          // Its share of the width, so blocks sharing a minute sit beside each other rather
          // than one over another. See lanesFor.
          left: `${String((lane.index / lane.of) * 100)}%`,
          width: `${String((lane.spans / lane.of) * 100)}%`,
          // Later lanes over earlier ones, so that a block reaching behind what happens during
          // it stays behind it. Without it, which of two overlapping boxes shows is decided by
          // the order the day's four lists happen to be concatenated in. See spans.
          ...(lane.index === 0 ? {} : { zIndex: lane.index }),
          ...(group ? {} : { borderLeftColor: block.color ?? 'var(--color-border)' }),
          ...(group || block.color === undefined
            ? {}
            : {
                backgroundImage: `linear-gradient(color-mix(in oklab, ${block.color} 12%, transparent), color-mix(in oklab, ${block.color} 12%, transparent))`,
              }),
        }}
      >
        {/* The words, held to the lane the block started in.
          The box reaches further than that when something happens during this block -- its
          colour carries on behind it, which is the whole point -- but the words must not:
          a title that ran the width of the box ran on underneath the shorter block and came
          out the far side of it. See spans. */}
        <div style={lane.spans === 1 ? undefined : { width: `${String(100 / lane.spans)}%` }}>
          {/* The name, where the box is tall enough to hold a whole line of it, and in the
          document either way. A button with nothing in it is a button a screen reader
          cannot announce and the tour cannot find, so a silent block keeps its name
          where only a reader meets it. See silent. */}
          {silent ? (
            <span className="sr-only">{block.title}</span>
          ) : (
            <div
              className={
                'flex items-baseline gap-0.5 truncate font-medium ' +
                (group ? words.small : words.name)
              }
            >
              {/* The subject's emoji, or the activity's, where the list it came from has one.
              Not part of the title, so it stays a glyph the eye can skip along a column
              rather than a character inside a name that truncation can cut in half. */}
              {block.symbol === undefined ? null : (
                <span aria-hidden className="flex-none">
                  {block.symbol}
                </span>
              )}
              <span className="truncate">{block.title}</span>
              {/* A block that is not simply every week says so on its face.
              Without it the week in front of a teacher stopped being the whole truth the
              moment recurrence arrived: a biweekly lesson, a one-off and a block that
              stops in January were all drawn exactly like Math on a Monday. A mark rather
              than a sentence, because the column is seventy pixels wide; the panel behind
              it holds the detail.

              No hover of its own. The whole block has one now, and a tooltip trigger
              inside a tooltip trigger is two cards for one box; how often this comes
              round is a line of the block's own hint. The label stays, because that is
              what a screen reader reads the mark out as. */}
              {block.comesRound === undefined ? null : (
                <span
                  aria-label={calendar.comesRound.said(
                    block.comesRound.every,
                    block.comesRound.unit,
                  )}
                  className="text-muted-foreground flex-none tabular-nums"
                >
                  {calendar.comesRound.mark(block.comesRound.every)}
                </span>
              )}
            </div>
          )}
          {/* The hatch, in words, for anyone who cannot see it. A pattern in a background is
          nothing at all to a screen reader, so the sentence the block used to print stays
          in the document and only stops taking a line of the column. Outside the name, so
          that it survives a block too short to print one. */}
          {withoutYou ? <span className="sr-only">{calendar.block.withoutYou}</span> : null}
          {!group && fits(2) ? (
            <div className={`text-muted-foreground truncate tabular-nums ${words.small}`}>
              {formatTimeShort(block.start)}&ndash;{formatTimeShort(block.end)}
            </div>
          ) : null}
          {names !== undefined && fits(2) ? (
            // Truncated, like every other line here. Left un-truncated it was the one line
            // on a block that could wrap, so a pull-out naming three children grew a second
            // and a third line inside a box drawn for one and printed them through its own
            // bottom edge -- the day's copy of this line has always had it.
            <div className={`text-muted-foreground truncate leading-tight ${words.small}`}>
              {names.join(', ')}
            </div>
          ) : null}
          {/* Who else is there, and whether the teacher is -- one line rather than two, because
          they are one answer to one question and the column is seventy pixels wide.
          Only where the block has the room for it, the rule the times and the names already
          follow: a twenty-minute block that printed four lines would print them through its
          own bottom edge. */}
          {alsoThere !== '' && fits(3) ? (
            <div className={`text-muted-foreground truncate leading-tight ${words.small}`}>
              {alsoThere}
            </div>
          ) : null}
          {/* What the teacher wrote on this one block. Last, because it is the only line here
          whose length they decide, and the first thing to go when the box is short. */}
          {block.note !== undefined && fits(4) ? (
            <div className={`text-muted-foreground truncate leading-tight ${words.small}`}>
              {block.note}
            </div>
          ) : null}
        </div>
        {/* The two ends, as something the eye and the pointer can both find.
          Stretching a block already worked and nobody could do it: the zone was measured
          against the box in the drag hook, so there was no cursor over it and no mark on
          the block, and the only way to learn it existed was to read the code. A band that
          tints under the pointer and turns the cursor says the same thing a window edge
          says, which is the thing teachers already know.
          Last in the box so they lie over the text rather than under it, and drawn to the
          depth the hook grabs at -- see grabDepth, which both of these come from. */}
        {(['top', 'bottom'] as const).map((edge) => (
          <span
            key={edge}
            data-block-edge={edge}
            aria-hidden
            className={
              'group-hover:bg-primary/25 absolute inset-x-0 cursor-ns-resize ' +
              (edge === 'top' ? 'top-0' : 'bottom-0')
            }
            style={{ height: grabDepth(height - 2) }}
          />
        ))}
      </button>
    </HoverHint>
  )
}

// Elsewhere is in other-classes.tsx, beside the control that asks for these blocks.
