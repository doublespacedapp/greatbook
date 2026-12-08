import { describe, expect, it } from 'vitest'

import type { Dataset, Row } from '@/domain/explore/dataset'
import { type CellValue, type FieldId, fieldId } from '@/domain/explore/field'
import { summarize } from '@/domain/explore/summary'
import { dimensionsOf, groupableOf } from '@/domain/explore/dataset'
import type { Rounding } from '@/domain/schema'
import { type TableViewState, defaultsFor, derive, reconcile } from '@/ui/trends/table/view'

// A summary a teacher can work with the way they work with the details.
//
// The claim worth testing is not that the controls are drawn. It is that choosing a line of
// a summary means choosing the work behind it: a cell there is already an average, so a
// teacher choosing two lines and reading "82%" must be reading the average of the facts and
// not the average of two averages. Those two differ whenever the groups are unequal, which
// is what the class here is built to be.

const rounding: Rounding = { decimals: 0 }

const WHO = fieldId('who')
const SUBJECT = fieldId('subject')
const SCORE = fieldId('score')

const text = (t: string): CellValue => ({ kind: 'text', text: t })
const pct = (fraction: number): CellValue => ({ kind: 'percent', fraction, text: '' })

function row(key: string, who: string, subject: string, score: number): Row {
  return {
    key,
    cells: new Map<FieldId, CellValue>([
      [WHO, text(who)],
      [SUBJECT, text(subject)],
      [SCORE, pct(score)],
    ]),
  }
}

// Avery has four pieces of work and Blake has one. Their means are 0.5 and 1.0, so the mean
// of the two means is 0.75 while the mean of the five facts is 0.6 -- far enough apart that
// no rounding can hide which one was computed.
const dataset: Dataset = {
  id: 'scores',
  title: 'Marks',
  grain: 'One row for each piece of work.',
  note: undefined,
  fields: [
    { role: 'dimension', id: WHO, label: 'Student', kind: 'text', fanOut: false },
    { role: 'dimension', id: SUBJECT, label: 'Subject', kind: 'text', fanOut: false },
    {
      role: 'measure',
      id: SCORE,
      label: 'Score',
      kind: 'percent',
      aggregate: 'mean',
      windowed: false,
    },
  ],
  rows: [
    row('a1', 'Avery', 'Math', 0.2),
    row('a2', 'Avery', 'Math', 0.4),
    row('a3', 'Avery', 'Reading', 0.6),
    row('a4', 'Avery', 'Reading', 0.8),
    row('b1', 'Blake', 'Math', 1),
  ],
}

function summaryState(over: Partial<TableViewState> = {}): TableViewState {
  return {
    ...defaultsFor(dataset, 'pivoted'),
    pivot: { rowField: WHO, columnField: SUBJECT, measure: SCORE },
    ...over,
  }
}

