import { describe, expect, it } from 'vitest'

import { assignmentSummary, courseGrade } from '@/domain/compute'
import { buildLargeGradebook } from '@/domain/fixtures'
import { assignmentsForSection, enrollmentsForSection } from '@/domain/query'

// What one paint of the grades table costs, on the largest gradebook the app is meant
// to hold: six classes of thirty students with two hundred assignments each, so 36,000
// scores. The numbers are printed rather than asserted, because a timing assertion
// would be flaky on a shared machine; the assertion below only guards the shape.
//
// The lesson this file exists to keep: the leaf queries are asked the same question
// once per row and once per column, so they are cached against the document. A single
// uncached walk of every score, done once per column, cost about seventy times the
// whole rest of the paint.

// The cutoff has to be generous for the same reason the numbers above are printed
// rather than asserted: a default cutoff is itself a timing assertion, and this file
// runs beside thirty others on whatever machine happens to be free. The scan measured
// for contrast is meant to be slow, and took eleven seconds while the suite was busy,
// which failed the whole run for nothing anyone could act on.
const GENEROUS = 60_000

describe('the work behind one paint of the grades table', () => {
  it(
    'reports what a paint costs',
    () => {
      const gb = buildLargeGradebook()
      const section = Object.values(gb.sections)[0]
      if (section === undefined) throw new Error('fixture changed')
      const columns = assignmentsForSection(gb, section.id)
      const roster = enrollmentsForSection(gb, section.id).slice(0, 20)

      const time = (label: string, fn: () => void) => {
        const t0 = performance.now()
        fn()
        console.log(label, `${(performance.now() - t0).toFixed(1)}ms`)
      }

      // The grade column: one course grade per visible row.
      time(`grade column (${String(roster.length)} rows)`, () => {
        for (const e of roster) courseGrade(gb, { studentId: e.studentId, sectionId: section.id })
      })

      // The class average row: one summary per column.
      time(`average row (${String(columns.length)} columns)`, () => {
        for (const a of columns) assignmentSummary(gb, a.id)
      })

      // For contrast, what one walk of every score per column would cost. Nothing in the
      // app does this; the number is here so it stays obvious why not.
      let counted = 0
      time(`a full score scan per column (${String(columns.length)} columns)`, () => {
        for (const a of columns)
          counted += Object.values(gb.scores).filter((x) => x.assignmentId === a.id).length
      })

      expect(counted).toBeGreaterThan(0)
      expect(columns.length).toBeGreaterThan(100)
    },
    GENEROUS,
  )
})
