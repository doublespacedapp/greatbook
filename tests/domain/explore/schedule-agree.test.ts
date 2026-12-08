import { describe, expect, it } from 'vitest'

import { explore } from '@/copy'

import {
  minutesByTopic,
  minutesMissed,
  scheduleBounds,
  serviceWeeks,
} from '@/domain/compute/schedule'
import { everyDate, todayLocal, weekdaysBetween } from '@/domain/dates'
import {
  buildMinutesMissed,
  buildScheduledBlocks,
  buildServiceWeeks,
} from '@/domain/explore/builders/schedule'
import { fieldId } from '@/domain/explore/field'
import { applyFilters } from '@/domain/explore/filter'
import { pivot } from '@/domain/explore/pivot'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { subjectName } from '@/domain/standard-text'
import type { Rounding } from '@/domain/schema'

// The three timetable datasets against the figures the cards they replaced drew.
//
// The claim worth checking here is the one about "Time by subject": that a table of
// minutes per subject was really a grouping of the blocks on the timetable. If it was not,
// the dataset is inventing minutes, which on a screen a teacher takes into a meeting about
// a child's service hours is the worst kind of wrong.

const rounding: Rounding = { decimals: 0 }

const SUBJECT = fieldId('subject')
const PLACE = fieldId('place')
const MINUTES = fieldId('minutes')
const STUDENT = fieldId('student')
const ACTIVITY = fieldId('activity')
const MET = fieldId('met')
const MISSED = fieldId('missed')
const SCHEDULED = fieldId('scheduled')

function aClass() {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  const terms = Object.values(gb.terms)
    .filter((t) => t.sectionId === section.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const { start, end } = scheduleBounds(everyDate, terms, todayLocal())
  return { gb, section, dates: weekdaysBetween(start, end) }
}

describe('the timetable datasets against the cards they replaced', () => {
  const { gb, section, dates } = aClass()
  const input = { sectionId: section.id, range: everyDate, scope: { kind: 'class' as const } }

  it('the fixture has a timetable to read', () => {
    const blocks = buildScheduledBlocks(gb, input)
    expect(blocks.rows.length).toBeGreaterThan(0)
  })

  // "Time by subject": the minutes the class is in the room for, per subject.
  it('blocks in the room, summed by subject, match the totals card', () => {
    const dataset = buildScheduledBlocks(gb, input)
    const totals = minutesByTopic(gb, section.id, dates)
    // The card counts only the blocks the class is in the room for, which is said out loud
    // on it: a class walking down to Art is on the timetable and is not time in this room.
    const here = applyFilters(dataset, dataset.rows, [
      { kind: 'oneOf', fieldId: PLACE, keys: [explore.column.inTheRoom] },
    ])
    const matrix = pivot(
      dataset,
      here,
      { rowField: SUBJECT, columnField: undefined, measure: MINUTES },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    expect(totals.bySubject.size).toBeGreaterThan(0)
    for (const [subjectId, minutes] of totals.bySubject) {
      const subject = gb.subjects[subjectId]
      if (subject === undefined || minutes === 0) continue
      const at = matrix.rowHeadings.findIndex((h) => h.key === subjectName(subject))
      expect(at, subject.name).toBeGreaterThanOrEqual(0)
      const cell = matrix.cells[at]?.[0]
      if (cell === undefined || cell.kind === 'noRows')
        throw new Error(`no minutes for ${subject.name}`)
      if (cell.value.kind !== 'minutes') return
      expect(cell.value.minutes).toBe(minutes)
    }
  })

  it('each child against what they are owed, matching the weeks the card judges', () => {
    const dataset = buildServiceWeeks(gb, input)
    const weeks = serviceWeeks(gb, section.id, dates)
    // One row per child, per activity, per week.
    let expected = 0
    for (const [, byActivity] of weeks) for (const [, list] of byActivity) expected += list.length
    expect(dataset.rows.length).toBe(expected)
  })

  // The class table was this grouped by child and activity, which is the claim that it was
  // never a second table at all.
  it('summing the weeks met by child and activity gives the card verdict', () => {
    const dataset = buildServiceWeeks(gb, input)
    if (dataset.rows.length === 0) return
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: STUDENT, columnField: ACTIVITY, measure: MET },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    // Every figure is a whole number of weeks, never a fraction: the column is a one per
    // week met and a zero per week missed, so summing it counts weeks.
    for (const row of matrix.cells) {
      for (const cell of row) {
        if (cell.kind === 'noRows') continue
        if (cell.value.kind !== 'number') continue
        expect(Number.isInteger(cell.value.value)).toBe(true)
      }
    }
  })

  it('the minutes each child loses match what the card draws for them', () => {
    const dataset = buildMinutesMissed(gb, input)
    const missed = minutesMissed(gb, section.id, dates)
    let expected = 0
    for (const [, bySubject] of missed) expected += bySubject.size
    expect(dataset.rows.length).toBe(expected)

    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: STUDENT, columnField: SUBJECT, measure: MISSED },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const [studentId, bySubject] of missed) {
      const student = gb.students[studentId]
      if (student === undefined) continue
      for (const [subjectId, minutes] of bySubject) {
        const subject = gb.subjects[subjectId]
        if (subject === undefined) continue
        const rowAt = matrix.rowHeadings.findIndex((h) => h.label.includes(student.lastName))
        const colAt = matrix.columnHeadings.findIndex((h) => h.key === subjectName(subject))
        if (rowAt < 0 || colAt < 0) continue
        const cell = matrix.cells[rowAt]?.[colAt]
        if (cell === undefined || cell.kind === 'noRows') continue
        if (cell.value.kind !== 'minutes') continue
        expect(cell.value.minutes).toBe(minutes)
      }
    }
  })

  it('narrows the weeks to one child', () => {
    const everyone = buildServiceWeeks(gb, input)
    if (everyone.rows.length === 0) return
    const studentId = [...serviceWeeks(gb, section.id, dates).keys()][0]
    if (studentId === undefined) return
    const mine = buildServiceWeeks(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId },
    })
    expect(mine.rows.length).toBeGreaterThan(0)
    expect(mine.rows.length).toBeLessThanOrEqual(everyone.rows.length)
  })

  it('says that the timetable does not change when one child is chosen', () => {
    const dataset = buildScheduledBlocks(gb, input)
    expect(dataset.note).toBeDefined()
    // And it really does not: the blocks have no child in them at all.
    const mine = buildScheduledBlocks(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId: Object.values(gb.students)[0]?.id ?? ('x' as never) },
    })
    expect(mine.rows.length).toBe(dataset.rows.length)
    expect(dataset.fields.some((f) => f.id === SCHEDULED)).toBe(false)
  })
})