describe('a summary of the marks', () => {
  it('gives every line the facts that went into it', () => {
    const view = derive(dataset, summaryState(), rounding)
    expect(view.bands.map((band) => band.key)).toEqual(['Avery', 'Blake'])
    expect(view.bands.map((band) => band.rows.length)).toEqual([4, 1])
  })

  it('counts a choice of lines over the facts and not over the cells', () => {
    const view = derive(dataset, summaryState(), rounding)
    const chosen = view.bands.flatMap((band) => band.rows)
    const summary = summarize(dataset, chosen, rounding)
    const score = summary.measures.find((m) => m.fieldId === SCORE)
    // 0.6 is the mean of the five facts. 0.75 would be the mean of Avery's 0.5 and Blake's
    // 1.0 -- the mean of means, which is the reading this whole arrangement exists to avoid.
    expect(score?.mean.kind === 'percent' ? score.mean.fraction : undefined).toBeCloseTo(0.6, 10)
    expect(score?.lowest.kind === 'percent' ? score.lowest.fraction : undefined).toBeCloseTo(
      0.2,
      10,
    )
    expect(score?.highest.kind === 'percent' ? score.highest.fraction : undefined).toBeCloseTo(
      1,
      10,
    )
  })

  it('offers a heading that can be ordered by and one that can be hidden', () => {
    const view = derive(dataset, summaryState(), rounding)
    // Column 0 is the words down the side: ordered by, and not hidden -- a summary whose
    // lines have no names is not a table.
    expect(view.heads[0]).toMatchObject({ canSort: true, canHide: false })
    // The rest are values spread across the top. Each is ordered by and can be hidden.
    expect(view.heads[1]).toMatchObject({ canSort: true, canHide: true })
    expect(view.heads[2]).toMatchObject({ canSort: true, canHide: true })
  })

  it('offers no heading that narrows, because a column here is a value', () => {
    const view = derive(dataset, summaryState(), rounding)
    // One heading for the names down the side and one for each subject across the top, so
    // there are headings here to have been given a funnel.
    expect(view.heads).toHaveLength(3)
    expect(view.matrix?.columnHeadings.map((h) => h.label)).toEqual(['Math', 'Reading'])
    // A funnel above "Math" would narrow the subject field -- deciding which columns there
    // are at all rather than narrowing the one it hangs on -- and the identical picker would
    // hang off every heading. A summary is narrowed from the rail instead.
    expect(view.heads.map((head) => head.filterField)).toEqual([undefined, undefined, undefined])
  })

  it('orders its lines by the figures in a column, and back again', () => {
    const names = (state: TableViewState) =>
      derive(dataset, state, rounding).bands.map((band) => band.key)
    // Column 1 is Math: Avery averages 0.3 there and Blake 1.0.
    expect(names(summaryState({ pivotSort: { column: 1, dir: 'asc' } }))).toEqual([
      'Avery',
      'Blake',
    ])
    expect(names(summaryState({ pivotSort: { column: 1, dir: 'desc' } }))).toEqual([
      'Blake',
      'Avery',
    ])
    expect(names(summaryState())).toEqual(['Avery', 'Blake'])
  })

  it('puts a line with nothing in the ordered column last, either way round', () => {
    // Blake has no reading work at all, so his Reading cell has no rows behind it. A blank
    // is not a low figure -- the rule sortRows keeps for the details.
    const at = (dir: 'asc' | 'desc') =>
      derive(dataset, summaryState({ pivotSort: { column: 2, dir } }), rounding).bands.map(
        (band) => band.key,
      )
    expect(at('asc')[1]).toBe('Blake')
    expect(at('desc')[1]).toBe('Blake')
  })

  it('drops a hidden column and still knows what it was called', () => {
    const view = derive(dataset, summaryState({ pivotHidden: ['Math'] }), rounding)
    expect(view.table.head).toEqual(['Student', 'Reading'])
    // Named, so the rail can offer it back as "Math" rather than as its key.
    expect(view.hiddenColumns).toEqual([{ key: 'Math', label: 'Math' }])
  })

  it('draws one row of figures when the side is left empty', () => {
    const view = derive(
      dataset,
      summaryState({ pivot: { rowField: undefined, columnField: SUBJECT, measure: SCORE } }),
      rounding,
    )
    expect(view.table.head).toEqual(['', 'Math', 'Reading'])
    expect(view.table.body.length).toBe(1)
  })
})

