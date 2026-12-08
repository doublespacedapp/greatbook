import { describe, expect, it } from 'vitest'

import type { Dataset, Row } from '@/domain/explore/dataset'
import { NO_VALUE, applyFilters, valuesOf } from '@/domain/explore/filter'
import { type CellValue, type FieldId, fieldId, sortValueOf } from '@/domain/explore/field'
import { sortRows } from '@/domain/explore/sort'
import { summarize } from '@/domain/explore/summary'
import { calendarDate } from '@/domain/dates'
import type { Rounding } from '@/domain/schema'

const rounding: Rounding = { decimals: 0 }

const NAME = fieldId('name')
const DATE = fieldId('date')
const TAGS = fieldId('tags')
const SCORE = fieldId('score')
const MINUTES = fieldId('minutes')

function row(key: string, cells: Record<string, CellValue>): Row {
  return { key, cells: new Map(Object.entries(cells) as [FieldId, CellValue][]) }
}

const text = (t: string): CellValue => ({ kind: 'text', text: t })
const on = (iso: string): CellValue => ({ kind: 'date', date: calendarDate(iso), text: iso })
const pct = (fraction: number): CellValue => ({ kind: 'percent', fraction, text: '' })
const mins = (minutes: number): CellValue => ({ kind: 'minutes', minutes, text: String(minutes) })
const multi = (...labels: string[]): CellValue => ({
  kind: 'multi',
  parts: labels.map((label) => ({ key: label, label })),
  text: labels.join(', '),
})

function aDataset(rows: readonly Row[]): Dataset {
  return {
    id: 'scores',
    title: 'Scores',
    grain: 'One score.',
    note: undefined,
    fields: [
      { role: 'dimension', id: NAME, label: 'Student', kind: 'text', fanOut: false },
      { role: 'dimension', id: DATE, label: 'Date', kind: 'date', fanOut: false },
      { role: 'dimension', id: TAGS, label: 'Standards', kind: 'multi', fanOut: true },
      {
        role: 'measure',
        id: SCORE,
        label: 'Score',
        kind: 'percent',
        aggregate: 'mean',
        windowed: false,
      },
      {
        role: 'measure',
        id: MINUTES,
        label: 'Minutes',
        kind: 'minutes',
        aggregate: 'sum',
        windowed: false,
      },
    ],
    rows,
  }
}

describe('ordering rows', () => {
  // The bug a cell carrying both its quantity and its words exists to prevent: as text,
  // "Oct 16" files before "Sep 3".
  it('sorts a date column by the date and not by the words', () => {
    const rows = [row('a', { date: on('2026-10-16') }), row('b', { date: on('2026-09-03') })]
    const sorted = sortRows(rows, [{ fieldId: DATE, direction: 'asc' }])
    expect(sorted.map((r) => r.key)).toEqual(['b', 'a'])
  })

  // "Not recorded" is not a small number, so a teacher sorting to find the lowest marks
  // must not be handed the children nobody has marked.
  it('leaves blanks last whichever way the column points', () => {
    const rows = [row('a', {}), row('b', { score: pct(0.9) }), row('c', { score: pct(0.1) })]
    expect(sortRows(rows, [{ fieldId: SCORE, direction: 'asc' }]).map((r) => r.key)).toEqual([
      'c',
      'b',
      'a',
    ])
    expect(sortRows(rows, [{ fieldId: SCORE, direction: 'desc' }]).map((r) => r.key)).toEqual([
      'b',
      'c',
      'a',
    ])
  })

  it('is stable in what the keys do not decide', () => {
    const rows = [
      row('a', { name: text('Chen'), score: pct(0.5) }),
      row('b', { name: text('Chen'), score: pct(0.9) }),
      row('c', { name: text('Chen'), score: pct(0.1) }),
    ]
    const sorted = sortRows(rows, [{ fieldId: NAME, direction: 'asc' }])
    expect(sorted.map((r) => r.key)).toEqual(['a', 'b', 'c'])
  })

  it('has no sort value for a multi cell naming nothing', () => {
    expect(sortValueOf(multi())).toBeUndefined()
  })
})

