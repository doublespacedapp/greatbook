import { useRef } from 'react'

import {
  type BehaviorMark,
  type Interval,
  type ScheduledBlock,
  type ScheduledDay,
  forStudent,
} from '@/domain/compute'
import {
  type CalendarDate,
  type TimeOfDay,
  minutesOf,
  timeOfDayFromMinutes,
  todayLocal,
} from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import { calendar } from '@/copy'
import { selectScheduleForDay } from '@/store'

import { useGradebook } from '../app-context'
import { HoverHint } from '../components/hover-hint'
import { formatDuration, formatTimeOfDay } from '../lib/format'
import { anchor } from '../tour/anchors'
import { alsoThereOn, blockHint, emptyWord } from './day-words'
import type { BlockSelection, Occurrence } from './use-block-selection'
import { type Drawing, TRACK_MARK, grabDepth, useDragBlock } from './use-drag-block'
import { Ghost, Sweep } from './ghosts'
import { BehaviorBlock, markAsLaneable } from './behavior-block'
import { HourLines } from './hour-lines'
import { NowLine } from './now-line'
import { Elsewhere } from './other-classes'
import { useNow } from './use-now'
import { useGridShape } from './use-grid-shape'
import {
  type DayWindow,
  SPINE_W,
  DAY_PX_PER_MINUTE,
  MAX_DAY_PX_PER_MINUTE,
  columnHeight,
  dayText,
  labelSitsAbove,
  labelTopOf,
  type Lane,
  blockBox,
  blocksSwept,
  boxIn,
  lanesFor,
  WHOLE_WIDTH,
  outsideWindow,
} from './calendar-geometry'

// How far one day's minute may stretch. Taller than the week's, because a day has the
// width to spare and a fifteen-minute block at the week's scale is shorter than the word
// inside it.
const FIT = { min: DAY_PX_PER_MINUTE, max: MAX_DAY_PX_PER_MINUTE }

// The one column this view draws, as the drag numbers columns. A sweep here can only ever
// reach the day it is on, so the geometry the week shares with it has exactly one slot to
// choose between -- see columnsBetween, which clamps to the list it is given.
const ONE_COLUMN = [0]

// One day, at full width, and the two things a week cannot show.
//
// The first is what is happening now: a teacher opening the app at half past ten wants the
// block they are in, the one after it, and who is out of the room, and none of that is
// readable off five narrow columns. The second is what makes this day different -- the
// note, the switches, and the way back from a rearrangement -- which belongs to a date and so
// has nowhere to live in a view of five of them.
type Props = {
  section: Section
  date: CalendarDate
  // The one student the tab is narrowed to, where it is. The same narrowing the week does,
  // done here too: a filter that emptied the rail in the week and filled it again on
  // switching to the day was a filter a teacher could not believe.
  narrowTo?: StudentId | null | undefined
  // Which of the teacher's other classes to draw behind this day, as the key the selector
  // caches by. See alsoKeyFor.
  alsoKey?: string | undefined
  // The hours the teacher asked for, in minutes, where they asked. Either end, or neither;
  // an end left unset takes the default. Obeyed exactly, so see windowFor.
  hours?: { from?: number | undefined; to?: number | undefined } | undefined
  // Which blocks are picked out. See BlockSelection and the note in week-grid.
  chosen: BlockSelection
  onPick: (block: ScheduledBlock, day: ScheduledDay, alsoThis: boolean) => void
  // Delete and Escape, which act on the selection. The week's pane takes the same handler.
  onKeyDown?: ((event: React.KeyboardEvent) => void) | undefined
  // What a drag on this day comes to. The occurrences it swept up, the blocks it moved or
  // stretched, and a press on nothing -- all three handled by the tab, because the selection
  // and the schedule are the tab's. The day reports; it does not decide.
  onSweep?: ((picked: readonly Occurrence[]) => void) | undefined
  onMoved?: ((drawn: Drawing, x: number, y: number) => void) | undefined
  onClearPick?: (() => void) | undefined
  // A block drawn with Alt held. The day is handed along with it, because what the editor
  // needs is the weekday or the cycle turn this date falls on, and only the resolved day
  // knows which.
  onDrew?: ((drawn: Drawing, day: ScheduledDay) => void) | undefined
  // The block the editor is about to add, where it would land on this date. The week draws
  // the same thing on every column it lands on; one day has one place for it, so the tab
  // works out whether it lands here at all and hands over only the box.
  preview?: { from: number; to: number; place: 'here' | 'away' } | undefined
  // Pressing it takes the block off this day, or stops the adding where this was its only
  // day. The same gesture the week's copy answers to.
  onPressPreview?: (() => void) | undefined
  // The outer ends of the selection, when a drag is going to carry all of it. See groupSpan
  // in calendar-view.
  groupSpan?:
    ((blockId: string, date: string) => { from: number; to: number } | undefined) | undefined
  // What happened on this date, already narrowed to the kinds the toolbar asked for and to
  // the student it is narrowed by. Empty where the teacher has not asked for any.
  marks?: readonly BehaviorMark[] | undefined
  onOpenBehavior?: ((mark: BehaviorMark) => void) | undefined
}

