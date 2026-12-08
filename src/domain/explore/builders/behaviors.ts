import { common, dates, explore, trends } from '@/copy'

import { DEFAULT_GAP_MINUTES } from '../../compute/behavior-episodes'
import {
  behaviorRecordsForSection,
  behaviorUnits,
  compareBehaviorRecords,
} from '../../compute/behaviors'
import { type CalendarDate, inRange, weekdayOf, weekdayOrder } from '../../dates'
import { formatDate, formatDuration } from '../../format'
import { lastFirst } from '../../names'
import type { AntecedentId, BehaviorId, ConsequenceId } from '../../ids'
import type { Gradebook } from '../../schema'
import type { Dataset, ExploreInput, Row } from '../dataset'
import { type CellValue, type Dimension, type FieldId, type MultiPart, fieldId } from '../field'

// Every behavior record as a row.
//
// This one dataset replaces five of the seven tables the Trends tab used to hand-write.
// By week, behaviors, antecedents, day of the week and time of day are
// the same log grouped by a different column, so once the records are written out once the
// five tables are five choices in a dropdown -- and a teacher can ask for the sixth
// grouping nobody thought to build, which is what the old tables could never offer.

const STUDENT = fieldId('student')
const DATE = fieldId('date')
const WEEKDAY = fieldId('weekday')
const HOUR = fieldId('hour')
const BEHAVIOR = fieldId('behavior')
const KIND = fieldId('kind')
const ANTECEDENT = fieldId('antecedent')
const CONSEQUENCE = fieldId('consequence')
const RECORDS = fieldId('records')
const MINUTES = fieldId('minutes')
const EPISODES = fieldId('episodes')

function text(value: string): CellValue {
  return { kind: 'text', text: value }
}

function date(value: CalendarDate): CellValue {
  return { kind: 'date', date: value, text: formatDate(value) }
}

function multi(parts: readonly MultiPart[]): CellValue {
  return parts.length === 0
    ? { kind: 'blank' }
    : { kind: 'multi', parts, text: parts.map((p) => p.label).join(', ') }
}

// The clock as a teacher says it, from the stored twenty-four hour reading.
function hourCell(timeOfDay: string | undefined): CellValue {
  if (timeOfDay === undefined) return { kind: 'blank' }
  const hour = Number(timeOfDay.split(':')[0])
  if (!Number.isFinite(hour)) return { kind: 'blank' }
  const half = hour < 12 ? 'am' : 'pm'
  const shown = hour % 12 === 0 ? 12 : hour % 12
  // Sorted by the hour of the day rather than by how it reads, so 9am files before 1pm.
  return { kind: 'number', value: hour, text: trends.behaviors.hour(shown, half) }
}

