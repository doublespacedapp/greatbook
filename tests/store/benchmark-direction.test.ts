import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { invertBands } from '@/domain/compute'
import { instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { BenchmarkBand, Gradebook } from '@/domain/schema'
import { actions } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

const bands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0, color: '#e34948' },
  { label: 'Below', minScore: 40, color: '#eb6834' },
  { label: 'At', minScore: 70, color: '#1baf7a' },
]

// A sitting with ranges of its own, which the test's panel never shows.
const springBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0 },
  { label: 'Below', minScore: 70 },
  { label: 'At', minScore: 87 },
]

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const orf = b.benchmark({ section, subject: reading, name: 'ORF', bands })
  const other = b.benchmark({ section, subject: reading, name: 'Sprint', bands })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  const spring = b.benchmarkWindow(orf, 'Spring', '2026-10-02', springBands)
  return { gb: b.build(), section, reading, orf, other, autumn, spring }
}

const labels = (list: readonly BenchmarkBand[] | undefined) => list?.map((band) => band.label)

describe('turning a test round', () => {
  it('turns round the ranges a sitting has of its own', () => {
    const { gb, orf, autumn, spring } = setup()
    const next = apply(gb, (d) => {
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: true, bands: invertBands(bands) }, at)
    })

    expect(next.benchmarks[orf.id]?.lowerIsBetter).toBe(true)
    expect(labels(next.benchmarks[orf.id]?.bands)).toEqual(['At', 'Below', 'Well below'])
    expect(next.benchmarkWindows[spring.id]?.bands).toEqual([
      { label: 'At', minScore: 0 },
      { label: 'Below', minScore: 70 },
      { label: 'Well below', minScore: 87 },
    ])
    // A sitting that goes by the test's ranges has none to turn.
    expect(next.benchmarkWindows[autumn.id]?.bands).toBeUndefined()
  })

  it('puts them back when the test is turned back, and writes no false', () => {
    const { gb, orf, spring } = setup()
    const turned = apply(gb, (d) => {
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: true, bands: invertBands(bands) }, at)
    })
    const back = apply(turned, (d) => {
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: undefined, bands }, at)
    })

    const row = back.benchmarks[orf.id]
    expect(row !== undefined && 'lowerIsBetter' in row).toBe(false)
    expect(back.benchmarkWindows[spring.id]?.bands).toEqual(springBands)
  })

  it('leaves a sitting alone when a save says nothing new about direction', () => {
    const { gb, orf, spring } = setup()
    const turned = apply(gb, (d) => {
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: true, bands: invertBands(bands) }, at)
    })
    const again = apply(turned, (d) => {
      actions.updateBenchmark(d, orf.id, { name: 'ORF again' }, at)
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: true }, at)
    })

    expect(again.benchmarks[orf.id]?.lowerIsBetter).toBe(true)
    expect(again.benchmarkWindows[spring.id]?.bands).toEqual(
      turned.benchmarkWindows[spring.id]?.bands,
    )
  })

  it('goes back to higher is better when the panel saves a test without the choice', () => {
    const { gb, section, reading, orf, spring } = setup()
    const turned = apply(gb, (d) => {
      actions.updateBenchmark(d, orf.id, { lowerIsBetter: true, bands: invertBands(bands) }, at)
    })
    const saved = apply(turned, (d) => {
      actions.setBenchmarkClasses(
        d,
        orf.id,
        { sectionId: section.id, subjectId: reading.id, name: 'ORF', bands, standardIds: [] },
        [section.id],
        at,
      )
    })

    const row = saved.benchmarks[orf.id]
    expect(row !== undefined && 'lowerIsBetter' in row).toBe(false)
    expect(saved.benchmarkWindows[spring.id]?.bands).toEqual(springBands)
  })
})

describe('moving a session to a test that reads the other way', () => {
  it('turns round the ranges that go with it', () => {
    const { gb, other, spring } = setup()
    const next = apply(gb, (d) => {
      actions.updateBenchmark(d, other.id, { lowerIsBetter: true, bands: invertBands(bands) }, at)
      actions.moveBenchmarkWindow(d, spring.id, other.id, at)
    })

    expect(next.benchmarkWindows[spring.id]?.benchmarkId).toBe(other.id)
    expect(labels(next.benchmarkWindows[spring.id]?.bands)).toEqual(['At', 'Below', 'Well below'])
  })

  it('leaves them as they are between two tests that read the same way', () => {
    const { gb, other, spring } = setup()
    const next = apply(gb, (d) => {
      actions.moveBenchmarkWindow(d, spring.id, other.id, at)
    })

    expect(next.benchmarkWindows[spring.id]?.bands).toEqual(springBands)
  })
})
