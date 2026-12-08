import { describe, expect, it } from 'vitest'

import {
  bandFor,
  bandRange,
  bandsFor,
  benchmarkAxis,
  benchmarkDistribution,
  benchmarkFraction,
  benchmarkText,
  benchmarkTrend,
  moveChangesNothing,
  parseBenchmarkInput,
  whatAMoveChanges,
} from '@/domain/compute'
import { GradebookBuilder } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { BenchmarkBand } from '@/domain/schema'

// The ranges a second-grade oral reading fluency screener uses in the autumn, so the
// expected bands can be checked against what a teacher would say out loud.
const wellBelow: BenchmarkBand = { label: 'Well below benchmark', minScore: 0, color: '#e34948' }
const below: BenchmarkBand = { label: 'Below benchmark', minScore: 40, color: '#eb6834' }
const atBenchmark: BenchmarkBand = { label: 'At benchmark', minScore: 70, color: '#1baf7a' }
const above: BenchmarkBand = { label: 'Above benchmark', minScore: 95, color: '#2a78d6' }
const autumnBands: BenchmarkBand[] = [wellBelow, below, atBenchmark, above]

// The same screener in the spring asks for more, which is the whole reason a window can
// carry its own ranges.
const springBands: BenchmarkBand[] = [
  { label: 'Well below benchmark', minScore: 0 },
  { label: 'Below benchmark', minScore: 70 },
  { label: 'At benchmark', minScore: 87 },
  { label: 'Above benchmark', minScore: 110 },
]

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  b.term(section, 'Quarter 4', '2027-03-29', '2027-06-15')
  const reading = b.subject('Reading', '#2a78d6')
  const standard = b.standard(reading, 'RF.2.4', 'Read with fluency')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(section, [ana, ben])
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands: autumnBands,
    unit: 'wcpm',
    standards: [standard],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  const spring = b.benchmarkWindow(orf, 'Spring', '2027-05-02', springBands)
  return { b, section, reading, standard, orf, autumn, spring, ana, ben }
}

describe('bandFor', () => {
  it('picks the highest band the score reaches', () => {
    expect(bandFor(autumnBands, 87).label).toBe('At benchmark')
    expect(bandFor(autumnBands, 70).label).toBe('At benchmark')
    expect(bandFor(autumnBands, 69).label).toBe('Below benchmark')
    expect(bandFor(autumnBands, 95).label).toBe('Above benchmark')
    expect(bandFor(autumnBands, 400).label).toBe('Above benchmark')
  })

  it('puts a score under the lowest range in the lowest band', () => {
    expect(bandFor(autumnBands, 0).label).toBe('Well below benchmark')
    expect(bandFor(autumnBands, -5).label).toBe('Well below benchmark')
  })
})

describe('bandsFor', () => {
  it('takes the window own ranges when it has them, and the test own otherwise', () => {
    const { orf, autumn, spring } = setup()
    expect(bandsFor(orf, autumn)).toEqual(autumnBands)
    expect(bandsFor(orf, spring)).toEqual(springBands)
    expect(bandsFor(orf, undefined)).toEqual(autumnBands)
  })

  it('is what makes the same score read differently in autumn and spring', () => {
    const { orf, autumn, spring } = setup()
    // 87 words a minute is at benchmark in the autumn and below it by the spring.
    expect(bandFor(bandsFor(orf, autumn), 87).label).toBe('At benchmark')
    expect(bandFor(bandsFor(orf, spring), 87).label).toBe('At benchmark')
    expect(bandFor(bandsFor(orf, autumn), 75).label).toBe('At benchmark')
    expect(bandFor(bandsFor(orf, spring), 75).label).toBe('Below benchmark')
  })
})

describe('benchmarkFraction', () => {
  it('places a score against an explicit ceiling', () => {
    expect(benchmarkFraction(autumnBands, 200, 100)).toBeCloseTo(0.5)
    expect(benchmarkFraction(autumnBands, 200, 0)).toBe(0)
    expect(benchmarkFraction(autumnBands, 200, 200)).toBe(1)
  })

  it('leaves headroom above the top range when there is no ceiling', () => {
    // The top range starts at 95, so the stand-in ceiling is 118.75.
    expect(benchmarkFraction(autumnBands, undefined, 95)).toBeCloseTo(0.8)
    expect(benchmarkFraction(autumnBands, undefined, 200)).toBe(1)
  })
})

