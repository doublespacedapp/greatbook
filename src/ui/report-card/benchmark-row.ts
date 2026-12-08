import type { ReportCardBenchmark } from '@/domain/compute'
import type { StandardId } from '@/domain/ids'
import type { BenchmarkSnapshot } from '@/domain/schema'

import { bandStroke } from '../benchmarks/band-color'

// A live benchmark in the same shape a frozen one has, so a card draws one thing. A
// frozen snapshot is already this shape, since the only fields it lacks are optional.
//
// The band color rides along on the live form only: a finalized card keeps the words it
// was finalized with, and re-coloring them later from ranges that have since moved
// would be inventing something the card never said.
type RowSitting = {
  label: string
  score: number | null
  band?: string | undefined
  color?: string | undefined
}

export type BenchmarkRow = {
  name: string
  unit?: string | undefined
  // How its scores are written: absent for a number, 'time' for minutes and seconds.
  scoreFormat?: 'time' | undefined
  // The standards it is tagged with, which is where a card that shows standards draws it.
  // Absent on a card finalized before a snapshot kept them.
  standardIds?: StandardId[] | undefined
  sittings: RowSitting[]
}

// What a card draws: what was frozen when it was finalized, which wins once it exists, and
// otherwise what the gradebook says now.
export function benchmarkRows(
  benchmarks: ReportCardBenchmark[],
  snapshot: BenchmarkSnapshot[] | undefined,
): BenchmarkRow[] {
  return snapshot ?? benchmarks.map(toRow)
}

function toRow(entry: ReportCardBenchmark): BenchmarkRow {
  return {
    name: entry.benchmark.name,
    ...(entry.benchmark.unit === undefined ? {} : { unit: entry.benchmark.unit }),
    ...(entry.benchmark.scoreFormat === undefined
      ? {}
      : { scoreFormat: entry.benchmark.scoreFormat }),
    standardIds: entry.benchmark.standardIds,
    sittings: entry.sittings.map((s) => ({
      label: s.label,
      score: s.score ?? null,
      ...(s.band === undefined ? {} : { band: s.band.label, color: bandStroke(s.band) }),
    })),
  }
}
