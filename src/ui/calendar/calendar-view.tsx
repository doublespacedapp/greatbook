import { useEffect, useRef, useState } from 'react'
import { CalendarRange, ChevronLeft, ChevronRight, NotebookPen, Plus } from 'lucide-react'

import { calendar, common } from '@/copy'
import {
  type BehaviorMark,
  type ScheduledBlock,
  type ScheduledDay,
  dayPlanOn,
  forStudent,
  nextMeetingAfter,
} from '@/domain/compute'
import {
  type CalendarDate,
  isWeekend,
  minutesOf,
  mondayOf,
  shiftDays,
  timeOfDayFromMinutes,
  todayLocal,
  weekdayOf,
} from '@/domain/dates'
import type { AssignmentId, StudentId, TimeBlockId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import { isTabOn } from '@/domain/tabs'
import type { PlannedDay } from '@/store'
import {
  ALL,
  actions,
  alsoKeyFor,
  selectPlanForDay,
  selectPlanForWeek,
  selectPlanCoverageOver,
  selectBehaviorMarks,
  selectRoster,
  selectScheduleForDay,
  selectScheduleForWeek,
  selectSections,
} from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { Empty } from '../components/empty'
import { FilterSelect } from '../components/filter-select'
import { Toolbar } from '../components/frames'
import { HoverHint } from '../components/hover-hint'
import { WaySwitch } from '../components/layout-switch'
import { Button } from '../components/ui/button'
import { useCurrentSection } from '../hooks/use-current-section'
import { useUndoToast } from '../hooks/use-undo-toast'
import { formatDate, formatFullDate, formatMonth } from '../lib/format'
import { PrintButton } from '../print/print-button'
import { usePrint } from '../print/use-print'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { BlockPanel, type DayDrop, type PanelState, type Preview, drawnKey } from './block-panel'
import { CalendarPrintSheet } from './calendar-print-sheet'
import { DayHours } from './day-hours'
import {
  MAX_PX_PER_MINUTE,
  PX_PER_MINUTE,
  type Side,
  TODAY_CHIP,
  blocksSwept,
  gridShape,
  hiddenIn,
  windowFor,
} from './calendar-geometry'
import { type Drawing, useDragBlock } from './use-drag-block'
import { useBlockSelection } from './use-block-selection'
import { type DropHow, anyRepeats, planDrop } from './bulk-delete'
import { BlockMenu } from './block-menu'
import { type Moved, type MovedOne, MovedBlock } from './moved-block'
import { useGridShape } from './use-grid-shape'
import { WeekGrid } from './week-grid'
import { DayView } from './day-view'
import { MarkDayButton } from './day-marks'
import { type Run, datesOnShow, schoolDaysIn, weeksOf } from './month-dates'
import { MonthGrid } from './month-grid'
import { OtherClasses } from './other-classes'
import { BehaviorPicker } from './behavior-picker'
import { AssignmentPanelHost } from '../grid/assignment-panel-host'
import { LessonPanel } from './plan/lesson-panel'
import { PlanDay } from './plan/plan-day'
import { PlanMonth } from './plan/plan-month'
import { PlanWeek } from './plan/plan-week'

// When the class meets, what it is doing, and who is out of the room.
//
// Three views of one thing rather than three tabs: a day is where what is happening now is
// read, a week is the schedule itself, and a month is the calendar. The toolbar is built
// once here and handed to whichever is showing, which is the rule the other four tabs
// follow and tests/ui/toolbar-actions.test.tsx holds them to.
export function CalendarView() {
  const section = useCurrentSection()
  // Split in two so that every hook below runs on every render. The class has to be in
  // hand before the week can be asked for, and a guard above a hook is the one arrangement
  // React does not allow.
  if (section === undefined) return null
  return <Calendar section={section} />
}

// How far the week's minute may stretch to fill the pane. The floor is what the app drew
// before it fitted anything, so the smallest display it targets is unchanged.
const WEEK_FIT = { min: PX_PER_MINUTE, max: MAX_PX_PER_MINUTE }

// One empty list rather than a fresh one per render, so the views' props are stable while
// nothing is being drawn and nothing re-renders for the sake of a new [].
const NO_MARKS: readonly BehaviorMark[] = []

// Why the block being drawn lands on a day, if it does: the weekday, its place in the cycle,
// or both. Undefined where it does not land there at all.
//
// Both, rather than one or the other by whether the class runs a rotation. drawsAs reports a
// cycle day and nothing else for a class that has one -- see drawnHere -- so a preview that
// asked it alone drew no block at all for a rotation class with a weekday ticked, while the
// resolver went on happily putting the saved block on every Monday. The screen has to agree
// with what saving will do, and what saving will do is both.
function dayOf(
  day: ScheduledDay,
  preview: { days: readonly number[]; slots: readonly number[]; on: CalendarDate | undefined },
): DayDrop | undefined {
  // A block that does not repeat lands on one date, which is the only thing there is to match
  // it by: it has no weekday and no place in the cycle. See Preview.
  if (preview.on !== undefined) return day.date === preview.on ? {} : undefined
  const weekday = weekdayOf(day.date)
  const onWeekday = preview.days.includes(weekday)
  const slot = day.drawsAs?.kind === 'cycleDay' ? day.drawsAs.slot : undefined
  const onSlot = slot !== undefined && preview.slots.includes(slot)
  if (!onWeekday && !onSlot) return undefined
  return { ...(onWeekday ? { day: weekday } : {}), ...(onSlot ? { slot } : {}) }
}

// The planned day at one date, out of a week already in hand.
//
// A plain find rather than a second selector call: the week the screen is drawing already
// holds it, and asking the store again for a date it has would be a second answer to the
// same question.
function planFor(days: readonly PlannedDay[], date: CalendarDate): PlannedDay | undefined {
  return days.find((d) => d.date === date)
}

// Where a new block starts out: nine to ten, moved inside the hours on show where those do
// not hold it, and shortened only if the hours are narrower than an hour.
function openAt(clip: { from: number; to: number }): { from: number; to: number } {
  const span = Math.min(60, clip.to - clip.from)
  const from = Math.min(Math.max(9 * 60, clip.from), clip.to - span)
  return { from, to: from + span }
}

// The one answer a set agrees on, or undefined where it does not.
function allSame<T>(values: readonly T[]): T | undefined {
  const first = values[0]
  if (first === undefined) return undefined
  return values.every((v) => v === first) ? first : undefined
}

function Calendar({ section }: { section: Section }) {
  const gb = useGradebook()
  const span = usePrefs((p) => p.calendarSpan)
  const setSpan = usePrefs((p) => p.setCalendarSpan)
  // Which of the two readings of the calendar is on show: when the class meets, or what it
  // is doing. Apart from the span, because the two are different questions -- see
  // CalendarMode.
  const mode = usePrefs((p) => p.calendarMode)
  const setMode = usePrefs((p) => p.setCalendarMode)
  // The meeting whose plan is open. Named by the block and the date rather than by a row,
  // because a meeting with nothing written in it has no row yet and is still openable.
  const [openLesson, setOpenLesson] = useState<
    { blockId: TimeBlockId; date: CalendarDate } | undefined
  >(undefined)
  // Whether the assignment editor is open over the plan, for work set at that meeting.
  const [addingWork, setAddingWork] = useState(false)
  // A plan being dragged onto another meeting, and the meeting it is hovering over.
  //
  // Here rather than on a card, because a drag starts on one card and ends on another and
  // neither of them knows about the other.
  const [draggingFrom, setDraggingFrom] = useState<
    { blockId: TimeBlockId; date: CalendarDate } | undefined
  >(undefined)
  const [draggingOver, setDraggingOver] = useState<
    { blockId: TimeBlockId; date: CalendarDate } | undefined
  >(undefined)
  const filters = usePrefs((p) => p.calendarFilters)
  const setFilters = usePrefs((p) => p.setCalendarFilters)
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })
  // Which blocks are picked out, to act on together. Occurrences rather than rows: see
  // useBlockSelection.
  const chosen = useBlockSelection()
  // A block just dropped somewhere new, waiting to be told which of its turns moved.
  const [moved, setMoved] = useState<Moved | null>(null)
  const commit = useCommit()
  const undoToast = useUndoToast()
  // The run of dates the month has dragged across, which is how winter break is entered in
  // one gesture rather than fourteen. Held here because the button that acts on it is in this
  // toolbar; the month keeps the gesture itself. See MarkDayButton.
  const [picked, setPicked] = useState<Run | undefined>(undefined)
  // Which edge the editor opened against, settled once at the moment it opened.
  //
  // Settled, rather than worked out from whatever block is open: a block that repeats is on
  // the week five times, so a side read off the block's day flipped every time the teacher
  // pressed a different copy of the same block -- and since the week scrolls to the covered
  // edge, each flip slid the whole week the other way. Pressing your way along a row of
  // Math blocks should not make the calendar bounce.
  //
  // While the panel is open nothing can be pressed underneath it, so keeping the side is
  // always safe: the thing the teacher just pressed is on the visible side by construction.
  const [panelSide, setPanelSide] = useState<Side>('right')

  // When the editor opens, the week moves so that the day being edited is in the part of the
  // pane the editor does not cover.
  //
  // Leaving it to the teacher did not work: the sideways scrollbar is at the foot of the
  // pane, under the panel, and a wheel over the week scrolls it downwards. Friday was
  // reachable in principle and unreachable in practice.
  //
  // Away from the panel, which is the opposite of the first thing tried. The uncovered part
  // of the pane is on the far side from the panel, so the week has to be pushed that way:
  // with the panel on the left the week sits at its far end, where Friday is, and with the
  // panel on the right it sits at the start, where Monday is. Pushed towards the panel
  // instead, the editor for Friday opened and scrolled Friday off the other edge.
  // Whether the rail actually has something on it.
  //
  // Not simply "a lesson is chosen", because only the week opens a lesson on the rail. The
  // day writes the plan into the page, so a chosen meeting there is a row being typed in;
  // the month names no meeting at all, and a panel left over from the week would sit on top
  // of a grid that has no way to have asked for it. The exception is the assignment editor,
  // which is a panel wherever it was opened from.
  const lessonPanelOpen = openLesson !== undefined && (addingWork || span === 'week')
  const covered = panel.kind !== 'closed' || lessonPanelOpen ? panelSide : undefined
  // Only when the panel opens, shuts or changes side. The effect also runs again when this
  // tab comes back onto the screen after a visit to another, and moving the week then
  // would lose the place the teacher left it at.
  const coveredWas = useRef<Side | 'unset' | undefined>('unset')
  useEffect(() => {
    const el = pane.current
    if (el === null) return
    if (coveredWas.current === covered) return
    coveredWas.current = covered
    el.scrollLeft = covered === 'left' ? el.scrollWidth : 0
  }, [covered])

  // Today unless the teacher has stepped off it. Settled here rather than stored, so a
  // preference written in September does not open in September six months later.
  const on = filters.on ?? todayLocal()
  const weekStart = mondayOf(on)
  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  // The teacher's other classes, and the ones they asked to see behind this week. Narrowed
  // to classes that still exist, because a preference outlives the class it names.
  const others = selectSections(gb).filter((s) => s.id !== section.id)
  const alsoSections = filters.alsoSections.filter((id) => others.some((s) => s.id === id))
  const days = selectScheduleForWeek(gb, section.id, weekStart, alsoKeyFor(alsoSections))
  // Narrowed here rather than memoized: selectScheduleForWeek already caches the five
  // resolved days by gradebook version, and filtering two short lists per day is not work
  // worth remembering.
  const narrowTo = filters.studentId
  // The hours this class's grid is drawn on, where the teacher has said. All three spans
  // read the same answer, so a bar on the month and a column on the week stand over the
  // same day.
  const hours = usePrefs((p) => p.calendarHours)[section.id]
  const setSectionHours = usePrefs((p) => p.setCalendarHours)
  // Either end, or neither. An end the teacher left empty is undefined here and takes the
  // default; see windowFor.
  const setHours =
    hours === undefined
      ? undefined
      : {
          ...(hours.from === undefined ? {} : { from: minutesOf(hours.from) }),
          ...(hours.to === undefined ? {} : { to: minutesOf(hours.to) }),
        }
  const shown = narrowTo === null ? days : days.map((d) => forStudent(d, narrowTo))
  // The week's pane, and how tall a minute is drawn in it.
  //
  // Here rather than inside the grid, because two things read this and they have to agree.
  // The grid turns minutes into pixels and the drag turns a pointer back into minutes; while
  // the grid fitted its own scale to its pane and the drag was handed the unfitted window,
  // the two disagreed on every display with room to spare -- a press at eleven o'clock drew
  // a box an hour and a half down the column, because the pointer was read at the floor
  // scale and the box was drawn at the fitted one. 1366 by 768 was the one size where they
  // matched, which is why it went unnoticed and why the check for it in
  // scripts/schedule-drag-walk.mjs resizes the window.
  const pane = useRef<HTMLDivElement>(null)
  // The scale is fitted to the hours the class would have had, and the chosen hours are then
  // drawn at that scale.
  //
  // Fitting the chosen hours instead made the control a magnifier: a teacher who took two
  // empty hours off the bottom got the same grid back with every block two hours taller,
  // which is not what "show me these hours" means. Cropped, an hour is the same height
  // whatever the hours are, and taking hours off takes height off the grid.
  const shape = useGridShape(pane, shown, setHours, WEEK_FIT)
  // What the chosen hours are leaving out, counted over the dates the span actually draws.
  //
  // Not over the week: the tab holds the week's five days whatever the span is, so counting
  // those was right in one span out of three. In the month it read 0 while a block on another
  // week sat outside the hours, undrawn and unreachable -- which is the one state the badge
  // exists to prevent. In the day it counted blocks that day does not have.
  //
  // Resolved and narrowed the same way the grid is, and measured against a window built from
  // these same days: an end the teacher left unset takes the default, and the default follows
  // whichever blocks are in view, so a clip borrowed from the week would answer for the month
  // with the week's edges.
  const counted = datesOnShow(
    span,
    on,
    days.map((d) => d.date),
  ).map((date) => {
    const day = selectScheduleForDay(gb, section.id, date, alsoKeyFor(alsoSections))
    return narrowTo === null ? day : forStudent(day, narrowTo)
  })
  const hidden =
    setHours === undefined ? 0 : hiddenIn(counted, gridShape(windowFor(counted), setHours))
  const window = shape

  // What happened on the dates in view, where the teacher has asked for it and the class
  // keeps a behavior log at all.
  //
  // Both conditions read here rather than in each view, so the three cannot disagree about
  // when a mark is drawn. The tab being off is the stronger of the two: the preference is one
  // answer for every class, and a class with no Behaviors tab must show nothing whatever the
  // teacher last pressed on another one.
  //
  // Narrowed by the same student the rest of the toolbar narrows by, so the two controls
  // compose: a teacher reading one child's week gets that child's records and no others.
  const logsBehaviors = isTabOn(section, 'behaviors')
  const wantsBehaviors = usePrefs((p) => p.calendarBehaviors)
  const setWantsBehaviors = usePrefs((p) => p.setCalendarBehaviors)
  const setOpenAt = usePrefs((p) => p.setBehaviorsOpenAt)
  const setView = usePrefs((p) => p.setView)
  const datesShown = datesOnShow(
    span,
    on,
    shown.map((d) => d.date),
  )
  const everyMark =
    logsBehaviors && wantsBehaviors.length > 0
      ? selectBehaviorMarks(gb, section.id, datesShown, narrowTo)
      : NO_MARKS
  // Narrowed by kind after the span, not inside the selector: the selector's answer is the
  // expensive one and it is the same whichever kind is chosen, so flipping between
  // Interfering and Desired re-filters a list rather than walking the book again.
  //
  // A record of both kinds is kept by either, the way the log's own filters keep a record
  // that holds the name anywhere in its list. Ticked to Interfering alone it draws only the
  // interfering triangle, because what a teacher asked for is the interfering half -- so a
  // mark carries the kinds that were asked for rather than the kinds it holds.
  //
  // Both kinds ticked is every mark as it stands, which is the pass this skips.
  const marks =
    wantsBehaviors.length === 0
      ? NO_MARKS
      : wantsBehaviors.length > 1
        ? everyMark
        : everyMark
            .filter((m) => m.kinds.some((kind) => wantsBehaviors.includes(kind)))
            .map((m) => ({ ...m, kinds: m.kinds.filter((k) => wantsBehaviors.includes(k)) }))

  // A record is edited in Behaviors and nowhere else. This tab knows where it happened; that
  // tab holds the form with the student, the date, the antecedents and the note in it, and a
  // second editor for one record would be two places it could be changed from.
  //
  // The handoff goes through the prefs store because the two tabs never meet: the shell
  // shows one at a time, and Behaviors may not have been opened yet. Cleared by Behaviors
  // once it has opened on it -- see
  // behaviorsOpenAt.
  const openInBehaviors = (mark: BehaviorMark) => {
    setOpenAt({ studentId: mark.studentId, date: mark.date, recordId: mark.recordId })
    setView('behaviors')
  }
  // Each column by its place in the week, and a column no block can be drawn on by -1.
  // The drag deals in positions; what a position means is the resolver's answer, read out
  // of drawsAs below.
  const slots = shown.map((d, i) => (d.source.kind === 'usual' && d.drawsAs !== undefined ? i : -1))

  // The block being drawn, left on the week while the editor is open.
  //
  // Held here rather than in the panel because the week is what draws it, and worked out
  // against the same `drawsAs` the drag uses: what the panel reports is a set of weekdays and
  // a set of cycle days, and which columns of this week those are is the resolver's answer.
  // That is what makes ticking Wednesday put a second copy of the drag on Wednesday rather
  // than on whatever the third column happens to be in a week with a day off in it.
  const [preview, setPreview] = useState<Preview | undefined>(undefined)
  // The panel's report only counts while it is about the drag the tab is holding. A render
  // behind, it describes the drag before last, and drawing that is the previous selection
  // flashing up in the middle of making a new one. See Preview.
  const caughtUp =
    preview !== undefined && panel.kind !== 'closed' && preview.key === drawnKey(panel)
  const previewOn =
    preview === undefined || !caughtUp
      ? []
      : shown.flatMap((d, i) => (dayOf(d, preview) === undefined ? [] : [i]))
  // The same answer for the one day the day view draws, which is a yes or a no rather than a
  // list of columns. Worked out here because dayOf is here, and because the day view should
  // not have to know how a block being added decides which days it lands on.
  const dayPreview = (() => {
    const onDay = shown.find((d) => d.date === on)
    if (preview === undefined || !caughtUp || onDay === undefined) return undefined
    if (dayOf(onDay, preview) === undefined) return undefined
    return { from: preview.from, to: preview.to, place: preview.place }
  })()

  // Opening the editor, from a press on a block, a drag, or the toolbar.
  //
  // `from` is the day pressed. Monday to Wednesday put the panel on the right and Thursday
  // and Friday on the left, so the column being edited stays beside the boxes that change
  // it rather than under them. Nothing to go on -- a block added from the toolbar -- opens
  // on the right, where every other panel in the app is.
  //
  // Only in the week, which is the only view with columns to cover. A day is one wide column
  // that the panel cannot hide, so the day being edited has nothing to do with which edge is
  // better and the panel belongs where every other panel in the app is: on the right. It
  // used to flip on Thursdays and Fridays here too, which meant the editor jumped from one
  // side of the screen to the other as a teacher stepped through the week a day at a time.
  const openPanel = (next: Exclude<PanelState, { kind: 'closed' }>, from?: CalendarDate) => {
    if (panel.kind === 'closed') {
      const covers = span === 'week' && from !== undefined && weekdayOf(from) >= 4
      setPanelSide(covers ? 'left' : 'right')
    }
    setPanel(next)
  }

  // Moving a plan by dropping it on the meeting it is moving to. The card that was picked
  // up is emptied and the one it lands on takes its writing -- see movePlanTo, which says
  // why it replaces rather than merges.
  const planDrag = {
    from: draggingFrom,
    over: draggingOver,
    onStart: (blockId: TimeBlockId, date: CalendarDate) => {
      setDraggingFrom({ blockId, date })
    },
    onOver: (blockId: TimeBlockId, date: CalendarDate) => {
      setDraggingOver({ blockId, date })
    },
    onDrop: (blockId: TimeBlockId, date: CalendarDate) => {
      const from = draggingFrom
      setDraggingFrom(undefined)
      setDraggingOver(undefined)
      if (from === undefined) return
      commit((d, at) => {
        actions.movePlanTo(
          d,
          section.id,
          { timeBlockId: from.blockId, date: from.date },
          { timeBlockId: blockId, date },
          at,
        )
      })
      // The panel followed the card it was about, which has just been emptied. Moved to
      // where the writing went, so a teacher who drags an open lesson keeps reading it.
      if (openLesson !== undefined) setOpenLesson({ blockId, date })
    },
  }

  // Pressing a lesson. The same rule the block editor's opener keeps, and for the same
  // reason: the side is settled once, when the panel opens, so pressing along a row of
  // cards does not flip the panel from edge to edge and slide the week with it.
  const openLessonOn = (blockId: TimeBlockId, date: CalendarDate) => {
    if (openLesson === undefined) {
      setPanelSide(span === 'week' && weekdayOf(date) >= 4 ? 'left' : 'right')
    }
    setOpenLesson({ blockId, date })
  }

  // Setting work from a row of the day, which has no panel of its own to open it from. The
  // meeting has to be said first, because the editor is filled in from it.
  const addWorkAt = (blockId: TimeBlockId, date: CalendarDate) => {
    setOpenLesson({ blockId, date })
    setAddingWork(true)
  }

  // Pressing a block. The one already open closes the editor again.
  //
  // A block on the week reads as selected while its editor is open -- it is drawn with a ring
  // round it -- and a thing that can be selected should be deselectable by the gesture that
  // selected it. Without it the only way back was the X in the corner of the panel or Cancel
  // at the foot of it, neither of which is where the teacher's pointer is.
  //
  // The block, whichever of its days was pressed. A block that repeats is drawn on the week
  // five times and all five are ringed while it is open, so all five are the selected thing
  // and pressing any of them puts it away. Matched on the date as well, it was the one copy
  // that closed and the other four that moved the editor to another day -- one box on the
  // screen behaving differently from four identical ones beside it.
  //
  // Which day the editor is about still matters, because it is what "just this one" means
  // when a block is taken off. That is now reached by pressing Wednesday again after the
  // press that closed it, rather than by a gesture that deselects on one box and not another.
  // Shift adds the block to the selection and opens nothing; a plain press makes it the
  // selection and opens it, which is what pressing a block has always done.
  const pickBlock = (block: ScheduledBlock, day: ScheduledDay, alsoThis = false) => {
    if (alsoThis) {
      chosen.toggle({ blockId: block.blockId, date: day.date })
      return
    }
    chosen.only({ blockId: block.blockId, date: day.date })
    if (panel.kind === 'block' && panel.blockId === block.blockId) {
      setPanel({ kind: 'closed' })
      return
    }
    openPanel({ kind: 'block', blockId: block.blockId, date: day.date }, day.date)
  }

  // The outermost ends of the selection, when a drag on one of its blocks is going to carry
  // all of them. Undefined for a block that is not picked, and for a selection of one --
  // there is nothing to keep together, and the block's own clamp is the better one.
  const groupSpan = (blockId: string, date: string): { from: number; to: number } | undefined => {
    if (chosen.size < 2) return undefined
    if (!chosen.has(blockId as TimeBlockId, date as CalendarDate)) return undefined
    let from: number | undefined
    let to: number | undefined
    for (const one of chosen.all) {
      const row = gb.timeBlocks[one.blockId]
      if (row === undefined) continue
      from = Math.min(from ?? Infinity, minutesOf(row.start))
      to = Math.max(to ?? -Infinity, minutesOf(row.end))
    }
    return from === undefined || to === undefined ? undefined : { from, to }
  }

  // What a drag on a block leaves to settle: where each of them is going, and the question
  // of which turns went with it.
  //
  // One block or the whole selection, by whether the drag carried a shift -- and the same
  // path either way, because "which of its turns" is the same question over one block as
  // over five and a second route to it would be a second chance to answer it differently.
  const blocksMoved = (drawn: Drawing, x: number, y: number) => {
    const held = drawn.held
    if (held === undefined) return
    const shift = drawn.shift
    // Nothing actually moved, so there is nothing to ask and nothing to write.
    if (shift === 0) return
    if (shift === undefined && drawn.from === held.start && drawn.to === held.end) return
    const moves: MovedOne[] =
      shift === undefined
        ? [
            {
              blockId: held.id as TimeBlockId,
              date: held.date as CalendarDate,
              times: {
                start: timeOfDayFromMinutes(drawn.from),
                end: timeOfDayFromMinutes(drawn.to),
              },
            },
          ]
        : // Each of them by the same shift, off its own hours. Off the row rather than off
          // anything the drag carried: the drag knows about one block, and the rest of the
          // set is wherever the schedule says it is.
          chosen.all.flatMap((one) => {
            const row = gb.timeBlocks[one.blockId]
            if (row === undefined) return []
            return [
              {
                blockId: one.blockId,
                date: one.date,
                times: {
                  start: timeOfDayFromMinutes(minutesOf(row.start) + shift),
                  end: timeOfDayFromMinutes(minutesOf(row.end) + shift),
                },
              },
            ]
          })
    if (moves.length === 0) return
    // Nothing in the set repeats, so there are no turns to choose between.
    if (!moves.some((one) => gb.timeBlocks[one.blockId]?.when.repeats.kind !== 'once')) {
      commit((d, at) => {
        for (const one of moves) actions.updateBlock(d, one.blockId, one.times, at)
      })
      return
    }
    setMoved({ moves, x, y })
  }

  const { drawing, onDrawStart } = useDragBlock(
    pane,
    window,
    slots,
    (drawn) => {
      if (drawn.kind === 'sweep') {
        chosen.replaceAll(blocksSwept(shown, window, drawn))
        return
      }
      // Blocks moved or stretched. Their new hours are settled; which of their turns those
      // reach is not, so a repeating block is asked the same rows saving one asks.
      if (drawn.held !== undefined) {
        blocksMoved(drawn, drawn.pointerX, drawn.pointerY)
        return
      }
      openPanel(
        {
          kind: 'new',
          drawsAs: drawn.slots.filter((s) => s >= 0).map((s) => shown[s]?.drawsAs),
          crossed: drawn.slots.filter((s) => s >= 0),
          from: drawn.from,
          to: drawn.to,
          // Which half of the column it was drawn in, so a block drawn in the away track
          // opens with Where already answered. See Drawing.
          place: drawn.place,
          on: shown[drawn.slots[0] ?? -1]?.date ?? on,
        },
        // The day the drag started on, which is the one the teacher is looking at.
        shown[drawn.slots[0] ?? -1]?.date,
      )
    },
    // A press on empty grid that went nowhere. It used to make a five-minute block; it puts
    // the selection down instead, which is the one thing a click on nothing should mean.
    () => {
      chosen.clear()
    },
    groupSpan,
  )

  // Whether the delete popover is showing, and where it was asked from: the point of a
  // right-click, or null for the Delete key, which has no point on the screen. Held here
  // rather than inside the bar so the two open the same one question.
  const [askedAt, setAskedAt] = useState<{ x: number; y: number } | null>(null)
  const stopAsking = () => {
    setAskedAt(null)
  }

  // Where on the screen a picked block is, for the question the Delete key asks.
  //
  // A key press has no point of its own, and the menu used to open from a bar over the week
  // -- which put the question in the one place the teacher was not looking, and pushed the
  // grid down to do it. Asked on the block instead: the highest of them, so a sweep down a
  // day is answered at the top of that day rather than wherever the selection happens to
  // end. Read off the elements because that is where the answer is; the selection knows
  // dates and ids and nothing about pixels.
  const whereChosenIs = (): { x: number; y: number } | null => {
    let best: { x: number; y: number } | null = null
    for (const one of chosen.all) {
      const el = document.querySelector(
        `[data-block-id="${one.blockId}"][data-block-date="${one.date}"]`,
      )
      if (el === null) continue
      const box = el.getBoundingClientRect()
      const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      if (best === null || point.y < best.y) best = point
    }
    return best
  }
  // Whether the selection holds anything that repeats, which is the only reason to ask.
  const asksWhich = anyRepeats(gb, chosen.all)

  // Taking the selection off, one commit so one press of undo puts the whole sweep back.
  //
  // The steps are planned before anything is written -- see planDrop -- because three of the
  // four answers are about the row rather than the date, and a selection can hold two dates
  // of one row.
  const dropChosen = (how: DropHow) => {
    const steps = planDrop(chosen.all, how)
    const blocks = chosen.size
    commit((d, at) => {
      for (const step of steps) {
        if (step.kind === 'whole') actions.removeBlock(d, step.blockId, at)
        else actions.dropOccurrence(d, step.blockId, step.date, step.how, at)
      }
    })
    chosen.clear()
    stopAsking()
    setPanel({ kind: 'closed' })
    undoToast(calendar.panel.droppedChosen(blocks))
  }

  // A right-click on a block, anywhere in the calendar.
  //
  // Handled once over all three views rather than on each kind of block, the way the press
  // is: the block writes which occurrence it is onto its own element and this reads it off,
  // so the week's boxes and the day's wide ones need nothing but the two attributes. A
  // right-click anywhere else is left to the browser, which is what a teacher expects of the
  // empty parts of a page.
  //
  // It picks the block first where the block was not already picked. Right-clicking one
  // thing and having the menu act on a selection somewhere else is how a teacher deletes a
  // week they meant to keep; right-clicking inside a sweep they just made keeps the sweep,
  // which is the other half of the same expectation.
  const onBlockMenu = (event: React.MouseEvent) => {
    const box = (event.target as HTMLElement).closest('[data-block-id]')
    const blockId = box?.getAttribute('data-block-id')
    const date = box?.getAttribute('data-block-date')
    if (blockId === null || blockId === undefined || date === null || date === undefined) return
    event.preventDefault()
    if (!chosen.has(blockId as TimeBlockId, date as CalendarDate)) {
      chosen.only({ blockId: blockId as TimeBlockId, date: date as CalendarDate })
    }
    setAskedAt({ x: event.clientX, y: event.clientY })
  }

  // What the keys over the grid mean. Only two, and both about the selection.
  //
  // On the pane rather than on the window, unlike the month's Escape: this one must not fire
  // while a teacher is typing in the editor beside it, and a handler on the element that has
  // focus is the arrangement that cannot.
  const onGridKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (chosen.size === 0) return
      chosen.clear()
      stopAsking()
      event.preventDefault()
      return
    }
    if (event.key !== 'Delete' && event.key !== 'Backspace') return
    if (chosen.size === 0) return
    event.preventDefault()
    // Straight through where there is nothing to ask. Four answers to a question with one
    // meaning would be four doors into one room, and the undo toast is the way back.
    if (!asksWhich) {
      dropChosen('skipIt')
      return
    }
    setAskedAt(whereChosenIs())
  }

  // The arrows either side of the date. A week at a time, four weeks at a time, or a day --
  // and a day steps over the weekend rather than onto it.
  //
  // Friday's arrow used to land on Saturday, which is a day this class cannot meet on and a
  // day the view has nothing to draw. Getting from Friday to Monday was three presses, two
  // of them on screens that said only that it was the weekend. Nothing is unreachable by it:
  // a Saturday is not a school day in any of the three views, and the month no longer draws
  // one at all.
  const step = (by: number) => {
    // A run of dates belongs to the month it was dragged on. Left behind, it went on being
    // the thing the mark button acted on while no cell on screen was ringed -- and on the
    // month after next, schoolDaysIn found none of its dates and the button quietly fell
    // back to the date at the centre of the view.
    setPicked(undefined)
    if (span !== 'day') {
      setFilters({ on: shiftDays(on, span === 'month' ? by * 28 : by * 7) })
      return
    }
    let next = shiftDays(on, by)
    while (isWeekend(next)) next = shiftDays(next, by)
    setFilters({ on: next })
  }

  // Pressing another class's block used to switch to that class. It does nothing now: a
  // teacher who has turned other classes on is reading their own day with the rest of their
  // timetable behind it, and a press that swapped the whole app away threw that away --
  // reachable by mis-aiming at a block they only meant to look at. The class picker in the
  // top bar is the way between classes. See Elsewhere.

  // Which of the two readings of the calendar is on show, as the same switch the four data
  // tabs put at the start of their toolbars.
  //
  // Pictures rather than words, which is what that switch is everywhere else: a run of
  // stretched time against a page being written on is as pictorial as a spreadsheet against
  // a list, and the name is on the hover and on the label either way. It also keeps the two
  // switches in this bar from reading as one strip of five words -- this one is glyphs and
  // leads the row, the span switch is words and follows the date.
  //
  // First of everything, before the date. The mode decides what the date is a date *of*,
  // so it is the outermost question on the bar.
  const modeSwitcher = (
    <WaySwitch
      value={mode}
      onChange={setMode}
      label={calendar.mode.label}
      tourAnchor="calendar-mode-switch"
      choices={[
        { value: 'schedule', text: calendar.mode.schedule, icon: <CalendarRange /> },
        { value: 'plan', text: calendar.mode.plan, icon: <NotebookPen /> },
      ]}
    />
  )

  // Built once and handed on, so the three views cannot drift apart the way the list and
  // the grid had on another tab.
  const switcher = (
    <WaySwitch
      value={span}
      onChange={setSpan}
      label={calendar.span.label}
      tourAnchor="calendar-span-switch"
      choices={[
        { value: 'day', text: calendar.span.day },
        { value: 'week', text: calendar.span.week },
        { value: 'month', text: calendar.span.month },
      ]}
    />
  )

  // What the month's buttons act on, and what they say they act on.
  //
  // A run in the month where one has been dragged, and otherwise the single date on show.
  // The month names a count and the day names its date: a weekday name over a whole month
  // says nothing about which of its four Mondays is meant.
  const run = span === 'month' ? schoolDaysIn(picked) : []
  const markDates = run.length === 0 ? [on] : run
  // The day a new block starts from. The same answer the mark button takes, for the same
  // reason: in the month the date a teacher chose is the one they dragged, and `on` is
  // only where the view happens to be anchored -- paging moves it four weeks at a time,
  // so it can be off the month on screen altogether.
  const seedOn = markDates[0] ?? on
  // Read for the seed date rather than found in `days`, which holds one week: a date
  // picked anywhere else in the month is not in it, and the lookup returned undefined so
  // the panel opened with no weekday or cycle turn ticked.
  const seedDay = selectScheduleForDay(gb, section.id, seedOn, alsoKeyFor(alsoSections))

  const addButton = (
    <Button
      size="sm"
      onClick={() => {
        // The resolver answers for the date even where the class has nothing on it yet,
        // which is the day a teacher presses this on most often: their first block.
        openPanel({
          kind: 'new',
          drawsAs: [seedDay.drawsAs],
          crossed: [],
          // Nine to ten where the hours allow it, and held inside them where they do not.
          //
          // The same rule the drag obeys, and for the same reason: a block saved outside the
          // chosen hours is drawn on no span, and the grid is the only way back to it. Nine
          // o'clock was hardcoded, so pressing this with hours of 10:00 to 14:00 made a block
          // that vanished as the panel closed. See minutesAt.
          ...openAt(shape.clip),
          on: seedOn,
        })
      }}
      {...anchor('calendar-add')}
    >
      <Plus />
      {calendar.add}
    </Button>
  )

  // What Plan reads. Asked for whichever mode is showing, because the memo makes it cheap
  // and a hook cannot be called conditionally.
  const planWeek = selectPlanForWeek(gb, section.id, weekStart)
  const planDay = selectPlanForDay(gb, section.id, on)
  const monthWeeks = weeksOf(on)
  const monthDates = monthWeeks.flat()
  // A count per date rather than the meetings themselves, which is all the month draws.
  const planCoverage = selectPlanCoverageOver(
    gb,
    section.id,
    monthDates[0] ?? on,
    monthDates[monthDates.length - 1] ?? on,
  )

  // The meeting the rail is about, resolved against what is on screen.
  //
  // Undefined once that meeting leaves the view, which happens two ways and takes the rail
  // with it for both. The block can stop falling on the date, if a teacher edits its days
  // out from under an open plan. And the view can move: stepping a day forward while a plan
  // is open would otherwise leave a panel about Monday sitting beside Saturday.
  //
  // Resolved only where the rail is actually open, so this is the one gate the panel has
  // rather than a second opinion beside lessonPanelOpen. The month never resolves: its
  // cells count a date rather than opening a meeting, and the meeting a dot names is opened
  // on the day it belongs to.
  const openPlanned =
    openLesson === undefined || !lessonPanelOpen
      ? undefined
      : (span === 'day'
          ? openLesson.date === on
            ? planDay
            : undefined
          : planFor(planWeek, openLesson.date)
        )?.blocks.find((b) => b.block.blockId === openLesson.blockId)

  const nothingYet = days.every((d) => d.source.kind === 'nothingSetUp')

  // Named off the dates being marked, not off the date at the centre of the view. Reading
  // `on` here meant a single cell dragged in the month was marked correctly and labelled
  // "Mark <whatever date the month was anchored to>".
  const markLabel =
    markDates.length > 1
      ? calendar.month.markChosen(markDates.length)
      : calendar.markDay(formatDate(markDates[0] ?? on))
  // What the marked dates already say, where they all say the same thing. A run that
  // disagrees shows no switch pressed and an empty note rather than the first day's answer
  // standing for the rest, which would make a drag across a marked day look as though it
  // had already been marked.
  const plans = markDates.map((date) => dayPlanOn(gb, section.id, date))
  const markShape = allSame(plans.map((p) => p?.shape.kind ?? 'asUsual'))
  const markNote = allSame(plans.map((p) => p?.note ?? '')) ?? ''

  // Escape drops the run, which is what the bar's Cancel button used to be for. On the
  // window rather than on the grid: the gesture that builds a run is a drag, and where it
  // leaves the focus afterwards is not something a keyboard handler on a cell can rely on.
  useEffect(() => {
    if (picked === undefined) return
    const drop = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(undefined)
    }
    globalThis.addEventListener('keydown', drop)
    return () => {
      globalThis.removeEventListener('keydown', drop)
    }
  }, [picked])

  // What the rotation calls the day on show, read off the resolved week where the date is in
  // it and asked for on its own where it is not -- a day stepped to over a weekend is outside
  // the Monday-to-Friday week this view holds.
  const onShow = days.find((d) => d.date === on) ?? selectScheduleForDay(gb, section.id, on, '')
  const cycleToday = onShow.source.kind === 'usual' ? onShow.source.cycleName : ''

  // The week or the month on paper, whichever reading is showing. The day is not printed:
  // see the plan's deferred items. See usePrint for the sheet's life.
  const { printing, print } = usePrint()
  // What the week and the month are called, in the toolbar and at the head of the sheet.
  const spanHeading =
    span === 'month'
      ? formatMonth(on)
      : `${formatDate(weekStart)}–${formatDate(shown[shown.length - 1]?.date ?? on, true)}`

  return (
    // print-flow: see the print block in index.css. Every box between the page and the
    // sheet has to give up its screen-shaped height.
    <div className="print-flow relative flex min-h-0 min-w-0 flex-1">
      <div className="print-flow flex min-h-0 min-w-0 flex-1 flex-col">
        <Toolbar className="print:hidden">
          {modeSwitcher}
          <div className="flex items-center gap-1">
            <HoverHint hint={calendar.back[span]}>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={calendar.back[span]}
                onClick={() => {
                  step(-1)
                }}
              >
                <ChevronLeft />
              </Button>
            </HoverHint>
            {/* The date, and on a day what the rotation calls it. The week and the month put
                the cycle day on each column and each cell; the day has one of each, so the
                only place it can go is here -- and a teacher on an A-G cycle reading a single
                day needs it most, because there is no row of neighbours to read it off. */}
            {/* Today's date in a chip, as the month marks its own today and the week now
                marks its column. The day has one date and it is here, so this is the only
                place the mark can go -- and a teacher who has stepped four days forward and
                back again needs to be told which of those they are on. */}
            <span className="min-w-44 text-center text-sm font-semibold">
              <span className={span === 'day' && on === todayLocal() ? TODAY_CHIP : undefined}>
                {span === 'day'
                  ? cycleToday === ''
                    ? formatFullDate(on)
                    : `${formatFullDate(on)} · ${cycleToday}`
                  : spanHeading}
              </span>
            </span>
            <HoverHint hint={calendar.forward[span]}>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={calendar.forward[span]}
                onClick={() => {
                  step(1)
                }}
              >
                <ChevronRight />
              </Button>
            </HoverHint>
          </div>
          {switcher}
          {/* Which hours the grid draws, before the two controls that change which blocks
              are on it: the hours are the shape of the grid itself.

              Absent in Plan, with the three controls after it, and all four for one reason:
              none of them says anything about what the class is doing. The hours shape a
              grid drawn to scale and Plan draws a table; the student filter and the behavior
              picker narrow who and what happened; the other classes are a layer behind a
              timetable. A control that cannot act on what is on screen is worse than a
              control that is not there. */}
          {mode === 'plan' ? null : (
            <>
              <DayHours
                hours={hours}
                // The hours in force, not the padded extent of the grid: padding rules empty
                // hours past the teacher's end to fill the page, and a button that read them
                // back would say 3:00 to someone who typed 2:00.
                shown={shape.clip}
                hidden={hidden}
                onChange={(next) => {
                  setSectionHours(section.id, next)
                }}
              />
              <FilterSelect
                label={calendar.student}
                value={filters.studentId ?? ALL}
                onChange={(value) => {
                  setFilters({ studentId: value === ALL ? null : (value as StudentId) })
                }}
                options={[
                  { value: ALL, label: calendar.everyStudent },
                  ...roster.map((r) => ({
                    value: r.student.id,
                    label: `${r.student.firstName} ${r.student.lastName}`.trim(),
                  })),
                ]}
              />
              {/* After the student picker, because the two narrow the same marks and a teacher
              reads the row left to right: whose, then which. Absent for a class that keeps
              no behavior log -- see BehaviorPicker. */}
              {logsBehaviors ? (
                <BehaviorPicker value={wantsBehaviors} onChange={setWantsBehaviors} />
              ) : null}
              <OtherClasses
                others={others}
                chosen={alsoSections}
                onChange={(alsoSections) => {
                  setFilters({ alsoSections })
                }}
              />
            </>
          )}
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFilters({ on: null })
            }}
          >
            {calendar.today}
          </Button>
          {/* The week and the month print; the day does not yet. */}
          {span !== 'day' && <PrintButton printing={printing} onPrint={print} />}
          {/* What is different about a day, from the toolbar. Not in the week, which opens
              the same controls behind each day's own heading -- a better place for them than
              a button up here could be, because the heading says which day is about to be
              marked. */}
          {span === 'week' ? null : (
            <MarkDayButton
              sectionId={section.id}
              dates={markDates}
              shape={markShape}
              note={markNote}
              label={markLabel}
              onMarked={() => {
                setPicked(undefined)
              }}
            />
          )}
          {addButton}
          {/* Every tab with a toolbar carries this, and it is the only way to the detail
              stops: the walk through the app leaves them out, and a teacher who stops on a
              tab and asks about it wants everything. */}
          <TourHelp view="calendar" label={common.whatThisTabIsFor} />
        </Toolbar>
        {/* The views, and the editor over them. Relative here rather than around the whole
            tab, so the panel covers the calendar and not the toolbar: the date arrows, the
            span switch and Add block stay reachable with a block open. */}
        {printing && span !== 'day' && (
          <CalendarPrintSheet
            section={section}
            mode={mode}
            span={span}
            heading={spanHeading}
            days={shown}
            planWeek={planWeek}
            on={on}
            monthWeeks={monthWeeks}
            planCoverage={planCoverage}
            narrowTo={narrowTo}
          />
        )}
        {/* The right-click is caught here, over all three views at once, because what it
            acts on is the selection and the selection lives here. See onBlockMenu. */}
        <div
          className="relative flex min-h-0 min-w-0 flex-1 flex-col print:hidden"
          onContextMenu={onBlockMenu}
        >
          {/* The two questions a gesture leaves behind, both drawn at a point rather than in
              a bar: which turns of a block just moved, and what is to become of the blocks
              that are picked. Neither takes any room until it is asked. */}
          <MovedBlock
            moved={moved}
            onClose={() => {
              setMoved(null)
            }}
          />
          <BlockMenu
            at={askedAt}
            count={chosen.size}
            asks={asksWhich}
            onClose={stopAsking}
            onDrop={dropChosen}
          />
          {/* The month is shown even for a class with nothing arranged, because marking the
            holidays is a reasonable first thing to do and needs no week to exist. */}
          {mode === 'plan' ? (
            nothingYet && span !== 'month' ? (
              // A class with no blocks has nothing to plan against, and the way out is the
              // schedule rather than this screen: Plan reads the blocks, it does not make
              // them. The action is the same Add block the Schedule offers, so the two
              // empty states send a teacher to the same place.
              <Empty
                title={calendar.plan.noBlocks.title}
                body={calendar.plan.noBlocks.body}
                action={addButton}
              />
            ) : span === 'day' ? (
              <PlanDay
                section={section}
                day={planDay}
                // The meeting a dot on the month named, so pressing one lands on the row
                // it was about rather than on the top of the day.
                focus={openLesson?.date === on ? openLesson.blockId : undefined}
                onAddWork={addWorkAt}
                drag={planDrag}
              />
            ) : span === 'month' ? (
              <PlanMonth
                days={planCoverage}
                weeks={monthWeeks}
                month={on}
                picked={picked}
                onPicked={setPicked}
                // Into the day, which is where the writing is done. A dot names the
                // meeting it stood for, so that row arrives open; the cell itself names
                // none, and the day opens on whatever it usually would.
                onOpenDay={(date, blockId) => {
                  setFilters({ on: date })
                  setSpan('day')
                  setOpenLesson(blockId === undefined ? undefined : { blockId, date })
                }}
              />
            ) : (
              <PlanWeek
                section={section}
                days={planWeek}
                chosen={openLesson}
                pane={pane}
                covered={covered}
                drag={planDrag}
                onOpen={openLessonOn}
              />
            )
          ) : nothingYet && span !== 'month' ? (
            <Empty title={calendar.empty.title} body={calendar.empty.body} action={addButton} />
          ) : span === 'day' ? (
            <DayView
              section={section}
              date={on}
              narrowTo={narrowTo}
              alsoKey={alsoKeyFor(alsoSections)}
              hours={setHours}
              chosen={chosen}
              onPick={pickBlock}
              onKeyDown={onGridKey}
              // The same four the week's drag is wired to, so one day and five days do the
              // same thing with the same gesture.
              onSweep={chosen.replaceAll}
              onMoved={blocksMoved}
              onClearPick={chosen.clear}
              // Alt-drawn here too, on the one day on screen. The editor opens with the
              // weekday or cycle turn that date falls on already ticked, and with Where set
              // from the track it was drawn in -- the same two answers the week fills in.
              onDrew={(drawn, day) => {
                openPanel(
                  {
                    kind: 'new',
                    drawsAs: [day.drawsAs],
                    // No columns crossed: the week's own preview is what `crossed` is for,
                    // and there is no week on screen to draw it on.
                    crossed: [],
                    from: drawn.from,
                    to: drawn.to,
                    place: drawn.place,
                    on: day.date,
                  },
                  day.date,
                )
              }}
              groupSpan={groupSpan}
              preview={dayPreview}
              // One day on screen, so there is nothing finer for a press to mean than
              // stopping the adding. The week's copy can take the block off one of five
              // days; this one is the only day it is on.
              onPressPreview={() => {
                setPanel({ kind: 'closed' })
              }}
              marks={marks}
              onOpenBehavior={openInBehaviors}
            />
          ) : span === 'month' ? (
            <MonthGrid
              section={section}
              date={on}
              narrowTo={narrowTo}
              alsoKey={alsoKeyFor(alsoSections)}
              hours={setHours}
              picked={picked}
              onPicked={setPicked}
              marks={marks}
              onOpenBehavior={openInBehaviors}
              onOpenDay={(date) => {
                setFilters({ on: date })
                setSpan('day')
              }}
            />
          ) : (
            <WeekGrid
              days={shown}
              pane={pane}
              window={window}
              chosen={chosen}
              onKeyDown={onGridKey}
              onPick={pickBlock}
              marks={marks}
              onOpenBehavior={openInBehaviors}
              drawing={drawing}
              // The block the editor is about to add, left on the week.
              //
              // Nothing at all while a drag is in progress: the live ghost is what that has
              // to show. Otherwise the panel's own answer where it has caught up, and the
              // drag itself for the frame before it does -- which is the same block either
              // way, so nothing moves when the panel takes over.
              preview={
                drawing !== undefined
                  ? undefined
                  : caughtUp && previewOn.length > 0
                    ? {
                        from: preview.from,
                        to: preview.to,
                        slots: previewOn,
                        place: preview.place,
                      }
                    : panel.kind === 'new' && panel.crossed.length > 0
                      ? {
                          from: panel.from,
                          to: panel.to,
                          slots: panel.crossed,
                          // The drag's own answer, for the frame before the panel reports
                          // one of its own.
                          place: panel.place ?? 'here',
                        }
                      : undefined
              }
              // Pressing the block being drawn takes it off that day, and puts the whole
              // thing away when that was the only day left. The panel decides which of the
              // two, because only it knows how many days are ticked -- a six-day cycle has
              // days this week does not show. See drop in block-panel.
              onPressPreview={(column) => {
                const day = shown[column]
                const off =
                  day === undefined || preview === undefined || !caughtUp
                    ? undefined
                    : dayOf(day, preview)
                // Nothing left to take it off: a block that does not repeat is on one date,
                // and a repeating one with a single day ticked would be left on no day at
                // all, which the editor refuses to save. Either way the press puts the whole
                // thing away, which is what it did before it could do anything finer.
                const ticked = (preview?.days.length ?? 0) + (preview?.slots.length ?? 0)
                if (off === undefined || preview === undefined || ticked <= 1) {
                  setPanel({ kind: 'closed' })
                  return
                }
                preview.drop(off)
              }}
              onDrawStart={onDrawStart}
              narrowed={narrowTo !== null}
              covered={covered}
            />
          )}
          {/* The plan for one meeting, and the assignment editor when one is being set from
              it. Down the right, which is where every editor on this tab already is.

              The assignment editor takes the rail when it is open, because two panels
              cannot both have it -- and what a teacher is doing at that moment is making
              the work, not reading the plan behind it. */}
          {mode === 'plan' && openPlanned !== undefined && openLesson !== undefined ? (
            // Over the planbook, against whichever edge is further from the day being
            // planned, in the wrapper the block editor already uses. The week keeps its full
            // width underneath and scrolls to the uncovered side, so the column a teacher is
            // writing about is never the one behind the panel.
            <div
              className={
                'absolute inset-y-0 z-30 flex ' + (panelSide === 'left' ? 'left-0' : 'right-0')
              }
            >
              {addingWork ? (
                <AssignmentPanelHost
                  panel={{ kind: 'new' }}
                  section={section}
                  startWith={{
                    subjectId: openPlanned.block.topic.subjectId,
                    // Set at this meeting, and due at the next one. The second is the reason
                    // this link is worth having: it is the one date a teacher would otherwise
                    // count out on a calendar, and the app already knows it.
                    assignedDate: openLesson.date,
                    dueDate: nextMeetingAfter(gb, section.id, openLesson.blockId, openLesson.date),
                  }}
                  onMade={(ids: readonly AssignmentId[]) => {
                    commit((d, at) => {
                      for (const id of ids) {
                        // Only this class's copy is recorded here. Work kept in several
                        // classes is one assignment per class, and each class's own plan
                        // names its own -- see copyGroupId.
                        if (d.assignments[id]?.sectionId !== section.id) continue
                        actions.noteWorkSetHere(
                          d,
                          section.id,
                          openLesson.blockId,
                          openLesson.date,
                          id,
                          at,
                        )
                      }
                    })
                  }}
                  onClose={() => {
                    setAddingWork(false)
                  }}
                />
              ) : (
                <LessonPanel
                  // Rebuilt when it is pointed at another meeting, which is the thing its
                  // draft depends on and could not see.
                  //
                  // Pressing a second card sets the meeting without closing the panel, so
                  // React kept the instance and the draft with it: a teacher who typed in
                  // Monday's Math, changed their mind, pressed Tuesday's and saved wrote
                  // Monday's words onto Tuesday. The day note guards the same failure the
                  // same way -- see the key on its box.
                  key={`${openLesson.blockId}:${openLesson.date}`}
                  section={section}
                  planned={openPlanned}
                  date={openLesson.date}
                  onClose={() => {
                    setOpenLesson(undefined)
                  }}
                  onAddWork={() => {
                    setAddingWork(true)
                  }}
                />
              )}
            </div>
          ) : null}
          {/* Over the week rather than beside it, and against whichever edge is further from
          the day being edited: a panel that opened on the right while the teacher was
          editing Friday covered the column they were looking at, and one that took its
          width out of the layout squeezed all five columns every time it opened.

          The week keeps its full width underneath and scrolls sideways, so a column the
          panel covers is still reachable without closing it. */}
          {panel.kind === 'closed' ? null : (
            <div
              className={
                'absolute inset-y-0 z-30 flex ' + (panelSide === 'left' ? 'left-0' : 'right-0')
              }
            >
              <BlockPanel
                section={section}
                state={panel}
                side={panelSide}
                onPreview={setPreview}
                onClose={() => {
                  setPanel({ kind: 'closed' })
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