export function buildBehaviorRecords(gb: Gradebook, input: ExploreInput): Dataset {
  const records = behaviorRecordsForSection(gb, input.sectionId)
    .filter(
      (r) =>
        inRange(input.range, r.date) &&
        (input.scope.kind === 'class' || r.studentId === input.scope.studentId),
    )
    .sort(compareBehaviorRecords)

  const rows: Row[] = records.map((record) => {
    const student = gb.students[record.studentId]
    const cells = new Map<FieldId, CellValue>()
    cells.set(STUDENT, student === undefined ? { kind: 'blank' } : text(lastFirst(student)))
    cells.set(DATE, date(record.date))
    cells.set(WEEKDAY, {
      kind: 'number',
      // Monday-first, so the column orders as the school week does rather than putting
      // Sunday at the head of it. The text still names the day from its real index.
      value: weekdayOrder(weekdayOf(record.date)),
      text: dates.weekday(weekdayOf(record.date)),
    })
    cells.set(HOUR, hourCell(record.timeOfDay))
    for (const [id, value] of namedCells(gb, record)) cells.set(id, value)
    // One, so that counting rows in a group is counting records. The column exists so the
    // teacher has something to put in a cell: "how many" is the question this log is
    // almost always asked.
    cells.set(RECORDS, { kind: 'number', value: 1, text: '1' })
    if (record.minutes !== undefined)
      cells.set(MINUTES, {
        kind: 'minutes',
        minutes: record.minutes,
        text: formatDuration(record.minutes),
      })
    return { key: record.id, cells }
  })

  return {
    id: 'behaviorRecords',
    title: explore.sets.behaviorRecords.title,
    grain: explore.sets.behaviorRecords.grain,
    note: undefined,
    fields: [
      ...dimensions(input),
      {
        role: 'measure',
        id: RECORDS,
        label: common.records,
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
      {
        role: 'measure',
        id: MINUTES,
        label: explore.column.minutes,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
    ],
    rows,
  }
}

// The behaviors, their kinds, the antecedents and the consequences a record or an episode
// names, as the four cells that hold them.
function namedCells(
  gb: Gradebook,
  names: {
    behaviorIds: readonly BehaviorId[]
    antecedentIds?: readonly AntecedentId[] | undefined
    consequenceIds?: readonly ConsequenceId[] | undefined
  },
): [FieldId, CellValue][] {
  const named = names.behaviorIds.flatMap((id) => {
    const behavior = gb.behaviors[id]
    return behavior === undefined ? [] : [behavior]
  })
  // The kinds a record was, as a deduped pair at most.
  //
  // Deduped on purpose, and not the same fan-out the behaviors column gets: a record
  // naming three interfering behaviors is one interfering record, which is what the week
  // bars have always counted. A record naming one of each is on both counts, because it
  // was both things -- so the two kinds need not add up to the records.
  //
  // Named with the words the behavior tables used for their columns.
  const kinds = [...new Set(named.map((b) => b.kind))].map((kind) => ({
    key: kind,
    label:
      kind === 'interfering'
        ? trends.behaviors.column.interfering
        : trends.behaviors.column.desired,
    // The order the behavior tables had their two columns in.
    sort: kind === 'interfering' ? 0 : 1,
  }))
  // Each of these three lists is one the class keeps and the teacher arranges, so a
  // summary by any of them draws its headings in that order.
  return [
    [BEHAVIOR, multi(named.map((b) => ({ key: b.id, label: b.name, sort: b.sortOrder })))],
    [KIND, multi(kinds)],
    [
      ANTECEDENT,
      multi(
        (names.antecedentIds ?? []).flatMap((id) => {
          const antecedent = gb.antecedents[id]
          return antecedent === undefined
            ? []
            : [{ key: id, label: antecedent.name, sort: antecedent.sortOrder }]
        }),
      ),
    ],
    [
      CONSEQUENCE,
      multi(
        (names.consequenceIds ?? []).flatMap((id) => {
          const consequence = gb.consequences[id]
          return consequence === undefined
            ? []
            : [{ key: id, label: consequence.name, sort: consequence.sortOrder }]
        }),
      ),
    ],
  ]
}

// The columns a behavior row is read by, the same for a record and an episode.
function dimensions(input: ExploreInput): Dimension[] {
  return [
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
    {
      role: 'dimension',
      id: HOUR,
      label: explore.column.hour,
      kind: 'number',
      fanOut: false,
      picker: 'clock',
    },
    // The two that count a record more than once. A record naming two behaviors is under
    // both of them, which is what the tallies on the card have always done.
    { role: 'dimension', id: BEHAVIOR, label: common.behavior, kind: 'multi', fanOut: true },
    { role: 'dimension', id: KIND, label: common.kind, kind: 'multi', fanOut: true },
    { role: 'dimension', id: ANTECEDENT, label: common.antecedent, kind: 'multi', fanOut: true },
    {
      role: 'dimension',
      id: CONSEQUENCE,
      label: common.consequence,
      kind: 'multi',
      fanOut: true,
    },
  ]
}

// Every episode as a row: a child's records close together on one day, as the counting
// setting joins them. See compute/behavior-episodes.ts.
//
// The same columns as a record, read off the episode as a whole: its day, the hour it
// started, and every behavior, antecedent and consequence on any of its records. A Records
// column says how many records each holds.
export function buildBehaviorEpisodes(gb: Gradebook, input: ExploreInput): Dataset {
  const counting = input.behaviorCounting ?? {
    kind: 'episodes',
    gapMinutes: DEFAULT_GAP_MINUTES,
  }
  const units = behaviorUnits(
    gb,
    input.sectionId,
    input.range,
    input.scope.kind === 'class' ? {} : { studentId: input.scope.studentId },
    counting,
  )
  const rows: Row[] = units.map((unit) => {
    const student = gb.students[unit.studentId]
    const cells = new Map<FieldId, CellValue>()
    cells.set(STUDENT, student === undefined ? { kind: 'blank' } : text(lastFirst(student)))
    cells.set(DATE, date(unit.date))
    cells.set(WEEKDAY, {
      kind: 'number',
      value: weekdayOrder(weekdayOf(unit.date)),
      text: dates.weekday(weekdayOf(unit.date)),
    })
    cells.set(HOUR, hourCell(unit.records[0].timeOfDay))
    for (const [id, value] of namedCells(gb, unit)) cells.set(id, value)
    cells.set(EPISODES, { kind: 'number', value: 1, text: '1' })
    cells.set(RECORDS, {
      kind: 'number',
      value: unit.records.length,
      text: String(unit.records.length),
    })
    const minutes = unit.records.reduce((sum, r) => sum + (r.minutes ?? 0), 0)
    if (unit.records.some((r) => r.minutes !== undefined))
      cells.set(MINUTES, { kind: 'minutes', minutes, text: formatDuration(minutes) })
    return { key: unit.records.map((r) => r.id).join('+'), cells }
  })

  return {
    id: 'behaviorEpisodes',
    title: explore.sets.behaviorEpisodes.title,
    grain: explore.sets.behaviorEpisodes.grain,
    note: undefined,
    fields: [
      ...dimensions(input),
      {
        role: 'measure',
        id: EPISODES,
        label: trends.behaviors.table.episodes,
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
      {
        role: 'measure',
        id: RECORDS,
        label: common.records,
        kind: 'number',
        aggregate: 'sum',
        windowed: false,
      },
      {
        role: 'measure',
        id: MINUTES,
        label: explore.column.minutes,
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
    ],
    rows,
  }
}
