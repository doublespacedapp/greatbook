import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { benchmarksForSection } from '@/domain/compute'
import { instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import { reorderWithin } from '@/domain/order'
import { parseGradebook } from '@/domain/parse'
import type { BenchmarkBand, Gradebook, Section } from '@/domain/schema'
import { actions } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

const bands: BenchmarkBand[] = [
  { label: 'Below', minScore: 0 },
  { label: 'At', minScore: 40 },
]

// Two classes with benchmarks set up turn about, so the numbers each class holds are not
// a run of their own: what a count over the whole gradebook leaves behind.
function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'manyClassesOneSubject')
  const one = b.section('Period 1', 2, { tabs: { benchmarks: true } })
  b.term(one, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const two = b.section('Period 3', 2, { tabs: { benchmarks: true } })
  b.term(two, 'Quarter 1', '2026-09-01', '2026-10-31')
  const readingTwo = b.subject('Reading', '#2a78d6')
  const a = b.benchmark({ section: one, subject: reading, name: 'Fluency', bands })
  const x = b.benchmark({ section: two, subject: readingTwo, name: 'Facts', bands })
  const c = b.benchmark({ section: one, subject: reading, name: 'Words', bands })
  const y = b.benchmark({ section: two, subject: readingTwo, name: 'Shapes', bands })
  const e = b.benchmark({ section: one, subject: reading, name: 'Mile', bands })
  return { gb: b.build(), one, two, reading, a, c, e, x, y }
}

const drawn = (gb: Gradebook, section: Section) =>
  benchmarksForSection(gb, section.id).map((b) => b.id)

describe('arranging a class’s benchmarks', () => {
  it('puts them in the order they were dragged into', () => {
    const { gb, one, a, c, e } = setup()
    expect(drawn(gb, one)).toEqual([a.id, c.id, e.id])

    const after = apply(gb, (d) => {
      actions.reorderBenchmarks(d, one.id, [e.id, a.id, c.id], at)
    })

    expect(drawn(after, one)).toEqual([e.id, a.id, c.id])
  })

  it('leaves another class where it was', () => {
    const { gb, one, two, a, c, e, x, y } = setup()

    const after = apply(gb, (d) => {
      // The other class's named too, as a careless caller might: they are not this
      // class's to move.
      actions.reorderBenchmarks(d, one.id, [e.id, y.id, x.id, a.id, c.id], at)
    })

    expect(drawn(after, two)).toEqual([x.id, y.id])
    expect(after.benchmarks[x.id]?.sortOrder).toBe(gb.benchmarks[x.id]?.sortOrder)
    expect(after.benchmarks[y.id]?.sortOrder).toBe(gb.benchmarks[y.id]?.sortOrder)
  })

  it('keeps a benchmark that was off screen in its place', () => {
    const { gb, one, a, c, e } = setup()
    // The list narrowed to two of the three, and those two swapped.
    const all = reorderWithin(drawn(gb, one), [e.id, a.id])

    const after = apply(gb, (d) => {
      actions.reorderBenchmarks(d, one.id, all, at)
    })

    expect(drawn(after, one)).toEqual([e.id, c.id, a.id])
  })

  it('puts a new benchmark last in its own class, after an arrangement', () => {
    const { gb, one, reading, a, c, e } = setup()
    const arranged = apply(gb, (d) => {
      actions.reorderBenchmarks(d, one.id, [e.id, a.id, c.id], at)
    })

    let added: string | undefined
    const after = apply(arranged, (d) => {
      added = actions.addBenchmark(
        d,
        { sectionId: one.id, subjectId: reading.id, name: 'Extra', bands, standardIds: [] },
        at,
      )
    })

    expect(drawn(after, one)).toEqual([e.id, a.id, c.id, added])
    // One past the last of its own class, not one past the busiest class's.
    expect(after.benchmarks[added ?? '']?.sortOrder).toBe(3)
  })
})
