import { describe, expect, it } from 'vitest'

import { behaviorTrends } from '@/domain/compute/behaviors'
import { everyDate } from '@/domain/dates'
import { buildBehaviorEpisodes, buildBehaviorRecords } from '@/domain/explore/builders/behaviors'
import { NO_VALUE } from '@/domain/explore/filter'
import { fieldId } from '@/domain/explore/field'
import { type PivotCell, pivot } from '@/domain/explore/pivot'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook, Rounding, Section } from '@/domain/schema'

// The suite that earns the deletions.
//
// Five of the seven tables the Trends tab used to hand-write are gone, and the claim is
// that each was a grouping of one behavior log. A claim like that is worth nothing as a
// comment, so each one is asserted against the compute function the deleted table drew
// from: if the pivot and behaviorTrends ever disagree, one of them is wrong and this says
// which grouping it was.

const rounding: Rounding = { decimals: 0 }

const WEEK = fieldId('week')
const WEEKDAY = fieldId('weekday')
const HOUR = fieldId('hour')
const BEHAVIOR = fieldId('behavior')
const KIND = fieldId('kind')
const ANTECEDENT = fieldId('antecedent')
const RECORDS = fieldId('records')

function aClass(): { gb: Gradebook; section: Section } {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  return { gb, section }
}

function figure(cell: PivotCell | undefined): number | undefined {
  if (cell === undefined || cell.kind === 'noRows') return undefined
  const value = cell.value
  return value.kind === 'number' ? value.value : undefined
}

describe('the behavior log, grouped the ways the old tables grouped it', () => {
  const { gb, section } = aClass()
  const dataset = buildBehaviorRecords(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })
  const summary = behaviorTrends(gb, section.id, everyDate, {})

  it('has a row for every record in the class', () => {
    expect(dataset.rows.length).toBe(summary.total)
  })

  // "By week" is the one of the five this table no longer answers.
  //
  // The week column went at the teacher's request -- a date and a week of that date beside
  // each other read as one column too many. The week bars on the chart are untouched, and
  // this is the record that the table gave something up: grouping by date still works, and
  // grouping by week does not, because there is no week to group by.
  it('no longer offers a week to group by', () => {
    expect(dataset.fields.some((f) => f.id === WEEK)).toBe(false)
    expect(
      pivot(
        dataset,
        dataset.rows,
        { rowField: WEEK, columnField: KIND, measure: RECORDS },
        rounding,
        'None',
      ),
    ).toBeUndefined()
    // And the chart still has its days, which is where that reading lives now.
    expect(summary.days.length).toBeGreaterThan(0)
  })

  // "Behaviors": one row per behavior, and how many.
  it('by behavior, matches the tallies and sums to every naming', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: BEHAVIOR, columnField: undefined, measure: RECORDS },
      rounding,
      'None',
    )
    expect(matrix).toBeDefined()
    if (matrix === undefined) return
    for (const tally of summary.behaviors) {
      const at = matrix.rowHeadings.findIndex((h) => h.key === tally.id)
      expect(at, tally.name).toBeGreaterThanOrEqual(0)
      expect(figure(matrix.cells[at]?.[0])).toBe(tally.count)
    }
    // A record naming two behaviors is counted under each, so the column adds up to every
    // naming rather than to the number of records. That is what behaviorsNamed counts.
    const named = matrix.rowHeadings.reduce(
      (total, _, at) => total + (figure(matrix.cells[at]?.[0]) ?? 0),
      0,
    )
    expect(named).toBe(summary.behaviorsNamed)

    // And the warning is about what actually happened rather than about what the column
    // could do. This fixture names one behavior per record, so the totals do add up and a
    // teacher is told nothing; the pivot's own tests cover the case where they do not.
    const doubleCounted = Object.values(gb.behaviorRecords).some((r) => r.behaviorIds.length > 1)
    expect(matrix.fannedOut).toBe(doubleCounted)
  })

  // "Antecedents": one row per antecedent.
  it('by antecedent, matches the antecedent tallies', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: ANTECEDENT, columnField: undefined, measure: RECORDS },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const tally of summary.antecedents) {
      const at = matrix.rowHeadings.findIndex((h) => h.key === tally.id)
      expect(at, tally.name).toBeGreaterThanOrEqual(0)
      expect(figure(matrix.cells[at]?.[0])).toBe(tally.count)
    }
  })

  // "Day of the week": every Monday in the span added together.
  it('by day of the week, matches the weekday bars', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: WEEKDAY, columnField: undefined, measure: RECORDS },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const day of summary.weekdays) {
      if (day.count === 0) continue
      const at = matrix.rowHeadings.findIndex((h) => h.key === String(day.weekday))
      expect(at, `weekday ${String(day.weekday)}`).toBeGreaterThanOrEqual(0)
      expect(figure(matrix.cells[at]?.[0])).toBe(day.count)
    }
  })

  // "Time of day": one row per hour, and the records with no time on them counted apart.
  it('by hour, matches the hour bars and counts the untimed records on their own', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: HOUR, columnField: undefined, measure: RECORDS },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const hour of summary.hours) {
      const at = matrix.rowHeadings.findIndex((h) => h.key === String(hour.hour))
      expect(at, `hour ${String(hour.hour)}`).toBeGreaterThanOrEqual(0)
      expect(figure(matrix.cells[at]?.[0])).toBe(hour.count)
    }
    // The old table dropped these and said so in a line underneath. Here they are a row,
    // which is the point: a record with no time on it is still a record.
    const untimed = matrix.rowHeadings.findIndex((h) => h.key === NO_VALUE)
    if (summary.untimed > 0) {
      expect(untimed).toBeGreaterThanOrEqual(0)
      expect(figure(matrix.cells[untimed]?.[0])).toBe(summary.untimed)
    }
  })

  it('narrows to one child the way the chart does', () => {
    const studentId = Object.values(gb.students)[0]?.id
    if (studentId === undefined) throw new Error('the fixture has a roster')
    const mine = buildBehaviorRecords(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId },
    })
    const theirs = behaviorTrends(gb, section.id, everyDate, { studentId })
    expect(mine.rows.length).toBe(theirs.total)
  })
})