export function DayView({
  section,
  date,
  narrowTo,
  alsoKey,
  hours,
  chosen,
  onPick,
  onKeyDown,
  onSweep,
  onMoved,
  onClearPick,
  onDrew,
  preview,
  onPressPreview,
  groupSpan,
  marks,
  onOpenBehavior,
}: Props) {
  const gb = useGradebook()
  const resolved = selectScheduleForDay(gb, section.id, date, alsoKey ?? '')
  const day =
    narrowTo === null || narrowTo === undefined ? resolved : forStudent(resolved, narrowTo)
  // The day's own scale, fitted to its pane the way the week's is. Its floor is higher
  // than the week's: one day has the width to spare for taller blocks and only has to
  // scroll, which it already does. See useFittedScale.
  const pane = useRef<HTMLDivElement>(null)
  const window = useGridShape(pane, [day], hours, FIT)
  // Only what the chosen hours have room for. Nothing is dropped unless a teacher set the
  // hours themselves -- the default window is worked out from these blocks. See
  // outsideWindow.
  const shows = <T extends { start: TimeOfDay; end: TimeOfDay }>(blocks: readonly T[]) =>
    blocks.filter((b) => !outsideWindow(window, b))
  const isToday = date === todayLocal()
  // See the note in week-grid: one pass over the middle track, not one per block, and the
  // behavior marks go into the same pass so a record during a lesson takes the lane beside
  // it rather than landing on top of it.
  const dayMarks = (marks ?? []).filter((m) => m.date === date)
  const markSpans = dayMarks
    .map((m) => markAsLaneable(m))
    .filter((s): s is NonNullable<typeof s> => s !== undefined)
    .filter((s) => !outsideWindow(window, s))
  // The day split by where the people on each block are, which is the division the week
  // draws and for the reasons written there: the rail used to hold the children who had
  // left while the class at Art sat in the track with a hatch on it, so "away" was in both
  // halves and which half a block landed in was decided by how many children it named.
  const inRoom = shows([
    ...day.classBlocks.filter((b) => b.place === 'here'),
    ...day.groupBlocks,
    ...day.ownBlocks.filter((b) => b.place === 'here'),
  ])
  const elsewhere = shows([
    ...day.classBlocks.filter((b) => b.place === 'away'),
    ...day.outBlocks,
    ...day.ownBlocks.filter((b) => b.place === 'away'),
  ])
  const lanes = lanesFor([...inRoom, ...markSpans])
  const drawnMarks = dayMarks.filter((m) => lanes.has(m.recordId))
  // The away track gets its own pass: two children pulled out at the same time are two
  // blocks in one minute there too, and a lane packed across both tracks would give each of
  // them half the width of its own half for nothing.
  const awayLanes = lanesFor(elsewhere)
  // And is drawn only when there is something in it, so a day the class never leaves keeps
  // its whole width for the lessons. Per day here rather than over the week, which is the
  // one place this differs from the week grid: five columns have to line up with each other
  // and one day has only itself to agree with.
  const showsAway = elsewhere.length > 0
  // How big the day's words are, which follows the same room its scale does. See dayText.
  const words = dayText(window)

  // The same gestures the week has, on the one column this view draws.
  //
  // It had none: the day was where a teacher looks at one day closely, and so where they are
  // most likely to want to rearrange it, and it was the one screen where nothing could be
  // swept, moved or stretched. Everything below is the week's own machinery pointed at one
  // slot -- the same hook, the same geometry, the same two overlays -- so the two views
  // cannot drift into meaning different things by the same drag.
  //
  // Drawing included, and drawn into the track it was dragged in: a block dragged out in the
  // away half opens with Where already answered, which is the same rule the week follows.
  // The editor is where the weekdays are ticked, and one column is a perfectly good place to
  // start a block from -- it opens on the day that was drawn on.
  const { drawing, onDrawStart } = useDragBlock(
    pane,
    window,
    ONE_COLUMN,
    (drawn) => {
      if (drawn.kind === 'sweep') {
        onSweep?.(blocksSwept([day], window, drawn))
        return
      }
      if (drawn.held !== undefined) {
        onMoved?.(drawn, drawn.pointerX, drawn.pointerY)
        return
      }
      onDrew?.(drawn, day)
    },
    () => {
      onClearPick?.()
    },
    groupSpan,
  )
  // How far a picked set is being slid, and the ghost for this one column. See the same two
  // in week-grid: while a selection is being moved there is no single ghost, because the set
  // is spread over blocks the pointer never touched.
  const sliding = drawing?.shift
  const ghost = drawing !== undefined && drawing.shift === undefined ? drawing : undefined
  // Where each picked block would land, drawn in the track it lives in.
  // And the block being added, in the half of the day it would be saved into.
  const previewBox =
    preview === undefined ? null : (
      <Ghost
        window={window}
        from={preview.from}
        to={preview.to}
        days={0}
        readout={false}
        pressed={calendar.block.stopAdding}
        onPress={() => {
          onPressPreview?.()
        }}
      />
    )
  const slidGhosts = (blocks: readonly ScheduledBlock[]) =>
    sliding === undefined
      ? null
      : blocks
          .filter((b) => chosen.has(b.blockId, date))
          .map((b) => (
            <Ghost
              key={`slid-${b.blockId}`}
              window={window}
              from={minutesOf(b.start) + sliding}
              to={minutesOf(b.end) + sliding}
              days={0}
              readout={false}
            />
          ))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isToday ? <NowStrip day={day} /> : null}

      {/* What is different about this day is marked from the toolbar. See MarkDayButton. */}

      {emptyWord(day) !== undefined ? (
        <div className="text-muted-foreground flex flex-1 items-start justify-center pt-12 text-sm">
          {emptyWord(day)}
        </div>
      ) : (
        // A column, so the note about records with no time sits under the grid rather than
        <div className="flex min-h-0 flex-1 flex-col">
          {/* No padding down the sides, the grid's own ground under it, and a frame around
              it at a margin from the window.
              The first two are the old rule and still hold: padding inside the scrollport
              showed the page's gray through a strip at each edge, and another along the
              bottom where the scrollbar's room is kept whether or not a scrollbar is there,
              and three gray bars around a white grid read as furniture rather than as the
              nothing they are. A margin outside the scrollport with a frame on it is the
              opposite arrangement -- one object with an edge, not a grid with bars beside
              it -- and is what the month is drawn with too.
              Nothing above it: the toolbar's bottom edge is the line the grid hangs from,
              and a gap under that edge leaves a bar of the page's gray between two
              borders. */}
          <div
            ref={pane}
            // select-none, because everything on this pane is now something a drag means
            // rather than text to copy. Without it a sweep down the day highlighted every
            // block title it passed in the browser's own blue, over the wash that was
            // saying the same thing better. The week and the month have carried it since
            // they had drags of their own.
            className="bg-card border-border mx-2 mb-2 min-h-0 flex-1 overflow-y-auto rounded-md border outline-none select-none"
            // Focusable, and carrying the same keys the week's pane does. A selection made
            // here could be deleted only by going to the week, which is the opposite of what
            // the day is for: it is where a teacher looks at one day closely, and so where
            // they are most likely to take something off it. See the same note on the week.
            tabIndex={0}
            data-calendar-scroller=""
            onKeyDown={onKeyDown}
          >
            {/* What each half of the grid is. The same two words the week heads its columns
                with and the block editor asks for, so the question the layout puts and the
                question the editor puts are recognisably the same one.
                Inside the scrollport rather than above it, so it sits over the tracks it
                names at whatever width they take. */}
            {!showsAway ? null : (
              <div
                className={`text-muted-foreground flex px-0 pt-1 leading-none ${words.small}`}
                aria-hidden
              >
                {/* The width of the hour axis beside it, so the two names sit over the two
                    tracks rather than a column to the left of them. */}
                <span className="w-16 flex-none" />
                <span className="ml-1 min-w-0 flex-[3] truncate">{calendar.tracks.inRoom}</span>
                <span className="ml-1 flex-none" style={{ width: SPINE_W }} />
                <span className="ml-1 min-w-0 flex-[2] truncate">{calendar.tracks.away}</span>
              </div>
            )}
            <div className="flex pt-2">
              <HalfHourAxis window={window} />
              <div
                className="relative ml-1 min-w-0 flex-[3]"
                // Which half of the day this is, as the week marks its own. See TRACK_MARK.
                {...{ [TRACK_MARK]: 'here' }}
                style={{ height: columnHeight(window) }}
                onPointerDown={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  onDrawStart(0, event.clientY - box.top, event)
                }}
              >
                {/* Faint, and under the blocks rather than among them. See hour-lines.tsx
                    for what the full-strength rules did to a block's ground. */}
                <HourLines window={window} />
                {inRoom.map((block) => (
                  <WideBlock
                    key={block.blockId}
                    block={block}
                    date={date}
                    window={window}
                    lane={lanes.get(block.blockId) ?? WHOLE_WIDTH}
                    chosen={chosen.has(block.blockId, date)}
                    sameBlock={chosen.hasAnyOf(block.blockId)}
                    quiet={drawing !== undefined}
                    onPick={(alsoThis) => {
                      onPick(block, day, alsoThis)
                    }}
                  />
                ))}
                {/* Another class's blocks, in the right half of the track -- the same
                    component the week draws them with, drawn in the same order it draws
                    them in.
                    After this class's own, not before. They were full width and underneath
                    here, so a teacher with two nine o'clock classes got two names in the
                    same pixels; the half-width lane fixed the first half of that and the
                    order fixes the rest, because a borrowed block in the right half of an
                    own block that is still painted over it is a block that is not there.
                    On top is also the right way round: this class's own blocks are opaque
                    and these are an outline over them, so nothing of this class is lost
                    under one. See Elsewhere in other-classes.tsx. */}
                {shows(day.elsewhere).map((block) => (
                  <Elsewhere key={block.blockId} block={block} window={window} words={words} />
                ))}
                {/* What happened, in the lanes worked out above. After the lessons and
                    before the now line: a record is what a teacher who turned these on is
                    looking for, and a block over one would hide it. */}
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
                {/* A sweep washes both tracks, because it takes what is in both. One per
                    track rather than one across them: the two are flex siblings with the
                    divider between, and the day has nothing to hang a single box on. */}
                {preview?.place === 'away' ? null : previewBox}
                {drawing?.kind === 'sweep' ? (
                  <Sweep window={window} from={drawing.from} to={drawing.to} />
                ) : null}
                {slidGhosts(inRoom)}
                {ghost === undefined || ghost.kind === 'sweep' || ghost.place !== 'here' ? null : (
                  <Ghost window={window} from={ghost.from} to={ghost.to} days={0} readout={true} />
                )}
                {isToday ? <NowLine window={window} /> : null}
              </div>
              {/* One rail, holding the children who are out of the room and the stretches
                  when nobody is. The week merged the same two tracks for the same reason --
                  they are two halves of one question and cannot collide. See week-grid.

                  The dashed edge marks the lane and nothing fills it. The week's rail is
                  eighty-four pixels wide, where a tint reads as a rail; at twice that and the
                  full height of a day it read as a broken gray panel with one small box in
                  it. The heading above says what the lane is, which is the job the fill was
                  doing badly.

                  With nobody out it narrows to the width of the bands themselves, so a day
                  with no pull-outs spends nothing on saying so. */}
              {/* The divider, and the stretches when nobody is out drawn on it.
                  The two tracks either side are the day's own division, so the line between
                  them is the one place a mark about the whole day can sit without belonging
                  to either half -- and that is what the bands are: a fact about the roster
                  rather than about any block. It goes with the away track for the reason
                  written in week-grid: on a day nobody leaves, a band that runs the whole
                  height marks nothing. */}
              {!showsAway ? null : (
                <div
                  className="border-border relative ml-1 flex-none border-l border-dashed"
                  style={{ height: columnHeight(window), width: SPINE_W }}
                  {...anchor('calendar-here-track')}
                >
                  {/* The same rules as the tracks either side, for the reason the week's
                      divider has them: a band whose top edge cannot be read against an hour
                      is a mark that says when nothing. */}
                  <HourLines window={window} />
                  {day.allInClass
                    .filter((span) => span.to > window.clip.from && span.from < window.clip.to)
                    .map((span) => (
                      <AllInBand
                        key={span.from}
                        span={span}
                        window={window}
                        narrowed={narrowTo !== null && narrowTo !== undefined}
                      />
                    ))}
                </div>
              )}
              {/* Away from this room: the class at Art, lunch, recess, and the children who
                  are pulled out. Drawn only where the day has something in it -- the call
                  the rail it replaces already made about its own width.
                  Narrower than the track beside it rather than equal to it. A day has the
                  width to give both halves room, and the left one holds the lessons: this
                  side is a name, a time and who is on it, and the other is where the day's
                  work is read. */}
              {!showsAway ? null : (
                <div
                  className="relative ml-1 min-w-0 flex-[2]"
                  {...{ [TRACK_MARK]: 'away' }}
                  style={{ height: columnHeight(window) }}
                  onPointerDown={(event) => {
                    const box = event.currentTarget.getBoundingClientRect()
                    // Away, because that is the half of the day it was pressed in.
                    onDrawStart(0, event.clientY - box.top, event, 'away')
                  }}
                  {...anchor('calendar-out-rail')}
                >
                  <HourLines window={window} />
                  {elsewhere.map((block) => (
                    <WideBlock
                      key={block.blockId}
                      block={block}
                      date={date}
                      window={window}
                      lane={awayLanes.get(block.blockId) ?? WHOLE_WIDTH}
                      chosen={chosen.has(block.blockId, date)}
                      sameBlock={chosen.hasAnyOf(block.blockId)}
                      quiet={drawing !== undefined}
                      onPick={(alsoThis) => {
                        onPick(block, day, alsoThis)
                      }}
                    />
                  ))}
                  {preview?.place === 'away' ? previewBox : null}
                  {drawing?.kind === 'sweep' ? (
                    <Sweep window={window} from={drawing.from} to={drawing.to} />
                  ) : null}
                  {slidGhosts(elsewhere)}
                  {ghost === undefined ||
                  ghost.kind === 'sweep' ||
                  ghost.place !== 'away' ? null : (
                    <Ghost
                      window={window}
                      from={ghost.from}
                      to={ghost.to}
                      days={0}
                      readout={true}
                    />
                  )}
                  {isToday ? <NowLine window={window} /> : null}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// What a teacher wants at half past ten: the block they are in, the next one, and who is
// out of the room right now.
function NowStrip({ day }: { day: ScheduledDay }) {
  // Ticking, like the line below it. This sentence names the block a teacher is in, and read
  // once at render it went on naming one that had finished an hour ago. See useNow.
  const now = minutesOf(useNow())
  const blocks = [...day.classBlocks].sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
  const current = blocks.find((b) => minutesOf(b.start) <= now && minutesOf(b.end) > now)
  const next = blocks.find((b) => minutesOf(b.start) > now)
  const outNow = day.outBlocks.filter(
    (b) => minutesOf(b.start) <= now && minutesOf(b.end) > now && b.who.kind === 'theseStudents',
  )
  if (current === undefined && next === undefined && outNow.length === 0) return null

  return (
    <div className="border-border bg-accent/40 flex flex-none flex-wrap items-center gap-x-6 gap-y-1 border-b px-3 py-1.5 text-sm">
      {current === undefined ? null : (
        <span>
          <span className="text-muted-foreground">{calendar.now} </span>
          <strong>{current.title}</strong>
          {calendar.until(formatTimeOfDay(current.end))}
        </span>
      )}
      {next === undefined ? null : (
        <span>
          <span className="text-muted-foreground">{calendar.next} </span>
          {next.title}
          {calendar.at(formatTimeOfDay(next.start))}
        </span>
      )}
      {outNow.length === 0 ? null : (
        <span>
          <span className="text-muted-foreground">{calendar.outOfClass} </span>
          {outNow
            .map((b) =>
              b.who.kind === 'theseStudents'
                ? calendar.backAt(b.who.names.join(', '), formatTimeOfDay(b.end))
                : '',
            )
            .join('; ')}
        </span>
      )}
    </div>
  )
}

// A stretch when nobody is out of the room, down the rail.
//
// Clipped to the hours on show like every other mark on the grid, so a stretch that starts
// before them begins at the edge rather than above it. See boxIn.
function AllInBand({
  span,
  window,
  narrowed,
}: {
  span: Interval
  window: DayWindow
  narrowed: boolean
}) {
  const box = boxIn(window, span.from, span.to)
  return (
    <HoverHint
      hint={[
        narrowed ? calendar.inClass : calendar.allInClass,
        formatDuration(span.to - span.from),
      ]}
    >
      <div
        className="border-primary absolute inset-x-0 rounded-xs border-l-2 bg-[color-mix(in_oklab,var(--color-primary)_13%,transparent)]"
        style={{ top: box.top, height: box.height - 2 }}
      />
    </HoverHint>
  )
}

// Half hours as well as hours, because one day has the room for them and a teacher reading
// a single day is reading it more closely than a week.
function HalfHourAxis({ window }: { window: DayWindow }) {
  const words = dayText(window)
  const rows: number[] = []
  for (let m = Math.ceil(window.from / 30) * 30; m <= window.to; m += 30) rows.push(m)
  return (
    <div className="relative w-16 flex-none" style={{ height: columnHeight(window) }}>
      {rows.map((m) => (
        <div
          key={m}
          className={
            'absolute right-2 tabular-nums ' +
            (m % 60 === 0
              ? `text-foreground ${words.axis}`
              : `text-muted-foreground ${words.small}`)
          }
          // The last one above its line rather than below it, so nothing hangs past the
          // bottom of the day. See labelSitsAbove.
          style={labelSitsAbove(window, m) ? { bottom: 0 } : { top: labelTopOf(window, m) }}
        >
          {formatTimeOfDay(timeOfDayFromMinutes(m))}
        </div>
      ))}
    </div>
  )
}

function WideBlock({
  block,
  date,
  window,
  lane,
  chosen,
  sameBlock,
  quiet,
  onPick,
}: {
  block: ScheduledBlock
  date: CalendarDate
  window: DayWindow
  lane: Lane
  chosen: boolean
  sameBlock: boolean
  // A drag is under way, so this block says nothing on hover. See the same prop on the
  // week's Block, and the reason written beside it.
  quiet: boolean
  onPick: (alsoThis: boolean) => void
}) {
  // Clipped to the hours on show, so a block reaching in from outside them starts at the
  // edge and keeps its name on screen. See boxIn.
  const box = blockBox(window, block)
  const height = box.height
  // The box as it is drawn, two pixels shorter than the span it covers. Every rung is
  // measured against this. See the same pair on the week's Block.
  const drawn = height - 2
  const words = dayText(window)
  const alsoThere = alsoThereOn(block)
  const withoutYou = block.teacher === 'notWithThem'
  const group = block.who.kind === 'theseStudents' && block.place === 'here'
  // A block shorter than a line of its own text prints its name small and tight, which is
  // the alternative to printing it cut in half. See showsFullName.
  const tight = drawn < words.showsFullName
  // Under a line even of the tight name, the block says nothing at all rather than printing
  // it through its own bottom edge. See showsName; the hover holds the words instead.
  const silent = drawn < words.showsName
  return (
    <HoverHint hint={quiet ? undefined : blockHint(block)}>
      <button
        type="button"
        // Which occurrence this box is and what hours it keeps, read off the element by the
        // drag and by the right-click menu. Written here rather than passed down, because the
        // press is handled on the track underneath and the track has nothing else to ask. The
        // week writes exactly the same four.
        data-block-id={block.blockId}
        data-block-date={date}
        data-block-start={minutesOf(block.start)}
        data-block-end={minutesOf(block.end)}
        onClick={(event) => {
          // Shift gathers without opening. See the same handler on the week.
          onPick(event.shiftKey)
        }}
        // The card's ground under every block, with the color over it as an image rather than
        // as the ground itself. See the same note on the week's Block: a tinted background is
        // transparent enough for the hour rules to carry on straight across it.
        className={
          // A group, so the two ends show themselves under the pointer. See the handles below.
          'group bg-card absolute overflow-hidden rounded-xs border px-2 text-left ' +
          (tight ? 'py-0 ' : 'py-1 ') +
          // Two strengths, as the week draws them. See the note on the week's Block.
          (chosen ? 'ring-primary ring-2 ' : sameBlock ? 'ring-primary/30 ring-1 ' : '') +
          // The hatch says the teacher is not with them, and no longer says the class is
          // away: away has a column of its own now. See the same note on the week's Block.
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
          // Later lanes over earlier ones. See the same note on the week's Block.
          ...(lane.index === 0 ? {} : { zIndex: lane.index }),
          ...(group ? {} : { borderLeftColor: block.color ?? 'var(--color-border)' }),
          ...(group || block.color === undefined
            ? {}
            : {
                backgroundImage: `linear-gradient(color-mix(in oklab, ${block.color} 12%, transparent), color-mix(in oklab, ${block.color} 12%, transparent))`,
              }),
        }}
      >
        {/* The words, held to the lane the block started in. The box reaches further when
          something happens during this block -- see spans and the same wrapper on the
          week's Block. */}
        <div style={lane.spans === 1 ? undefined : { width: `${String(100 / lane.spans)}%` }}>
          {/* The name, where there is a line to put it on, and in the document either way.
          See the same pair in week-grid's Block: a button with nothing in it cannot be
          announced or aimed at. */}
          {silent ? (
            <span className="sr-only">{block.title}</span>
          ) : (
            <div
              className={
                'flex items-baseline gap-1 truncate font-medium ' +
                (tight ? `${words.small} leading-none` : words.name)
              }
            >
              {/* The subject's emoji, or the activity's. See week-grid's Block. */}
              {block.symbol === undefined ? null : (
                <span aria-hidden className="flex-none">
                  {block.symbol}
                </span>
              )}
              <span className="truncate">{block.title}</span>
              {/* The same mark the week carries, for the same reason. See week-grid. A day has
              the room for the whole phrase, so it gets it rather than the two characters. */}
              {block.comesRound === undefined ? null : (
                <span className={`text-muted-foreground flex-none font-normal ${words.small}`}>
                  {calendar.comesRound.said(block.comesRound.every, block.comesRound.unit)}
                </span>
              )}
            </div>
          )}
          {/* The hatch, in words, for anyone who cannot see it. See the same span in
          week-grid: outside the name, so that it survives a block too short to print one. */}
          {withoutYou ? <span className="sr-only">{calendar.block.withoutYou}</span> : null}
          {drawn >= words.showsTimes ? (
            <div className={`text-muted-foreground truncate tabular-nums ${words.small}`}>
              {formatTimeOfDay(block.start)}&ndash;{formatTimeOfDay(block.end)}
              {block.note === undefined ? '' : ` · ${block.note}`}
            </div>
          ) : null}
          {drawn >= words.showsNames && block.who.kind === 'theseStudents' ? (
            <div className={`text-muted-foreground truncate ${words.small}`}>
              {block.who.names.join(', ')}
            </div>
          ) : null}
          {/* Who else is there, and whether the teacher is. The same line the week draws and
          said the same way, so the two views do not describe one block differently. See
          alsoThereOn. */}
          {drawn >= words.showsNames && alsoThere !== '' ? (
            <div className={`text-muted-foreground truncate ${words.small}`}>{alsoThere}</div>
          ) : null}
        </div>
        {/* The two ends, to take hold of. The same bands the week draws, to the same depth and
          read the same way -- see grabDepth and the note beside them in week-grid. */}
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

// An aside listing the all-in-class stretches and a heading row naming the three tracks both
// used to sit here. The rail still draws the bands, each with a hover naming the stretch and
// its minutes.