describe('benchmarkAxis', () => {
  it('rules the chart at round scores a teacher can read off', () => {
    // No ceiling, so the top of the range is the stand-in above the top band: 95 * 1.25 =
    // 118.75. Quartering that would give 0, 29.7, 59.4, 89.1, 118.75 -- numbers with a
    // precision the screener never claimed.
    const axis = benchmarkAxis(autumnBands, undefined)
    expect(axis.ticks.map((t) => t.score)).toEqual([0, 50, 100])
  })

  it('rules an explicit ceiling the same way, and stops at it', () => {
    const axis = benchmarkAxis(autumnBands, 200)
    expect(axis.ticks.map((t) => t.score)).toEqual([0, 50, 100, 150, 200])
  })

  it('places every tick where a score of that size would be drawn', () => {
    for (const max of [undefined, 200]) {
      const axis = benchmarkAxis(autumnBands, max)
      for (const tick of axis.ticks) {
        expect(tick.at).toBeCloseTo(benchmarkFraction(autumnBands, max, tick.score), 10)
        expect(tick.at).toBeGreaterThanOrEqual(0)
        expect(tick.at).toBeLessThanOrEqual(1)
      }
    }
  })

  it('marks where each range begins, leaving out the one on the floor', () => {
    const axis = benchmarkAxis(autumnBands, 200)
    // Well below benchmark starts at 0, which is the bottom of the chart: a line along the
    // floor says nothing.
    expect(axis.marks.map((m) => [m.band.label, m.band.minScore])).toEqual([
      ['Below benchmark', 40],
      ['At benchmark', 70],
      ['Above benchmark', 95],
    ])
    expect(axis.marks.map((m) => m.at)).toEqual([0.2, 0.35, 0.475])
  })

  it('still says what it is measuring when the range has no height', () => {
    const one: BenchmarkBand[] = [{ label: 'Done', minScore: 5 }]
    const axis = benchmarkAxis(one, 5)
    expect(axis.ticks).toEqual([{ score: 5, at: 0 }])
    expect(axis.marks).toEqual([])
  })

  it('rules a small range in steps to match, not in whole numbers', () => {
    // A rubric scored out of four. Steps of one would be the whole axis in four lines,
    // which is right -- what must not happen is a step of zero or a hundred ticks.
    const rubric: BenchmarkBand[] = [
      { label: 'Beginning', minScore: 0 },
      { label: 'Secure', minScore: 3 },
    ]
    expect(benchmarkAxis(rubric, 4).ticks.map((t) => t.score)).toEqual([0, 1, 2, 3, 4])
  })
})

describe('benchmarkText and bandRange', () => {
  it('reads out the score in its units and the band it lands in', () => {
    expect(benchmarkText(autumnBands, 'wcpm', 87)).toBe('87 wcpm · At benchmark')
    expect(benchmarkText(autumnBands, undefined, 87)).toBe('87 · At benchmark')
  })

  it('describes each band as the range of scores it covers', () => {
    expect(bandRange(autumnBands, undefined, below)).toBe('40-69')
    expect(bandRange(autumnBands, undefined, above)).toBe('95 and up')
    expect(bandRange(autumnBands, 200, above)).toBe('95-200')
  })
})

