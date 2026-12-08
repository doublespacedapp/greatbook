import { type ScheduledBlock, type ScheduledDay, scheduleForDay } from '@/domain/compute'
import { type CalendarDate, shiftDays, weekdaysBetween } from '@/domain/dates'
import { lessonKey } from '@/domain/ids'
import type { AssignmentId, SectionId, TimeBlockId } from '@/domain/ids'
import { byAssignmentOrder } from '@/domain/query'
import type { Assignment, Gradebook, Lesson } from '@/domain/schema'

import { memoizeByGradebook } from './memo'

// What Plan reads: the same resolved days the Schedule reads, narrowed to the blocks a
// teacher plans, each with whatever has been written about it.
//
// Narrowed here rather than in the view, so that the week, the day and the month all leave
// out the same things. Two screens disagreeing about which blocks are plannable would be
// two screens disagreeing about what a teacher's day is.

// One meeting, and the plan for it.
export type PlannedBlock = {
  readonly block: ScheduledBlock
  // Undefined until something has been written. A meeting with no row is the ordinary
  // case, not a gap: the block is on the timetable whether or not anybody has planned it.
  readonly lesson: Lesson | undefined
}

export type PlannedDay = {
  readonly date: CalendarDate
  // Why the day looks the way it does, so a closed day says so rather than drawing empty.
  readonly source: ScheduledDay['source']
  // The Calendar's own note for the date. The same row the Schedule writes -- Plan shows
  // and edits it rather than keeping a note of its own.
  readonly note: string | undefined
  readonly blocks: readonly PlannedBlock[]
}

// Which blocks Plan draws.
//
// The ones this teacher is at, and that is the whole of the test. Not where the class is:
// those are two questions, and the schema keeps them in two fields for exactly this reason
// -- see BlockTeacher, which exists because "the class walks to PE and the teacher walks
// with them" and "the class walks to Art and the teacher gets forty minutes" were the same
// row before it.
//
// So the two cases that decide it:
//
//   in the room, teacher not with them    an aide covering while the teacher is at a
//                                           meeting. Not this teacher's lesson to plan.
//   out of the room, teacher with them    the class walked to the library and the teacher
//                                           went too. Theirs to plan, wherever it happens.
//
// Students being pulled out is a third thing again and stays out: who is in speech on
// Tuesday is a fact about the schedule, the Schedule mode has a rail for it, and repeating
// it here would make a plan look like it was about the child rather than about the lesson.
//
// The teacher's own time is in, which is `ownBlocks`: a prep period, an IEP meeting, a
// staff meeting. It was out on the grounds that a block with no children in it is not a
// lesson to plan, and that was the wrong test -- a teacher's week is not only the time they
// spend with children, which is the whole reason the third audience exists, and an IEP
// meeting is exactly the sort of thing they want a line about beforehand.
//
// So the rule is one line with no exceptions to remember: the blocks this teacher is at.
//
// And that the teacher has not taken out of the planner, which is a second question the
// first cannot answer: recess is a block the teacher is at, on duty, and nobody plans it.
// See BlockPlanner. A block taken out keeps whatever was written about it, and shows it
// again when it is put back.
function plannable(day: ScheduledDay): readonly ScheduledBlock[] {
  return [...day.classBlocks, ...day.groupBlocks, ...day.ownBlocks]
    .filter((b) => b.teacher === 'withThem' && b.planner === 'include')
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
}

function planFor(gb: Gradebook, sectionId: SectionId, date: CalendarDate): PlannedDay {
  const day = scheduleForDay(gb, sectionId, date)
  return {
    date,
    source: day.source,
    note: day.note,
    blocks: plannable(day).map((block) => ({
      block,
      lesson: gb.lessons[lessonKey(block.blockId, date)],
    })),
  }
}

export const selectPlanForDay = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, date: CalendarDate): PlannedDay =>
    planFor(gb, sectionId, date),
)

// One week, Monday to Friday. Built on the day above for the reason selectScheduleForWeek
// is built on scheduleForDay: a week that worked out its own blocks would be a second place
// for the recurrence rules to be read, and a second place for them to be read wrongly.
export const selectPlanForWeek = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, weekStart: CalendarDate): readonly PlannedDay[] =>
    weekdaysBetween(weekStart, shiftDays(weekStart, 6)).map((date) => planFor(gb, sectionId, date)),
)

