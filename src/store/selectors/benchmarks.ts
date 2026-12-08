import {
  type BenchmarkTrendPoint,
  type BenchmarkWindowRow,
  benchmarkWindowRows,
  benchmarksForSection,
  windowsForBenchmark,
} from '@/domain/compute'
import type { BenchmarkId, BenchmarkWindowId, SectionId, SubjectId } from '@/domain/ids'
import type { Benchmark, BenchmarkWindow, Gradebook } from '@/domain/schema'

import { narrowedTo, type RosterRow, selectRoster } from './index'
import { memoizeByGradebook } from './memo'

export type BenchmarkFilter = {
  // Absent or empty means every subject. Optional because most callers want every test
  // the class gives and have nothing to narrow by.
  subjectIds?: readonly SubjectId[] | undefined
}

// The tests a class gives, narrowed by subject.
export const selectBenchmarks = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, filter: BenchmarkFilter): Benchmark[] =>
    benchmarksForSection(gb, sectionId).filter((b) => narrowedTo(filter.subjectIds, b.subjectId)),
)

export const selectBenchmarkWindows = memoizeByGradebook(
  (gb: Gradebook, benchmarkId: BenchmarkId): BenchmarkWindow[] =>
    windowsForBenchmark(gb, benchmarkId),
)

export type BenchmarkGridModel = {
  rows: RosterRow[]
  // One column per sitting of the chosen test, in the order they were given.
  columns: BenchmarkWindow[]
}

// The benchmarks grid: the same active roster the grades grid shows, with one column per
// window of a single test across the top.
//
// No grading period narrows this. A screener is read against the whole year, so the
// grading period the rest of the app filters by is deliberately not consulted: cutting a
// three-sitting series down to one quarter would leave a single column.
export const selectBenchmarkGridModel = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, benchmarkId: BenchmarkId | null): BenchmarkGridModel => ({
    rows: selectRoster(gb, sectionId).filter((r) => r.enrollment.status.kind === 'active'),
    columns: benchmarkId === null ? [] : windowsForBenchmark(gb, benchmarkId),
  }),
)

// Every student's score in one sitting, for the row that opens to show them.
export const selectBenchmarkWindowRows = memoizeByGradebook(
  (gb: Gradebook, windowId: BenchmarkWindowId): BenchmarkWindowRow[] =>
    benchmarkWindowRows(gb, windowId),
)

export type { BenchmarkTrendPoint }