describe('parseBenchmarkInput', () => {
  const parse = (text: string) => parseBenchmarkInput(text, autumnBands, 200, 'wcpm')

  it('takes the raw number the screener reported', () => {
    expect(parse('87')._unsafeUnwrap()).toEqual({ kind: 'set', score: 87 })
    expect(parse(' 92.5 ')._unsafeUnwrap()).toEqual({ kind: 'set', score: 92.5 })
  })

  it('clears the cell on blank, which means the student was not assessed', () => {
    expect(parse('')._unsafeUnwrap()).toEqual({ kind: 'clear' })
  })

  it('takes a range name typed far enough to name one range', () => {
    expect(parse('at')._unsafeUnwrap()).toEqual({ kind: 'set', score: 70 })
    expect(parse('above')._unsafeUnwrap()).toEqual({ kind: 'set', score: 95 })
  })

  it('asks for more letters when a prefix names more than one range', () => {
    // 'a' starts both At benchmark and Above benchmark.
    expect(parse('a')._unsafeUnwrapErr().message).toContain('more letters')
  })

  it('refuses a score above the ceiling', () => {
    expect(parse('250')._unsafeUnwrapErr().message).toBe('Maximum is 200')
  })

  it('says what it wanted when the text is neither', () => {
    expect(parse('zzz')._unsafeUnwrapErr().message).toContain('wcpm')
  })
})

describe('benchmarkTrend', () => {
  it('follows one student across the sittings of one test, ignoring grading periods', () => {
    const { b, orf, autumn, spring, ana } = setup()
    b.benchmarkResult(ana, autumn, 52)
    b.benchmarkResult(ana, spring, 91)
    const gb = b.build()

    const points = benchmarkTrend(gb, { benchmarkId: orf.id, studentId: ana.id })
    expect(points.map((p) => [p.label, p.score, p.band.label])).toEqual([
      ['Autumn', 52, 'Below benchmark'],
      // 91 is above the autumn "at" line of 70 but below the spring one of 87... it is
      // above 87, so at benchmark on the spring ranges.
      ['Spring', 91, 'At benchmark'],
    ])
  })

  it('bands each sitting by the ranges that applied in it', () => {
    const { b, orf, autumn, spring, ana } = setup()
    // The same score in both sittings, read differently because the goal moved.
    b.benchmarkResult(ana, autumn, 75)
    b.benchmarkResult(ana, spring, 75)
    const gb = b.build()

    const points = benchmarkTrend(gb, { benchmarkId: orf.id, studentId: ana.id })
    expect(points.map((p) => p.band.label)).toEqual(['At benchmark', 'Below benchmark'])
  })

  it('leaves out a sitting a student was not assessed in rather than scoring it zero', () => {
    const { b, orf, autumn, ana } = setup()
    b.benchmarkResult(ana, autumn, 52)
    const gb = b.build()

    const points = benchmarkTrend(gb, { benchmarkId: orf.id, studentId: ana.id })
    expect(points).toHaveLength(1)
    expect(points[0]?.score).toBe(52)
  })

  it('averages the class when no student is named', () => {
    const { b, orf, autumn, ana, ben } = setup()
    b.benchmarkResult(ana, autumn, 50)
    b.benchmarkResult(ben, autumn, 70)
    const gb = b.build()

    const points = benchmarkTrend(gb, { benchmarkId: orf.id })
    expect(points[0]?.score).toBe(60)
  })
})

describe('benchmarkDistribution', () => {
  it('counts how many students landed in each band of one sitting', () => {
    const { b, autumn, ana, ben } = setup()
    b.benchmarkResult(ana, autumn, 30)
    b.benchmarkResult(ben, autumn, 87)
    const gb = b.build()

    const dist = benchmarkDistribution(gb, autumn.id)
    expect(dist?.assessed).toBe(2)
    expect(dist?.counts.map((c) => [c.band.label, c.count])).toEqual([
      ['Well below benchmark', 1],
      ['Below benchmark', 0],
      ['At benchmark', 1],
      ['Above benchmark', 0],
    ])
  })
})

