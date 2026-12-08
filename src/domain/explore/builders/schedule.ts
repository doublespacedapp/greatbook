import { common, dates, explore } from '@/copy'

import {
  minutesMissed,
  pulloutsForSection,
  requiredMinutes,
  scheduleBounds,
  scheduleForDay,
  serviceWeeks,
} from '../../compute/schedule'
import {
  type CalendarDate,
  todayLocal,
  weekdayOf,
  weekdayOrder,
  weekdaysBetween,
} from '../../dates'
import { formatDate, formatDuration, formatTimeShort } from '../../format'
import { lastFirst } from '../../names'
import { subjectName } from '../../standard-text'
import type { Gradebook, Term } from '../../schema'
import type { Dataset, ExploreInput, Row } from '../dataset'
import { type CellValue, type FieldId, fieldId } from '../field'
import { minutesIntoDay, placed } from './order'

// The three bodies of figures the timetable holds.
//
// Three rather than one, because they are measured differently and no single grain covers
// them: a block on a day, a child's week against what they are owed, and the teaching a
// child loses by being out of the room. The first is the atomic fact and the other two are
// worked out by functions whose rules -- overlapping intervals, and which weeks may be
// held against a weekly requirement -- are not something a grouping can reconstruct.

const text = (value: string): CellValue => ({ kind: 'text', text: value })
const on = (value: CalendarDate): CellValue => ({
  kind: 'date',
  date: value,
  text: formatDate(value),
})
const mins = (minutes: number): CellValue => ({
  kind: 'minutes',
  minutes,
  text: formatDuration(minutes),
})

