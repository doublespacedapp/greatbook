import { memo } from 'react'

import { grid, scores } from '@/copy'
import { lateDeduction } from '@/domain/compute'
import type { Assignment, LatePenalty, Rounding, Scale, Score } from '@/domain/schema'

import { formatScoreValue, levelAt, levelFill } from '../lib/score-format'

// The grid is virtualized, so its geometry is plain numbers rather than rem. These
// are sized for the 20px root font set in src/index.css; change them together.
export const CELL_W = 116
export const ROW_H = 44

export type ScoreLookInput = {
  score: Score | undefined
  assignment: Assignment
  scales: Record<string, Scale>
  masteryScale: Scale | undefined
  rounding: Rounding
  // The class's setting, not a worked-out deduction, because the cell is memoized: a fresh
  // object per render would defeat that on every cell in the grid at once.
  latePenalty: LatePenalty
  shadeByPerformance: boolean
}

// What a score makes its cell look like: the number to draw, the color to draw it in, and
// the wash behind it.
//
// Its own function because a cell is drawn by two things now. The frame owns the cell
// element -- it carries the role, the place in the row, the ring and every press the cell
// answers -- so the grid puts this on it through cellProps, while the marks inside it are
// the Cell below. Both need the same answer and neither may reach a different one: a cell
// washed for a missing score while showing a graded number would be the one thing a
// teacher cannot check.
export type CellLook = { text: string; className: string; background: string | undefined }

export function scoreLook({
  score,
  assignment,
  scales,
  masteryScale,
  rounding,
  latePenalty,
  shadeByPerformance,
}: ScoreLookInput): CellLook {
  if (score === undefined) return { text: '', className: 'text-foreground', background: undefined }
  const deduction = lateDeduction(score, assignment, latePenalty)
  const text = formatScoreValue(score, assignment, deduction)
  if (score.status.kind === 'missing')
    return {
      text,
      className: 'text-destructive font-semibold',
      background: 'color-mix(in srgb, var(--destructive) 8%, transparent)',
    }
  if (score.status.kind === 'excused')
    return { text, className: 'text-muted-foreground', background: undefined }
  // A cell shows what the work counts for, which is what it earned unless the class docks
  // late work and this paper was late. Then the number is the docked one, in the same
  // orange as the triangle, because it has to agree with the grade in the row beside it --
  // a column of numbers adding to a different total than the grade at the end of the row
  // is the one thing a teacher cannot check. What the work earned is not lost: it is in
  // the hover, in the panel that opens on resting, and it is what the editor opens with.
  const className = deduction === undefined ? 'text-foreground' : 'text-late'
  if (!shadeByPerformance) return { text, className, background: undefined }
  // Shaded by what it counts for, not what it earned, for the reason the number is: the
  // color and the number in one cell must be saying the same thing.
  const at = levelAt(
    deduction?.adjusted ?? score.status.value,
    assignment,
    scales,
    masteryScale,
    rounding,
    score.status.outOf,
  )
  return { text, className, background: at === undefined ? undefined : levelFill(at.level) }
}

// The classes the cell element carries, given that look and where the ring is.
//
// Here rather than at the call site so that the one place that knows what a score cell
// looks like is this file, whichever half of the cell is being dressed.
export function cellClassName(look: CellLook, focused: boolean): string {
  return (
    'relative flex items-center justify-end border-r border-b px-2.5 text-sm tabular-nums select-none ' +
    look.className +
    (focused ? ' z-10 shadow-[inset_0_0_0_2px_var(--primary)]' : '')
  )
}

// One score, in the units it was marked in: points stay points, percents stay percents.
// Missing is a red M, not just a tint; late is the orange corner triangle; an ungraded cell
// is empty. Levels only ever color the cell, never replace the number.
//
// focused and selected are different things: one cell in a block carries the ring and
// moves under the arrow keys, and every cell in the block, that one included, is what a
// copy or a Delete acts on.
//
// What this draws is what sits inside the cell. See scoreLook for the rest of it.
export const Cell = memo(function Cell({
  score,
  text,
  focused,
  selected,
}: {
  score: Score | undefined
  text: string
  focused: boolean
  selected: boolean
}) {
  return (
    <>
      {/* The block's tint, as an overlay rather than a background, because a cell may
          already be carrying one: the wash on a missing score, or the level color when
          cells are shaded by performance. Replacing that background would make a
          selected cell the one place a teacher cannot see what the color was telling
          them. The focused cell is left clear -- its ring already says where it is, and
          tinting it too would hide which end of the block moves. */}
      {selected && !focused && (
        <span className="bg-primary/12 pointer-events-none absolute inset-0" />
      )}
      {text}
      {/* A third of the cell, in the caution orange rather than the gray used for
          hairlines: at 8px of border gray it read as an artifact of the cell rather than
          a mark on the score. It stays a corner triangle so the number is never covered
          and so it can sit over a level color or the missing wash without either being
          mistaken for the other. */}
      {score?.late === true && (
        <span
          aria-label={scores.hover.late}
          className="border-t-late absolute top-0 right-0 border-t-[15px] border-l-[15px] border-l-transparent"
        />
      )}
      {score?.comment !== undefined && (
        <span
          aria-label={grid.cell.hasComment}
          className="bg-primary/60 absolute bottom-0.5 left-1 size-1.5 rounded-full"
        />
      )}
    </>
  )
})