// Ordering the lines by the words down the side, where those words stand for a quantity.
//
// Column 0 is the row headings, and it ordered by the label. For a column of names that is
// right; for the day of the week it ran Friday, Monday, Thursday, Tuesday, Wednesday, which
// is a table that looks broken when a teacher presses the heading to fix it.
describe('ordering a summary by the column of headings', () => {
  const WEEKDAY = fieldId('weekday')
  const RECORDS = fieldId('records')

  // Monday is 1 through Friday 5: the school week, which is what weekdayOrder gives.
  const day = (place: number, name: string): CellValue => ({
    kind: 'number',
    value: place,
    text: name,
  })
  const one: CellValue = { kind: 'number', value: 1, text: '1' }

  const byDay: Dataset = {
    id: 'behaviorRecords',
    title: 'Records',
    grain: 'One record.',
    note: undefined,
    fields: [
      {
        role: 'dimension',
        id: WEEKDAY,
        label: 'Day of the week',
        kind: 'number',
        fanOut: false,
        picker: 'weekday',
      },
      {
        role: 'measure',
        id: RECORDS,
        label: 'Records',
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
    ],
    rows: [
      {
        key: 'r1',
        cells: new Map<FieldId, CellValue>([
          [WEEKDAY, day(4, 'Thursday')],
          [RECORDS, one],
        ]),
      },
      {
        key: 'r2',
        cells: new Map<FieldId, CellValue>([
          [WEEKDAY, day(1, 'Monday')],
          [RECORDS, one],
        ]),
      },
      {
        key: 'r3',
        cells: new Map<FieldId, CellValue>([
          [WEEKDAY, day(5, 'Friday')],
          [RECORDS, one],
        ]),
      },
      {
        key: 'r4',
        cells: new Map<FieldId, CellValue>([
          [WEEKDAY, day(2, 'Tuesday')],
          [RECORDS, one],
        ]),
      },
    ],
  }

  const daysIn = (dir?: 'asc' | 'desc') =>
    derive(
      byDay,
      {
        ...defaultsFor(byDay, 'pivoted'),
        pivot: { rowField: WEEKDAY, columnField: undefined, measure: RECORDS },
        ...(dir === undefined ? {} : { pivotSort: { column: 0, dir } }),
      },
      rounding,
    ).matrix?.rowHeadings.map((h) => h.label)

  it('runs the week forwards when the heading column is sorted up', () => {
    expect(daysIn('asc')).toEqual(['Monday', 'Tuesday', 'Thursday', 'Friday'])
  })

  it('runs it backwards the other way, rather than alphabetically backwards', () => {
    expect(daysIn('desc')).toEqual(['Friday', 'Thursday', 'Tuesday', 'Monday'])
  })
})

// A figure that cannot be pooled across a column, and one that can.
//
// The default summary is a score per child over everything they have done, which pooled
// Math with Reading and drew one number for it. Work in one subject is marked out of what
// that subject is marked out of, so that average is an average of two different things --
// the same objection the benchmarks dataset has always raised about two screeners.
//
// The rule is on the figure rather than on the table, which is the part worth holding:
// counting pieces of work pools perfectly safely across any number of subjects, because
// counting things does not care what they were marked out of.
describe('a summary across subjects', () => {
  const WORK = fieldId('work')

  // The same dataset as above, with a count beside the averaged score and the subject
  // column declared as the thing the score has to be settled against.
  const gated: Dataset = {
    ...dataset,
    fields: [
      ...dataset.fields.map((f) =>
        f.id === SCORE && f.role === 'measure' ? { ...f, settleFirst: [SUBJECT] } : f,
      ),
      {
        role: 'measure',
        id: WORK,
        label: 'Assignments',
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
    ],
  }

  const viewOf = (over: Partial<TableViewState> = {}) =>
    derive(
      gated,
      {
        ...defaultsFor(gated, 'pivoted'),
        pivot: { rowField: WHO, columnField: undefined, measure: SCORE },
        ...over,
      },
      rounding,
    )

  it('declines to average scores until a subject is settled, and says which column', () => {
    const view = viewOf()
    expect(view.matrix).toBeUndefined()
    expect(view.unsettled?.id).toBe(SUBJECT)
  })

  it('draws it once the subject is one of the axes', () => {
    // Every child down the side and every subject across the top: each cell is then one
    // subject, which is a reading a teacher may well want and is already sound.
    const view = viewOf({ pivot: { rowField: WHO, columnField: SUBJECT, measure: SCORE } })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix).toBeDefined()
  })

  it('draws it once the subject is narrowed to one', () => {
    const view = viewOf({ filters: [{ fieldId: SUBJECT, kind: 'oneOf', keys: ['Math'] }] })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix).toBeDefined()
  })

  it('still refuses it while two subjects are chosen', () => {
    const view = viewOf({
      filters: [{ fieldId: SUBJECT, kind: 'oneOf', keys: ['Math', 'Reading'] }],
    })
    expect(view.matrix).toBeUndefined()
  })

  it('counts pieces of work across subjects without asking, because a count pools', () => {
    const view = viewOf({ pivot: { rowField: WHO, columnField: undefined, measure: WORK } })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix).toBeDefined()
    // Avery has four pieces of work across two subjects, counted as four.
    expect(view.matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 4 })
  })
})

// Reading one child, Student is not a column worth grouping by.
//
// Its rows all name that child, so a summary down the side by Student is one row deep --
// and Student is the first dimension every dataset declares, which made it the default. A
// teacher switching to Summary while reading one child got a one-row table.
//
// The column itself stays. It is what names the child in the details and in the file that
// downloads, and a spreadsheet of one child's work with no name in it is worse than a
// column that repeats.
describe('a summary of one child', () => {
  const oneChild: Dataset = {
    ...dataset,
    fields: dataset.fields.map((f) => (f.id === WHO ? { ...f, groupable: false } : f)),
    rows: dataset.rows.filter((r) => r.cells.get(WHO)?.kind === 'text'),
  }

  it('keeps the column on the table', () => {
    expect(groupableOf(oneChild).map((f) => f.id)).not.toContain(WHO)
    expect(dimensionsOf(oneChild).map((f) => f.id)).toContain(WHO)
  })

  it('opens grouped by something that has more than one of itself', () => {
    expect(defaultsFor(oneChild, 'pivoted').pivot.rowField).toBe(SUBJECT)
  })

  it('drops a Student axis carried over from reading the whole class', () => {
    // The teacher had a summary by child, then switched to one child. The field still
    // exists on the dataset, so a check for "does this column exist" kept it.
    const carried: TableViewState = {
      ...defaultsFor(oneChild, 'pivoted'),
      pivot: { rowField: WHO, columnField: undefined, measure: SCORE },
    }
    expect(reconcile(oneChild, carried).pivot.rowField).toBe(SUBJECT)
  })
})
