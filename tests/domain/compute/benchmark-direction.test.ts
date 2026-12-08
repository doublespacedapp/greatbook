import { describe, expect, it } from 'vitest'

import {
  bandFor,
  bandRange,
  bandRank,
  benchmarkAxis,
  benchmarkFraction,
  benchmarkTrend,
  invertBands,
  parseBenchmarkInput,
} from '@/domain/compute'
import { GradebookBuilder } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { BenchmarkBand } from '@/domain/schema'

// A mile, in seconds. Less is better, so the range a teacher is glad of is the first one
// in the list and the one that asks for help is the last.
const above: BenchmarkBand = { label: 'Above benchmark', minScore: 0, color: '#2a78d6' }
const atBenchmark: BenchmarkBand = { label: 'At benchmark', minScore: 420, color: '#1baf7a' }
const below: BenchmarkBand = { label: 'Below benchmark', minScore: 480, color: '#eb6834' }
const wellBelow: BenchmarkBand = { label: 'Well below benchmark', minScore: 600, color: '#e34948' }
const mile: BenchmarkBand[] = [above, atBenchmark, below, wellBelow]

describe('invertBands', () => {
  it('keeps every score and swaps the names and colors end for end', () => {
    expect(invertBands(mile)).toEqual([
      { label: 'Well below benchmark', minScore: 0, color: '#e34948' },
      { label: 'Below benchmark', minScore: 420, color: '#eb6834' },
      { label: 'At benchmark', minScore: 480, color: '#1baf7a' },
      { label: 'Above benchmark', minScore: 600, color: '#2a78d6' },
    ])
  })

  it('gives the ranges back when done twice', () => {
    expect(invertBands(invertBands(mile))).toEqual(mile)
  })

  it('leaves a range with no color without one, rather than holding undefined', () => {
    const plain: BenchmarkBand[] = [
      { label: 'Low', minScore: 0, color: '#e34948' },
      { label: 'High', minScore: 10 },
    ]
    const turned = invertBands(plain)
    expect(turned[0]).toEqual({ label: 'High', minScore: 0 })
    expect(turned[0] !== undefined && 'color' in turned[0]).toBe(false)
  })
})

describe('bandRank', () => {
  it('counts up from the range that needs help, whichever end that is', () => {
    expect(mile.map((band) => bandRank(mile, band, true))).toEqual([3, 2, 1, 0])
    expect(mile.map((band) => bandRank(mile, band, undefined))).toEqual([0, 1, 2, 3])
  })
})

describe('a test where less is better', () => {
  it('still reads a score against the lowest score of each range', () => {
    expect(bandFor(mile, 419).label).toBe('Above benchmark')
    expect(bandFor(mile, 420).label).toBe('At benchmark')
    expect(bandFor(mile, 700).label).toBe('Well below benchmark')
    expect(bandRange(mile, undefined, atBenchmark)).toBe('420-479')
  })

  it('draws the lowest score at the top', () => {
    expect(benchmarkFraction(mile, 900, 0, true)).toBe(1)
    expect(benchmarkFraction(mile, 900, 900, true)).toBe(0)
    expect(benchmarkFraction(mile, 900, 450, true)).toBeCloseTo(0.5, 10)
    // And the other way up when not told so.
    expect(benchmarkFraction(mile, 900, 0)).toBe(0)
  })

  it('places every tick where a score of that size is drawn', () => {
    const axis = benchmarkAxis(mile, 900, true)
    expect(axis.ticks.length).toBeGreaterThan(1)
    for (const tick of axis.ticks)
      expect(tick.at).toBeCloseTo(benchmarkFraction(mile, 900, tick.score, true), 10)
  })

  it('names each line for the range drawn above it', () => {
    const axis = benchmarkAxis(mile, 900, true)
    expect(axis.marks.map((m) => m.band.label)).toEqual([
      'Above benchmark',
      'At benchmark',
      'Below benchmark',
    ])
    const [first, second, third] = axis.marks.map((m) => m.at)
    expect(first).toBeCloseTo(1 - 420 / 900, 10)
    expect(second).toBeCloseTo(1 - 480 / 900, 10)
    expect(third).toBeCloseTo(1 - 600 / 900, 10)
  })

  it('records the least good score of a range typed by name', () => {
    const typed = (text: string) =>
      parseBenchmarkInput(text, mile, undefined, undefined, true)._unsafeUnwrap()
    // The last second before Below benchmark begins.
    expect(typed('at')).toEqual({ kind: 'set', score: 479 })
    expect(typed('above')).toEqual({ kind: 'set', score: 419 })
    // No range after it to end at, so where it starts.
    expect(typed('well')).toEqual({ kind: 'set', score: 600 })
  })

  it('draws a falling time as a rising line', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
    b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const pe = b.subject('PE', '#2a78d6')
    const ana = b.student('Ana', 'Lee')
    b.enroll(section, [ana])
    const run = b.benchmark({ section, subject: pe, name: 'Mile run', bands: mile, max: 900 })
    run.lowerIsBetter = true
    b.benchmarkResult(ana, b.benchmarkWindow(run, 'Autumn', '2026-09-14'), 600)
    b.benchmarkResult(ana, b.benchmarkWindow(run, 'Winter', '2026-10-14'), 450)
    const gb = b.build()
    expect(parseGradebook(gb).isOk()).toBe(true)

    const [autumn, winter] = benchmarkTrend(gb, { benchmarkId: run.id, studentId: ana.id })
    expect(autumn?.band.label).toBe('Well below benchmark')
    expect(winter?.band.label).toBe('At benchmark')
    expect(winter?.value).toBeGreaterThan(autumn?.value ?? 1)
    expect(winter?.value).toBeCloseTo(0.5, 10)
  })
})