describe('narrowing a dataset', () => {
  const rows = [
    row('a', { name: text('Chen'), tags: multi('RL.3.1', 'RL.3.2') }),
    row('b', { name: text('Diaz'), tags: multi('RL.3.1') }),
    row('c', { name: text('Ellis') }),
  ]
  const dataset = aDataset(rows)

  it('keeps a row naming any of the values asked for', () => {
    const kept = applyFilters(dataset, rows, [{ kind: 'oneOf', fieldId: TAGS, keys: ['RL.3.2'] }])
    expect(kept.map((r) => r.key)).toEqual(['a'])
  })

  it('ands across columns and ors within one', () => {
    const kept = applyFilters(dataset, rows, [
      { kind: 'oneOf', fieldId: TAGS, keys: ['RL.3.1'] },
      { kind: 'oneOf', fieldId: NAME, keys: ['Chen', 'Diaz'] },
    ])
    expect(kept.map((r) => r.key)).toEqual(['a', 'b'])
  })

  it('can ask for the rows with nothing in a column', () => {
    const kept = applyFilters(dataset, rows, [{ kind: 'oneOf', fieldId: TAGS, keys: [NO_VALUE] }])
    expect(kept.map((r) => r.key)).toEqual(['c'])
  })

  // What lets a teacher change what they are looking at with a narrowing still up.
  it('drops a filter naming a column this dataset does not have', () => {
    const kept = applyFilters(dataset, rows, [
      { kind: 'oneOf', fieldId: fieldId('nothing-like-this'), keys: ['x'] },
    ])
    expect(kept).toHaveLength(3)
  })

  // A record naming two standards adds one to each, so a fanned column's counts add up to
  // more than the table holds. The same double-count the behavior tallies always showed.
  it('counts rows per value, fanning a multi column out', () => {
    const values = valuesOf(rows, TAGS, 'None')
    expect(values.find((v) => v.key === 'RL.3.1')?.count).toBe(2)
    expect(values.find((v) => v.key === 'RL.3.2')?.count).toBe(1)
    expect(values.find((v) => v.key === NO_VALUE)?.label).toBe('None')
  })

  it('offers only the values actually present', () => {
    expect(valuesOf(rows, NAME, 'None').map((v) => v.key)).toEqual(['Chen', 'Diaz', 'Ellis'])
  })
})

describe('what a chosen set of rows adds up to', () => {
  const dataset = aDataset([])

  // Nothing chosen is not a choice of nothing: "0 average" over an untouched table would
  // be a figure about no children at all.
  it('gives no measures for an empty choice', () => {
    expect(summarize(dataset, [], rounding)).toEqual({ chosen: 0, measures: [] })
  })

  it('leads with the figure the column declares, not one the teacher picked', () => {
    const chosen = [
      row('a', { score: pct(0.8), minutes: mins(30) }),
      row('b', { score: pct(1), minutes: mins(30) }),
    ]
    const summary = summarize(dataset, chosen, rounding)
    const score = summary.measures.find((m) => m.fieldId === SCORE)
    const minutes = summary.measures.find((m) => m.fieldId === MINUTES)
    // Score averages, so it leads with the mean.
    expect(score?.headline).toHaveProperty('fraction', 0.9)
    // Minutes add up, so they lead with the total.
    expect(minutes?.headline).toHaveProperty('minutes', 60)
  })

  it('counts the rows that carried a figure apart from the rows that did not', () => {
    const chosen = [row('a', { score: pct(0.5) }), row('b', {})]
    const score = summarize(dataset, chosen, rounding).measures.find((m) => m.fieldId === SCORE)
    expect(score?.n).toBe(1)
    expect(score?.blanks).toBe(1)
  })

  it('leaves out a column nobody chose a figure in', () => {
    const chosen = [row('a', { score: pct(0.5) })]
    const summary = summarize(dataset, chosen, rounding)
    expect(summary.measures.map((m) => m.fieldId)).toEqual([SCORE])
  })
})

describe('narrowing a date column to a stretch of the calendar', () => {
  const rows = [
    row('a', { date: on('2026-09-01') }),
    row('b', { date: on('2026-09-15') }),
    row('c', { date: on('2026-10-01') }),
    row('d', {}),
  ]
  const dataset = aDataset(rows)

  it('keeps the rows between the two ends, both inclusive', () => {
    const kept = applyFilters(dataset, rows, [
      {
        kind: 'between',
        fieldId: DATE,
        from: calendarDate('2026-09-01'),
        to: calendarDate('2026-09-15'),
      },
    ])
    expect(kept.map((r) => r.key)).toEqual(['a', 'b'])
  })

  it('leaves either end open', () => {
    const since = applyFilters(dataset, rows, [
      { kind: 'between', fieldId: DATE, from: calendarDate('2026-09-15'), to: undefined },
    ])
    expect(since.map((r) => r.key)).toEqual(['b', 'c'])
    const upTo = applyFilters(dataset, rows, [
      { kind: 'between', fieldId: DATE, from: undefined, to: calendarDate('2026-09-01') },
    ])
    expect(upTo.map((r) => r.key)).toEqual(['a'])
  })

  // A teacher asking for the fortnight before a meeting is not asking for the work that was
  // never dated.
  it('leaves out a row with no date at all', () => {
    const kept = applyFilters(dataset, rows, [
      { kind: 'between', fieldId: DATE, from: calendarDate('2026-01-01'), to: undefined },
    ])
    expect(kept.map((r) => r.key)).not.toContain('d')
  })

  // It exists while the picker is open and nothing has been typed yet, and walking every
  // row against it would empty the table under the teacher mid-keystroke.
  it('narrows nothing while both ends are open', () => {
    const kept = applyFilters(dataset, rows, [
      { kind: 'between', fieldId: DATE, from: undefined, to: undefined },
    ])
    expect(kept).toHaveLength(4)
  })
})
