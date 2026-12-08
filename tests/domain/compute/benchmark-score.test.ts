import { describe, expect, it } from 'vitest'

import { benchmarks } from '@/copy'
import {
  bandRange,
  benchmarkAxis,
  benchmarkText,
  parseBenchmarkInput,
  parseScore,
  scoreText,
} from '@/domain/compute'
import type { BenchmarkBand } from '@/domain/schema'

// A mile, in seconds, where less is better.
const above: BenchmarkBand = { label: 'Above benchmark', minScore: 0 }
const atBenchmark: BenchmarkBand = { label: 'At benchmark', minScore: 420 }
const below: BenchmarkBand = { label: 'Below benchmark', minScore: 480 }
const wellBelow: BenchmarkBand = { label: 'Well below benchmark', minScore: 600 }
const mile: BenchmarkBand[] = [above, atBenchmark, below, wellBelow]

describe('scoreText', () => {
  it('writes a time as minutes and seconds', () => {
    expect(scoreText(462, 'time')).toBe('7:42')
    expect(scoreText(60, 'time')).toBe('1:00')
    expect(scoreText(5, 'time')).toBe('0:05')
    expect(scoreText(0, 'time')).toBe('0:00')
  })

  it('writes the hours once there are any', () => {
    expect(scoreText(3735, 'time')).toBe('1:02:15')
    expect(scoreText(3600, 'time')).toBe('1:00:00')
    expect(scoreText(3599, 'time')).toBe('59:59')
  })

  it('rounds an average to whole seconds', () => {
    expect(scoreText(461.5, 'time')).toBe('7:42')
    expect(scoreText(59.6, 'time')).toBe('1:00')
  })

  it('leaves a plain number as it always read', () => {
    expect(scoreText(462, undefined)).toBe('462')
    expect(scoreText(87.456, undefined)).toBe('87.46')
  })
})

describe('parseScore', () => {
  const time = (text: string) => parseScore(text, 'time')

  it('reads minutes and seconds, hours with them, and seconds alone', () => {
    expect(time('7:42')._unsafeUnwrap()).toBe(462)
    expect(time('1:02:15')._unsafeUnwrap()).toBe(3735)
    expect(time('95')._unsafeUnwrap()).toBe(95)
    expect(time(' 0:05 ')._unsafeUnwrap()).toBe(5)
    expect(time('12:5')._unsafeUnwrap()).toBe(725)
  })

  it('reads back whatever it writes', () => {
    for (const seconds of [0, 5, 59, 60, 462, 3599, 3600, 3735, 86399])
      expect(time(scoreText(seconds, 'time'))._unsafeUnwrap()).toBe(seconds)
  })

  it('refuses seconds or minutes past 59 when something stands in front of them', () => {
    expect(time('7:75')._unsafeUnwrapErr()).toBe('unreadable')
    expect(time('1:75:00')._unsafeUnwrapErr()).toBe('unreadable')
  })

  it('says a fraction of a second is the trouble, rather than that it cannot read it', () => {
    expect(time('7:42.5')._unsafeUnwrapErr()).toBe('fraction')
    expect(time('12.4')._unsafeUnwrapErr()).toBe('fraction')
  })

  it('refuses what is not a time', () => {
    for (const text of ['', 'fast', '7:', ':30', '7:4:2:1', '-5', '7;42'])
      expect(time(text).isErr(), text).toBe(true)
  })

  it('reads a plain number as it always did, and no colons', () => {
    expect(parseScore('87.5', undefined)._unsafeUnwrap()).toBe(87.5)
    expect(parseScore('-3', undefined)._unsafeUnwrap()).toBe(-3)
    expect(parseScore('7:42', undefined).isErr()).toBe(true)
  })
})

describe('a benchmark scored as a time', () => {
  const typed = (text: string, max?: number) =>
    parseBenchmarkInput(text, mile, max, undefined, true, 'time')

  it('takes a time typed into a cell as seconds', () => {
    expect(typed('7:42')._unsafeUnwrap()).toEqual({ kind: 'set', score: 462 })
    expect(typed('')._unsafeUnwrap()).toEqual({ kind: 'clear' })
  })

  it('still takes a range by name', () => {
    expect(typed('at')._unsafeUnwrap()).toEqual({ kind: 'set', score: 479 })
  })

  it('says the maximum as a time when a score is over it', () => {
    expect(typed('16:00', 900)._unsafeUnwrapErr().message).toBe(benchmarks.input.aboveMax('15:00'))
  })

  it('asks for whole seconds, and for a time when it can read nothing', () => {
    expect(typed('7:42.5')._unsafeUnwrapErr().message).toBe(benchmarks.input.wholeSeconds)
    expect(typed('7:75')._unsafeUnwrapErr().message).toBe(
      benchmarks.input.whatTime(mile.map((band) => band.label)),
    )
  })

  it('writes its ranges and its readout as times', () => {
    expect(bandRange(mile, undefined, atBenchmark, 'time')).toBe(
      benchmarks.covers.fromTo('7:00', '7:59'),
    )
    expect(bandRange(mile, undefined, wellBelow, 'time')).toBe(benchmarks.covers.andUp('10:00'))
    expect(bandRange(mile, 900, wellBelow, 'time')).toBe(benchmarks.covers.fromTo('10:00', '15:00'))
    expect(benchmarkText(mile, undefined, 462, 'time')).toBe('7:42 · At benchmark')
  })

  it('rules its chart at times on a clock face', () => {
    // 900 seconds in four is 225, which a plain number would round up to 500.
    const axis = benchmarkAxis(mile, 900, true, 'time')
    expect(axis.ticks.map((tick) => scoreText(tick.score, 'time'))).toEqual([
      '0:00',
      '5:00',
      '10:00',
      '15:00',
    ])
    // And the same span as a number, ruled the way it always was.
    expect(benchmarkAxis(mile, 900, true).ticks.map((tick) => tick.score)).toEqual([0, 500])
  })
})