function termsOf(gb: Gradebook, input: ExploreInput): Term[] {
  return Object.values(gb.terms)
    .filter((t) => t.sectionId === input.sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

function datesOf(gb: Gradebook, input: ExploreInput): readonly CalendarDate[] {
  const { start, end } = scheduleBounds(input.range, termsOf(gb, input), todayLocal())
  return weekdaysBetween(start, end)
}

// ---------------------------------------------------------------------------------------
// Every block on every school day.

const DATE = fieldId('date')
const WEEKDAY = fieldId('weekday')
const BLOCK = fieldId('block')
const SUBJECT = fieldId('subject')
const ACTIVITY = fieldId('activity')
const PLACE = fieldId('place')
const TEACHER = fieldId('teacher')
const ADULTS = fieldId('adults')
const STARTS = fieldId('starts')
const MINUTES = fieldId('minutes')
const BLOCKS = fieldId('blocks')

// "Time by subject" was this dataset grouped by subject and summed. As a dataset it
// also answers what that table could not: the same minutes by week, by day of the week, or
// one subject over a term.
export function buildScheduledBlocks(gb: Gradebook, input: ExploreInput): Dataset {
  const rows: Row[] = []
  for (const date of datesOf(gb, input)) {
    const day = scheduleForDay(gb, input.sectionId, date)
    // The teacher's own time is on the timetable too, so it is a row here -- a week a
    // teacher cuts by hour or by day should not lose its prep periods. It is kept out of
    // day.classBlocks so that nothing counts it as time this class got; a row of its own
    // in a table nobody sums by subject is a different thing from a minute in a total.
    for (const block of [...day.classBlocks, ...day.ownBlocks]) {
      const subject =
        block.topic.subjectId === undefined ? undefined : gb.subjects[block.topic.subjectId]
      const activity =
        block.topic.pulloutId === undefined ? undefined : gb.pullouts[block.topic.pulloutId]
      const cells = new Map<FieldId, CellValue>()
      cells.set(DATE, on(date))
      cells.set(WEEKDAY, {
        kind: 'number',
        // Monday-first, so the column orders as the school week does rather than putting
        // Sunday at the head of it. The text still names the day from its real index.
        value: weekdayOrder(weekdayOf(date)),
        text: dates.weekday(weekdayOf(date)),
      })
      // Already resolved by scheduleForDay, so no second place looks a subject up and
      // disagrees with the timetable about what a block is called.
      // By when it starts, so the blocks of a day read down the day.
      cells.set(BLOCK, placed(block.title, minutesIntoDay(block.start)))
      if (subject !== undefined) cells.set(SUBJECT, placed(subjectName(subject), subject.sortOrder))
      if (activity !== undefined) cells.set(ACTIVITY, placed(activity.name, activity.sortOrder))
      // Whether the class is in the room for it. A class walking down to Art is on the
      // timetable and is not time in this room, which is the distinction the totals card
      // has to make out loud.
      cells.set(
        PLACE,
        block.place === 'away'
          ? placed(explore.column.away, 1)
          : placed(explore.column.inTheRoom, 0),
      )
      // Whether the teacher was with them, which the column above does not answer: the
      // class is at Art either way, and only this says whether the period was the
      // teacher's own. Cut the week by both and "how much of my week is mine" is a table.
      cells.set(
        TEACHER,
        block.teacher === 'notWithThem'
          ? placed(explore.column.notWithThem, 1)
          : placed(explore.column.withThem, 0),
      )
      // The adults joined into one cell rather than a row each. The grain here is a block
      // on a day -- see the note at the top of this file -- so a row per adult would count
      // the minutes of a block with two of them twice.
      cells.set(
        ADULTS,
        text(
          block.adults.length === 0
            ? explore.column.nobodyElse
            : block.adults.map((a) => a.name).join(', '),
        ),
      )
      // By the clock rather than by how it reads, so 9:00 files before 10:00 and 1:00 after
      // both.
      cells.set(STARTS, placed(formatTimeShort(block.start), minutesIntoDay(block.start)))
      cells.set(MINUTES, mins(block.minutes))
      cells.set(BLOCKS, { kind: 'number', value: 1, text: '1' })
      rows.push({ key: `${date}:${block.blockId}`, cells })
    }
  }
  return {
    id: 'scheduledBlocks',
    title: explore.sets.scheduledBlocks.title,
    grain: explore.sets.scheduledBlocks.grain,
    note: explore.sets.scheduledBlocks.note,
    fields: [
      {
        role: 'dimension',
        id: DATE,
        label: explore.column.date,
        kind: 'date',
        fanOut: false,
        picker: 'dates',
      },
      {
        role: 'dimension',
        id: WEEKDAY,
        label: explore.column.dayOfWeek,
        kind: 'number',
        fanOut: false,
        picker: 'weekday',
      },
      { role: 'dimension', id: BLOCK, label: common.name, kind: 'text', fanOut: false },
      { role: 'dimension', id: SUBJECT, label: common.subject, kind: 'text', fanOut: false },
      {
        role: 'dimension',
        id: ACTIVITY,
        label: explore.column.activity,
        kind: 'text',
        fanOut: false,
      },
      { role: 'dimension', id: PLACE, label: explore.column.place, kind: 'text', fanOut: false },
      {
        role: 'dimension',
        id: TEACHER,
        label: explore.column.teacher,
        kind: 'text',
        fanOut: false,
      },
      {
        role: 'dimension',
        id: ADULTS,
        label: explore.column.adults,
        kind: 'text',
        fanOut: false,
      },
      { role: 'dimension', id: STARTS, label: explore.column.hour, kind: 'text', fanOut: false },
      {
        role: 'measure',
        id: MINUTES,
        label: explore.column.minutes,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
      {
        role: 'measure',
        id: BLOCKS,
        label: explore.column.blocks,
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
    ],
    rows,
  }
}

// ---------------------------------------------------------------------------------------
// Each child's weeks out of class, against what they are owed.

const STUDENT = fieldId('student')
const WEEK = fieldId('week')
const JUDGED = fieldId('judged')
const WHY = fieldId('why')
const SCHEDULED = fieldId('scheduled')
const REQUIRED = fieldId('required')
const DIFFERENCE = fieldId('difference')
const MET = fieldId('met')

// Both of the two tables this replaces, at two aggregations.
//
// The per-child table was this in its long shape; the class table was this grouped by
// child and activity. Which is the evidence that they were never two tables: one of them
// was a summary of the other, written twice.
//
// The verdict the card states in prose -- "met 3 of 4 full weeks, 1 week set aside" --
// is three figures here, plus the reason a week was set aside as something to group by.
// A sentence cannot be sorted or added up; three numbers can.
export function buildServiceWeeks(gb: Gradebook, input: ExploreInput): Dataset {
  const dates = datesOf(gb, input)
  const byStudent = serviceWeeks(gb, input.sectionId, dates)
  const activities = pulloutsForSection(gb, input.sectionId)
  const rows: Row[] = []
  for (const [studentId, byActivity] of byStudent) {
    if (input.scope.kind === 'student' && studentId !== input.scope.studentId) continue
    const student = gb.students[studentId]
    if (student === undefined) continue
    for (const activity of activities) {
      const weeks = byActivity.get(activity.id)
      if (weeks === undefined) continue
      const required = requiredMinutes(gb, activity.id, studentId)
      for (const week of weeks) {
        const cells = new Map<FieldId, CellValue>()
        cells.set(STUDENT, text(lastFirst(student)))
        cells.set(ACTIVITY, placed(activity.name, activity.sortOrder))
        cells.set(WEEK, on(week.monday))
        cells.set(SCHEDULED, mins(week.minutes))
        if (required !== undefined) cells.set(REQUIRED, mins(required))
        // A week that may be held against a weekly requirement, and the reason one may
        // not. Named rather than dropped: a teacher who can see that the holiday week was
        // set aside can trust the rest of the column.
        cells.set(
          JUDGED,
          week.judged ? placed(explore.column.fullWeek, 0) : placed(explore.column.setAside, 1),
        )
        if (week.why !== undefined)
          cells.set(
            WHY,
            week.why === 'partWeek'
              ? placed(explore.column.partWeek, 0)
              : week.why === 'closed'
                ? placed(explore.column.closed, 1)
                : placed(explore.column.notEnrolled, 2),
          )
        if (required !== undefined && week.judged) {
          cells.set(DIFFERENCE, mins(week.minutes - required))
          // One where the week was met and nothing where it was not, so counting this
          // column over a child's weeks is the "met 3 of 4" the card says in words.
          cells.set(MET, {
            kind: 'number',
            value: week.minutes >= required ? 1 : 0,
            text: week.minutes >= required ? '1' : '0',
          })
        }
        rows.push({ key: `${studentId}:${activity.id}:${week.monday}`, cells })
      }
    }
  }
  return {
    id: 'serviceWeeks',
    title: explore.sets.serviceWeeks.title,
    grain: explore.sets.serviceWeeks.grain,
    note: undefined,
    fields: [
      {
        role: 'dimension',
        id: STUDENT,
        label: common.student,
        kind: 'text',
        fanOut: false,
        // One child's rows all name that child, so grouping by them is a summary one row
        // deep. The column stays -- it is what names them in the download.
        groupable: input.scope.kind === 'class',
      },
      {
        role: 'dimension',
        id: ACTIVITY,
        label: explore.column.activity,
        kind: 'text',
        fanOut: false,
      },
      {
        role: 'dimension',
        id: WEEK,
        label: explore.column.weekOf,
        kind: 'date',
        fanOut: false,
        picker: 'dates',
      },
      {
        role: 'dimension',
        id: JUDGED,
        label: explore.column.weeksJudged,
        kind: 'text',
        fanOut: false,
      },
      { role: 'dimension', id: WHY, label: explore.column.why, kind: 'text', fanOut: false },
      {
        role: 'measure',
        id: SCHEDULED,
        label: explore.column.scheduled,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
      {
        role: 'measure',
        id: REQUIRED,
        label: explore.column.required,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
      {
        role: 'measure',
        id: DIFFERENCE,
        label: explore.column.difference,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
      {
        role: 'measure',
        id: MET,
        label: explore.column.weeksMet,
        kind: 'number',
        aggregate: 'sum',
        windowed: false,
      },
    ],
    rows,
  }
}

// ---------------------------------------------------------------------------------------
// What each child loses by being out of the room.

const MISSED = fieldId('missed')

export function buildMinutesMissed(gb: Gradebook, input: ExploreInput): Dataset {
  const dates = datesOf(gb, input)
  const byStudent = minutesMissed(gb, input.sectionId, dates)
  const rows: Row[] = []
  for (const [studentId, bySubject] of byStudent) {
    if (input.scope.kind === 'student' && studentId !== input.scope.studentId) continue
    const student = gb.students[studentId]
    if (student === undefined) continue
    for (const [subjectId, minutes] of bySubject) {
      const subject = gb.subjects[subjectId]
      if (subject === undefined) continue
      const cells = new Map<FieldId, CellValue>()
      cells.set(STUDENT, text(lastFirst(student)))
      cells.set(SUBJECT, placed(subjectName(subject), subject.sortOrder))
      cells.set(MISSED, mins(minutes))
      rows.push({ key: `${studentId}:${subjectId}`, cells })
    }
  }
  return {
    id: 'minutesMissed',
    title: explore.sets.minutesMissed.title,
    grain: explore.sets.minutesMissed.grain,
    note: undefined,
    fields: [
      {
        role: 'dimension',
        id: STUDENT,
        label: common.student,
        kind: 'text',
        fanOut: false,
        // One child's rows all name that child, so grouping by them is a summary one row
        // deep. The column stays -- it is what names them in the download.
        groupable: input.scope.kind === 'class',
      },
      { role: 'dimension', id: SUBJECT, label: common.subject, kind: 'text', fanOut: false },
      {
        role: 'measure',
        id: MISSED,
        label: explore.column.minutes,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
    ],
    rows,
  }
}
