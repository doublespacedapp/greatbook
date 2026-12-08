import type { SectionId } from '@/domain/ids'
import type { Assignment, Gradebook } from '@/domain/schema'

import { type AssignmentFilter, type RosterRow, selectAssignments, selectRoster } from './index'
import { memoizeByGradebook } from './memo'

export type GridModel = {
  rows: RosterRow[]
  columns: Assignment[]
}

// What the grid draws: active students in roster order down the side, the filtered
// assignments across the top. Withdrawn students are left out of the grid (they stay
// under Setup).
//
// The columns are in the teacher's own order, which is what the grips on the headers move.
// Sorted here rather than in assignmentsForSection deliberately: that list is what the
// grading arithmetic walks, and the mastery rollup reads it as a series running forwards
// in time. Dragging a column must change where it is drawn, never what a child's mastery
// works out to.
export const selectGridModel = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, filter: AssignmentFilter): GridModel => ({
    rows: selectRoster(gb, sectionId).filter((r) => r.enrollment.status.kind === 'active'),
    columns: [...selectAssignments(gb, sectionId, filter)].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    ),
  }),
)