// A month of school days, for the span that answers how far ahead the planning goes.
//
// Only the dates asked for, and weekends are dropped by weekdaysBetween the way the week
// drops them: a month grid draws seven columns and a class meets on five of them.
export const selectPlanOver = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): readonly PlannedDay[] =>
    weekdaysBetween(start, end).map((date) => planFor(gb, sectionId, date)),
)

// Whether a meeting has been planned.
//
// The row existing is the whole of the test, because dropIfItSaysNothing deletes a lesson
// the moment it has no objective, no activities, no standards and no work -- and every
// writer calls it. So a row exists exactly when the meeting says something, and there is
// no second rule here to be kept in step with that one.
//
// The month used to ask whether an objective had been typed, which called a meeting with
// activities written and a quiz attached unplanned, while the card beside it drew the same
// meeting as written. LessonCard's own test is this one.
export function isPlanned(planned: PlannedBlock): boolean {
  return planned.lesson !== undefined
}

// One meeting, as a month cell draws it: a mark that says whether it has been planned, and
// enough to name it on a hover and open it when pressed.
export type MeetingMark = {
  readonly blockId: TimeBlockId
  readonly title: string
  // The block's own colour, where it has one, so a dot on the month is the same colour as
  // the card on the week and the box on the schedule. Undefined where the block has none.
  readonly color: string | undefined
  readonly planned: boolean
  // What the lesson is for, where it says. The hover's second line, so a teacher can read a
  // date's plans without leaving the month.
  readonly objective: string | undefined
}

// How much of each date has been planned, which is the whole of what the month draws.
export type DayCoverage = {
  readonly date: CalendarDate
  readonly source: ScheduledDay['source']
  readonly note: string | undefined
  // In the order the day runs in, which is the order plannable hands them over in.
  readonly meetings: readonly MeetingMark[]
}

// The month's reading of a range: a count per date rather than the meetings themselves.
//
// Counted here rather than in the cells for the reason the Schedule's month resolves its
// days in one pass: thirty-five cells each walking their own day is thirty-five passes,
// and during a drag every cell the pointer crosses re-renders the grid. Built on
// selectPlanOver so the month and the week cannot come to disagree about which blocks a
// teacher plans.
export const selectPlanCoverageOver = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): readonly DayCoverage[] =>
    selectPlanOver(gb, sectionId, start, end).map((day) => ({
      date: day.date,
      source: day.source,
      note: day.note,
      meetings: day.blocks.map((planned) => ({
        blockId: planned.block.blockId,
        title: planned.block.title,
        color: planned.block.color,
        planned: isPlanned(planned),
        objective: planned.lesson?.objective,
      })),
    })),
)

// How many of a date's meetings say something, which is the figure a cell prints.
export function plannedOn(day: DayCoverage): number {
  return day.meetings.filter((m) => m.planned).length
}

// There is no "what is due today" here any more. A planbook says what the class is doing;
// a due date belongs to the work itself and is read on the Grades tab, and showing it in
// both places made a week of cards read as a week of warnings.

// The class's work that a lesson does not already name.
//
// What the picker offers. Narrowed here rather than in the panel so that the list and the
// chips above it cannot disagree about what is already set.
export const selectWorkToChoose = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, already: readonly AssignmentId[]): readonly Assignment[] =>
    Object.values(gb.assignments)
      .filter((a) => a.sectionId === sectionId && !already.includes(a.id))
      .sort(byAssignmentOrder),
)

// The rows behind the ids a lesson names, in the order the class arranged them.
//
// Ids that no longer resolve are dropped rather than drawn as a gap, which is what the
// schedule resolver does with an adult who has left: the reference table shortens the list
// when work is deleted, so one that is still here is work that still exists.
export const selectWorkSetAt = memoizeByGradebook(
  (gb: Gradebook, ids: readonly AssignmentId[]): readonly Assignment[] =>
    ids
      .map((id) => gb.assignments[id])
      .filter((a): a is Assignment => a !== undefined)
      .sort((a, b) => a.sortOrder - b.sortOrder),
)
