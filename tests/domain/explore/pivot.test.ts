import { describe, expect, it } from 'vitest'

import type { Dataset, Row } from '@/domain/explore/dataset'
import { type CellValue, type FieldId, fieldId } from '@/domain/explore/field'
import { pivot } from '@/domain/explore/pivot'
import type { Rounding } from '@/domain/schema'

const rounding: Rounding = { decimals: 0 }

const DAY = fieldId('day')
const KIND = fieldId('kind')
const TAGS = fieldId('tags')
const SCORE = fieldId('score')
const COUNT = fieldId('count')
const MINUTES = fieldId('minutes')

function text(value: string): CellValue {
  return { kind: 'text', text: value }
}

function multi(...labels: string[]): CellValue {
  return {
    kind: 'multi',
    parts: labels.map((label) => ({ key: label, label })),
    text: labels.join(', '),
  }
}

function row(key: string, cells: Record<string, CellValue>): Row {
  return { key, cells: new Map(Object.entries(cells) as [FieldId, CellValue][]) }
}

// A dataset shaped only to exercise the pivot: two dimensions, one that fans out, and
// three measures that combine three different ways.
function aDataset(rows: readonly Row[]): Dataset {
  return {
    id: 'behaviorRecords',
    title: 'Records',
    grain: 'One record.',
    note: undefined,
    fields: [
      { role: 'dimension', id: DAY, label: 'Day', kind: 'text', fanOut: false },
      { role: 'dimension', id: KIND, label: 'Kind', kind: 'text', fanOut: false },
      { role: 'dimension', id: TAGS, label: 'Tags', kind: 'multi', fanOut: true },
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
        id: COUNT,
        label: 'Records',
        kind: 'number',
        aggregate: 'count',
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

const noValue = 'None'

describe('rows by columns by one measure', () => {
  it('puts each row in the cell its two dimensions name', () => {
    const dataset = aDataset([
      row('a', {
        day: text('Mon'),
        kind: text('Interfering'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
      row('b', {
        day: text('Mon'),
        kind: text('Desired'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
      row('c', {
        day: text('Tue'),
        kind: text('Interfering'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: KIND, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix).toBeDefined()
    expect(matrix?.rowHeadings.map((h) => h.label)).toEqual(['Mon', 'Tue'])
    expect(matrix?.columnHeadings.map((h) => h.label)).toEqual(['Interfering', 'Desired'])
    expect(matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 1 })
  })

  // The distinction the whole file exists to keep.
  it('leaves a cell with no rows behind it empty rather than zero', () => {
    const dataset = aDataset([
      row('a', {
        day: text('Mon'),
        kind: text('Interfering'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
      row('b', {
        day: text('Tue'),
        kind: text('Desired'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: KIND, measure: COUNT },
      rounding,
      noValue,
    )
    // Monday had nothing desired, so that cell is empty and not a zero.
    expect(matrix?.cells[0]?.[1]).toEqual({ kind: 'noRows' })
  })

  it('gives a real zero where rows are present and add to nothing', () => {
    const dataset = aDataset([
      row('a', { day: text('Fri'), minutes: { kind: 'minutes', minutes: 0, text: '0' } }),
      row('b', { day: text('Fri'), minutes: { kind: 'minutes', minutes: 0, text: '0' } }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: undefined, measure: MINUTES },
      rounding,
      noValue,
    )
    expect(matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 2 })
    expect(matrix?.cells[0]?.[0]).toHaveProperty('value.minutes', 0)
  })

  // An average of nothing is not zero, but a count of rows that carried no figure is a
  // real count: the question count answers is how many things happened.
  it('is empty for an average over rows that carried no figure, and a count for a count', () => {
    const dataset = aDataset([row('a', { day: text('Mon') }), row('b', { day: text('Mon') })])
    const averaged = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: undefined, measure: SCORE },
      rounding,
      noValue,
    )
    expect(averaged?.cells[0]?.[0]).toEqual({ kind: 'noRows' })
    const counted = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(counted?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 2 })
  })

  // The mean-of-means trap. Monday holds one score and Tuesday holds three, so averaging
  // the two cells would weight one mark as heavily as three.
  it('totals the facts underneath rather than the cells above', () => {
    const at = (fraction: number): CellValue => ({ kind: 'percent', fraction, text: '' })
    const dataset = aDataset([
      row('a', { day: text('Mon'), kind: text('x'), score: at(1) }),
      row('b', { day: text('Tue'), kind: text('y'), score: at(0) }),
      row('c', { day: text('Tue'), kind: text('y'), score: at(0) }),
      row('d', { day: text('Tue'), kind: text('y'), score: at(0) }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: KIND, columnField: DAY, measure: SCORE },
      rounding,
      noValue,
    )
    // The mean of all four facts is 0.25, not the 0.5 that averaging the two cells gives.
    expect(matrix?.grandTotal).toHaveProperty('value.fraction', 0.25)
  })

  it('counts a fanned row once for each value it names, and says that it did', () => {
    const dataset = aDataset([
      row('a', {
        day: text('Mon'),
        tags: multi('Calling out', 'Leaving'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: TAGS, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix?.rowHeadings.map((h) => h.label)).toEqual(['Calling out', 'Leaving'])
    expect(matrix?.fannedOut).toBe(true)
    // One record, counted under each of the two behaviors it named.
    expect(matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 1 })
    expect(matrix?.cells[1]?.[0]).toMatchObject({ kind: 'value', n: 1 })
    // And the grand total is still the one record, because it aggregates the rows.
    expect(matrix?.grandTotal).toMatchObject({ kind: 'value', n: 1 })
  })

  it('gives a row with nothing in the grouped column its own bucket', () => {
    const dataset = aDataset([
      row('a', { day: text('Mon'), count: { kind: 'number', value: 1, text: '1' } }),
      row('b', {
        day: text('Mon'),
        tags: multi('Leaving'),
        count: { kind: 'number', value: 1, text: '1' },
      }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: TAGS, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix?.rowHeadings.map((h) => h.label)).toContain('None')
  })

  it('refuses a measure as the row field and a dimension as the value', () => {
    const dataset = aDataset([row('a', { day: text('Mon') })])
    expect(
      pivot(
        dataset,
        dataset.rows,
        { rowField: SCORE, columnField: undefined, measure: COUNT },
        rounding,
        noValue,
      ),
    ).toBeUndefined()
    expect(
      pivot(
        dataset,
        dataset.rows,
        { rowField: DAY, columnField: undefined, measure: DAY },
        rounding,
        noValue,
      ),
    ).toBeUndefined()
  })
})

// A column of words that stands for a quantity: the day of the week, whose cells carry the
// day's place in the school week under the name of it.
//
// The band order was whatever order the rows happened to arrive in, and clicking to sort it
// ordered the words -- so a summary by day ran Friday, Monday, Thursday, Tuesday, Wednesday.
// A teacher reading Tuesday between Thursday and Wednesday is reading a table that looks
// broken, and the quantity to order by was in the cell the whole time.
describe('the order the bands of an axis come out in', () => {
  const WEEKDAY = fieldId('weekday')

  // Monday is 1 through Friday 5, which is what weekdayOrder gives: the school week, not a
  // week beginning on Sunday.
  function day(place: number, name: string): CellValue {
    return { kind: 'number', value: place, text: name }
  }

  function week(rows: readonly Row[]): Dataset {
    const base = aDataset(rows)
    return {
      ...base,
      fields: [
        ...base.fields,
        { role: 'dimension', id: WEEKDAY, label: 'Day of the week', kind: 'number', fanOut: false },
      ],
    }
  }

  it('runs a day-of-the-week axis in the order of the week, whatever order the rows arrived in', () => {
    const one = { kind: 'number' as const, value: 1, text: '1' }
    const dataset = week([
      row('a', { weekday: day(4, 'Thursday'), count: one }),
      row('b', { weekday: day(1, 'Monday'), count: one }),
      row('c', { weekday: day(5, 'Friday'), count: one }),
      row('d', { weekday: day(2, 'Tuesday'), count: one }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: WEEKDAY, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix?.rowHeadings.map((h) => h.label)).toEqual([
      'Monday',
      'Tuesday',
      'Thursday',
      'Friday',
    ])
  })

  it('keeps a plain column of words in the order the rows were already sorted into', () => {
    // Not alphabetical: the rows reaching a pivot have been put in the teacher's chosen
    // order, and re-sorting the words here would overrule the sort on the table.
    const one = { kind: 'number' as const, value: 1, text: '1' }
    const dataset = aDataset([
      row('a', { day: text('Wed'), count: one }),
      row('b', { day: text('Mon'), count: one }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: DAY, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix?.rowHeadings.map((h) => h.label)).toEqual(['Wed', 'Mon'])
  })

  it('leaves the band for no value at the end, where every blank goes', () => {
    const one = { kind: 'number' as const, value: 1, text: '1' }
    const dataset = week([
      row('a', { weekday: day(5, 'Friday'), count: one }),
      row('b', { count: one }),
      row('c', { weekday: day(1, 'Monday'), count: one }),
    ])
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: WEEKDAY, columnField: undefined, measure: COUNT },
      rounding,
      noValue,
    )
    expect(matrix?.rowHeadings.map((h) => h.label)).toEqual(['Monday', 'Friday', noValue])
  })
})
