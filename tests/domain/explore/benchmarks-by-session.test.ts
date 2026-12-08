import { describe, expect, it } from 'vitest'

import { everyDate } from '@/domain/dates'
import { buildBenchmarkResults } from '@/domain/explore/builders/benchmarks'
import { fieldId } from '@/domain/explore/field'
import { summarize } from '@/domain/explore/summary'
import { GradebookBuilder } from '@/domain/fixtures'
import type { Rounding } from '@/domain/schema'
import { type TableViewState, defaultsFor, derive } from '@/ui/trends/table/view'

// A benchmark score belongs to one session.
//
// Ana read 40 words a minute in the autumn and 100 in the spring. The summary by child used
// to put 70 in her cell: a score she did not have on either day, drawn the same way as a
// real one. The numbers here are far enough apart that an average cannot be mistaken for
// either sitting.

const rounding: Rounding = { decimals: 0 }

const STUDENT = fieldId('student')
const BENCHMARK = fieldId('benchmark')
const SITTING = fieldId('sitting')
const SCORE = fieldId('score')
const SITTINGS = fieldId('sittings')

function setup(scope: 'class' | 'student' = 'class') {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(section, [ana, ben])
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands: [
      { label: 'Below benchmark', minScore: 0 },
      { label: 'At benchmark', minScore: 70 },
    ],
    unit: 'wcpm',
    standards: [],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  const spring = b.benchmarkWindow(orf, 'Spring', '2027-05-02')
  b.benchmarkResult(ana, autumn, 40)
  b.benchmarkResult(ana, spring, 100)
  b.benchmarkResult(ben, autumn, 60)
  b.benchmarkResult(ben, spring, 80)
  const dataset = buildBenchmarkResults(b.build(), {
    sectionId: section.id,
    range: everyDate,
    scope: scope === 'class' ? { kind: 'class' } : { kind: 'student', studentId: ana.id },
  })
  return { dataset }
}

const oneBenchmark = { fieldId: BENCHMARK, kind: 'oneOf', keys: ['DIBELS ORF'] } as const

describe('a summary of benchmark scores', () => {
  const { dataset } = setup()
  const viewOf = (over: Partial<TableViewState> = {}) =>
    derive(
      dataset,
      {
        ...defaultsFor(dataset, 'pivoted'),
        pivot: { rowField: STUDENT, columnField: undefined, measure: SCORE },
        filters: [oneBenchmark],
        ...over,
      },
      rounding,
    )

  it('declines to average a child across sessions, and asks for the session', () => {
    const view = viewOf()
    expect(view.matrix).toBeUndefined()
    expect(view.unsettled?.id).toBe(SITTING)
  })

  it('asks for the benchmark before the session', () => {
    expect(viewOf({ filters: [] }).unsettled?.id).toBe(BENCHMARK)
  })

  it('draws each session in a column of its own', () => {
    const view = viewOf({ pivot: { rowField: STUDENT, columnField: SITTING, measure: SCORE } })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix?.columnHeadings.map((h) => h.label)).toEqual(['Autumn', 'Spring'])
    // Ana's two scores, each as it was recorded.
    expect(view.matrix?.cells[0]).toMatchObject([
      { kind: 'value', n: 1, value: { value: 40 } },
      { kind: 'value', n: 1, value: { value: 100 } },
    ])
  })

  it('draws one session once it is narrowed to', () => {
    const view = viewOf({
      filters: [oneBenchmark, { fieldId: SITTING, kind: 'oneOf', keys: ['Spring'] }],
    })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', value: { value: 100 } })
  })

  it('still averages the class within one session', () => {
    // Children pooled inside a sitting is a class average, which is a real figure.
    const view = viewOf({ pivot: { rowField: SITTING, columnField: undefined, measure: SCORE } })
    expect(view.matrix?.cells.map((row) => row[0])).toMatchObject([
      { kind: 'value', n: 2, value: { value: 50 } },
      { kind: 'value', n: 2, value: { value: 90 } },
    ])
  })

  it('counts results across sessions without asking, because a count pools', () => {
    const view = viewOf({
      filters: [],
      pivot: { rowField: STUDENT, columnField: undefined, measure: SITTINGS },
    })
    expect(view.unsettled).toBeUndefined()
    expect(view.matrix?.cells[0]?.[0]).toMatchObject({ kind: 'value', n: 2 })
  })

  it('opens with the sessions across the top', () => {
    expect(defaultsFor(dataset, 'pivoted').pivot).toEqual({
      rowField: STUDENT,
      columnField: SITTING,
      measure: SCORE,
    })
  })

  it('opens on a table that can be drawn when one child is read', () => {
    const one = setup('student').dataset
    const opened = defaultsFor(one, 'pivoted')
    expect(opened.pivot).toEqual({ rowField: BENCHMARK, columnField: SITTING, measure: SCORE })
    expect(derive(one, opened, rounding).matrix).toBeDefined()
  })
})

describe('chosen benchmark rows', () => {
  const { dataset } = setup()
  const scoreOf = (keys: (key: string) => boolean) =>
    summarize(
      dataset,
      dataset.rows.filter((row) => keys(row.key)),
      rounding,
    ).measures.find((m) => m.fieldId === SCORE)

  it('averages rows from one session', () => {
    const score = scoreOf((key) => key.endsWith('autumn'))
    expect(score?.n).toBe(2)
    expect(score?.mean).toMatchObject({ value: 50 })
  })

  it('offers no average over rows from two sessions', () => {
    expect(scoreOf(() => true)).toBeUndefined()
  })
})
