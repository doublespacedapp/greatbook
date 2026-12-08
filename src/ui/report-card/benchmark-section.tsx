import { common, grid, reportCard } from '@/copy'

import { scoreText } from '@/domain/compute'
import type { BenchmarkRow } from './benchmark-row'

// The screening beside one subject that is tagged with no standard: each test, and what the
// student scored in each sitting given by the end of the term.
//
// Its own block, below the standards and above the teacher's grade, because a benchmark is
// evidence a teacher and a parent read rather than something the grade is made of. Nothing
// here feeds the course grade, the standard levels, or the report card grade.
//
// A test tagged with a standard is not in this block when the card shows standards: it is
// drawn under that standard by subject-section.tsx, with BenchmarkRows below, and what is
// passed in here is whatever is left.
export function BenchmarkSection({ rows }: { rows: BenchmarkRow[] }) {
  if (rows.length === 0) return null

  return (
    <div className="mt-3 border-t pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium">{common.benchmarks}</span>
      </div>
      <div className="mt-2">
        <BenchmarkRows rows={rows} />
      </div>
    </div>
  )
}

// The tests themselves, one under another: the name and its unit, then a line per sitting.
// The same rows wherever a card draws a benchmark, in the block above or under a standard.
export function BenchmarkRows({ rows }: { rows: BenchmarkRow[] }) {
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-start gap-4">
          <span className="min-w-0 text-sm">
            <span className="block truncate">{row.name}</span>
            {row.unit !== undefined && (
              <span className="text-muted-foreground text-xs">{row.unit}</span>
            )}
          </span>
          <div className="flex flex-col gap-0.5">
            {row.sittings.map((sitting, j) => (
              <div key={j} className="flex items-baseline gap-2 text-sm">
                <span className="text-muted-foreground w-16 flex-none truncate text-xs">
                  {sitting.label}
                </span>
                <span className="w-12 flex-none text-right font-medium tabular-nums">
                  {sitting.score === null
                    ? grid.summary.none
                    : scoreText(sitting.score, row.scoreFormat)}
                </span>
                {sitting.band === undefined ? (
                  <span className="text-muted-foreground text-xs">
                    {reportCard.benchmarks.notAssessed}
                  </span>
                ) : (
                  <span className="flex min-w-0 items-center gap-1.5">
                    {sitting.color !== undefined && (
                      <span
                        className="inline-block size-2 flex-none rounded-full"
                        style={{ background: sitting.color }}
                      />
                    )}
                    <span className="truncate text-xs">{sitting.band}</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