// The same agreement for the log counted in episodes: the table of episodes, grouped by
// day and by hour, says what the charts say when they count episodes.
describe('the behavior log in episodes, grouped the ways the charts group it', () => {
  const { gb, section } = aClass()
  // The widest gap, so the sample class's records join into episodes at all.
  const counting = { kind: 'episodes', gapMinutes: 240 } as const
  const dataset = buildBehaviorEpisodes(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
    behaviorCounting: counting,
  })
  const summary = behaviorTrends(gb, section.id, everyDate, {}, counting)
  const EPISODES = fieldId('episodes')

  it('has a row for every episode, holding every record between them', () => {
    expect(dataset.rows.length).toBe(summary.units.length)
    const held = dataset.rows.reduce((sum, row) => {
      const cell = row.cells.get(RECORDS)
      return sum + (cell?.kind === 'number' ? cell.value : 0)
    }, 0)
    expect(held).toBe(summary.total)
    // The sample class has records close enough together to join, or this proves nothing.
    expect(summary.units.length).toBeLessThan(summary.total)
  })

  it('by day of the week and by hour, matches the charts', () => {
    for (const [field, points] of [
      [WEEKDAY, summary.weekdays.map((d) => [String(d.weekday), d.count] as const)],
      [HOUR, summary.hours.map((h) => [String(h.hour), h.count] as const)],
    ] as const) {
      const matrix = pivot(
        dataset,
        dataset.rows,
        { rowField: field, columnField: undefined, measure: EPISODES },
        rounding,
        'None',
      )
      if (matrix === undefined) throw new Error('the pivot is defined')
      for (const [key, n] of points) {
        if (n === 0) continue
        const at = matrix.rowHeadings.findIndex((h) => h.key === key)
        expect(at, `${String(field)} ${key}`).toBeGreaterThanOrEqual(0)
        expect(figure(matrix.cells[at]?.[0])).toBe(n)
      }
    }
  })
})
