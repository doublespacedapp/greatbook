import { describe, expect, it } from 'vitest'

import { everyDate, timeOfDay } from '@/domain/dates'
import { buildBehaviorRecords } from '@/domain/explore/builders/behaviors'
import { cellOf } from '@/domain/explore/dataset'
import { fieldId } from '@/domain/explore/field'
import { applyFilters } from '@/domain/explore/filter'
import { buildElementaryGradebook } from '@/domain/fixtures'

// Narrowing the behavior log to a stretch of one day.
//
// The column holds the hour a record sits in rather than the minute it was noted at, which
// is what the hour bars on the card have always counted. The filter therefore reads both
// ends of the range to the hour too, and these are the cases that say so: an end typed at
// half past includes the whole hour it falls in, and a record with no time on it is left out
// the way an undated row is left out of a stretch of the calendar.

const HOUR = fieldId('hour')

function aLog() {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  return buildBehaviorRecords(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })
}

// The hour each surviving row sits in, so a case can state what it expects rather than a
// count that changes when the fixture does.
function hours(dataset: ReturnType<typeof aLog>, from: string | undefined, to: string | undefined) {
  const kept = applyFilters(dataset, dataset.rows, [
    {
      kind: 'clock',
      fieldId: HOUR,
      from: from === undefined ? undefined : timeOfDay(from),
      to: to === undefined ? undefined : timeOfDay(to),
    },
  ])
  return kept.map((row) => {
    const cell = cellOf(row, HOUR)
    return cell.kind === 'number' ? cell.value : undefined
  })
}

describe('narrowing a column of hours', () => {
  const dataset = aLog()

  it('has timed and untimed records to tell apart', () => {
    const all = dataset.rows.map((row) => cellOf(row, HOUR).kind)
    expect(all).toContain('number')
    expect(all).toContain('blank')
  })

  it('keeps only the hours inside the range, both ends counted in', () => {
    expect(
      hours(dataset, '10:00', '12:00').every((h) => h !== undefined && h >= 10 && h <= 12),
    ).toBe(true)
    // Inclusive at both ends, because a teacher asking for ten to twelve means all three
    // hours. An exclusive end would quietly drop the hour they named.
    const wide = hours(dataset, '00:00', '23:00')
    const timed = dataset.rows.filter((row) => cellOf(row, HOUR).kind === 'number')
    expect(wide.length).toBe(timed.length)
  })

  it('leaves out the records with no time on them', () => {
    expect(hours(dataset, '00:00', '23:00').every((h) => h !== undefined)).toBe(true)
  })

  it('reads an end typed at half past as the hour it falls in', () => {
    // 10:30 and 10:00 ask the same question of a column that holds whole hours, which is
    // what the note under the two boxes says. If these ever differ, the picker is promising
    // a precision the figures underneath do not have.
    expect(hours(dataset, '10:30', undefined)).toEqual(hours(dataset, '10:00', undefined))
    expect(hours(dataset, undefined, '10:30')).toEqual(hours(dataset, undefined, '10:00'))
  })

  it('narrows nothing while both ends are open', () => {
    const kept = applyFilters(dataset, dataset.rows, [
      { kind: 'clock', fieldId: HOUR, from: undefined, to: undefined },
    ])
    expect(kept.length).toBe(dataset.rows.length)
  })

  it('narrows to one end on its own', () => {
    const after = hours(dataset, '12:00', undefined)
    expect(after.every((h) => h !== undefined && h >= 12)).toBe(true)
    const before = hours(dataset, undefined, '11:00')
    expect(before.every((h) => h !== undefined && h <= 11)).toBe(true)
    expect(after.length + before.length).toBe(
      dataset.rows.filter((row) => cellOf(row, HOUR).kind === 'number').length,
    )
  })
})