describe('a gradebook with benchmarks', () => {
  it('parses, and keeps benchmarks out of the scores it grades with', () => {
    const { b, autumn, ana } = setup()
    b.benchmarkResult(ana, autumn, 87)
    const parsed = parseGradebook(b.build())
    expect(parsed.isOk()).toBe(true)
    const gb = parsed._unsafeUnwrap()
    expect(Object.keys(gb.scores)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkResults)).toHaveLength(1)
    expect(Object.keys(gb.benchmarkWindows)).toHaveLength(2)
  })

  it('refuses a benchmark tagged with a standard from another subject', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2)
    b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    const math = b.subject('Math', '#eb6834')
    const mathStandard = b.standard(math, 'M.1', 'Counting')
    b.benchmark({
      section,
      subject: reading,
      name: 'ORF',
      bands: autumnBands,
      standards: [mathStandard],
    })
    expect(parseGradebook(b.build()).isErr()).toBe(true)
  })

  it('refuses bands that do not ascend, on a test or on a window', () => {
    const backwards: BenchmarkBand[] = [
      { label: 'Low', minScore: 50 },
      { label: 'High', minScore: 20 },
    ]

    const onTest = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const s1 = onTest.section('Room 1', 2)
    onTest.term(s1, 'Quarter 1', '2026-09-01', '2026-10-31')
    const r1 = onTest.subject('Reading', '#2a78d6')
    onTest.benchmark({ section: s1, subject: r1, name: 'ORF', bands: backwards })
    expect(parseGradebook(onTest.build()).isErr()).toBe(true)

    const onWindow = new GradebookBuilder('u', '2026-27', 'oneClassManySubjects')
    const s2 = onWindow.section('Room 1', 2)
    onWindow.term(s2, 'Quarter 1', '2026-09-01', '2026-10-31')
    const r2 = onWindow.subject('Reading', '#2a78d6')
    const test2 = onWindow.benchmark({
      section: s2,
      subject: r2,
      name: 'ORF',
      bands: autumnBands,
    })
    onWindow.benchmarkWindow(test2, 'Autumn', '2026-09-14', backwards)
    expect(parseGradebook(onWindow.build()).isErr()).toBe(true)
  })

  it('refuses a top range that starts above the highest possible score', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2)
    b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    b.benchmark({ section, subject: reading, name: 'Out of 20', bands: autumnBands, max: 20 })
    expect(parseGradebook(b.build()).isErr()).toBe(true)
  })
})

// What the session panel says under the benchmark box before a session is saved under a
// different test. Ana read 52 and Ben 20 in the autumn: under the autumn ranges that is
// Below and Well below, and under the spring ones both are Well below.
describe('whatAMoveChanges', () => {
  function scored(target: { bands: BenchmarkBand[]; unit?: string; max?: number }) {
    const { b, section, reading, autumn, spring, ana, ben } = setup()
    b.benchmarkResult(ana, autumn, 52)
    b.benchmarkResult(ben, autumn, 20)
    const maze = b.benchmark({ section, subject: reading, name: 'Maze', ...target })
    return { gb: b.build(), autumn, spring, maze }
  }

  it('has nothing to say about a test scored the same way', () => {
    const { gb, autumn, maze } = scored({ bands: autumnBands, unit: 'wcpm' })
    const changes = whatAMoveChanges(gb, autumn, maze, undefined)
    expect(changes.changingRange).toBe(0)
    expect(moveChangesNothing(changes)).toBe(true)
  })

  it('counts the results that land in a range of another name', () => {
    const { gb, autumn, maze } = scored({ bands: springBands, unit: 'wcpm' })
    const changes = whatAMoveChanges(gb, autumn, maze, undefined)
    expect(changes.changingRange).toBe(1)
    expect(moveChangesNothing(changes)).toBe(false)
  })

  it('counts none when the session keeps the ranges it was scored against', () => {
    const { gb, autumn, maze } = scored({ bands: springBands, unit: 'wcpm' })
    expect(whatAMoveChanges(gb, autumn, maze, autumnBands).changingRange).toBe(0)
  })

  it('counts the results above the maximum of the test it is going to', () => {
    const { gb, autumn, maze } = scored({ bands: [wellBelow, below], unit: 'wcpm', max: 50 })
    const changes = whatAMoveChanges(gb, autumn, maze, undefined)
    expect(changes.aboveMax).toBe(1)
    expect(changes.max).toBe(50)
  })

  it('says when the two tests count in different things', () => {
    const { gb, autumn, maze } = scored({ bands: autumnBands })
    const changes = whatAMoveChanges(gb, autumn, maze, undefined)
    expect(changes.units).toEqual({ from: 'wcpm', to: undefined })
    expect(moveChangesNothing(changes)).toBe(false)
  })
})
