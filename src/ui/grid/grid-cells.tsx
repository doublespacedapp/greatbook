import { assignments, grid, present, setup } from '@/copy'
import { categoryCounts, formatPercent, levelShort, levelText } from '@/domain/compute'
import type { StudentId } from '@/domain/ids'
import type { Assignment, Gradebook, Section } from '@/domain/schema'
import {
  type GridModel,
  type HeaderColor,
  selectAssignmentSummary,
  selectCourseGrade,
  selectStandardRollup,
} from '@/store'

import { useGradebook } from '../app-context'
import { HoverHint } from '../components/hover-hint'
import type { ResolvedGradeFilters } from '../lib/date-range'
import { formatDate } from '../lib/format'
import { pointsLabel, trimNumber } from '../lib/score-format'
import { standardName, standardShort } from '../lib/standard-text'
import { CELL_W } from './cell'

// The cells around the scores: the assignment headers across the top, the grade or
// level down the side, and the class average along the foot.

// Reports what the pointer is resting on to the grid's one panel. Every cell around the
// scores takes the same callback the score cells do, so all of them are described by the
// same surface in the same place.
export type OnHover = (el: HTMLElement, lines: readonly string[]) => void

export function HeaderCell({
  assignment,
  headerColor,
  onEdit,
  onHover,
  grip,
}: {
  assignment: Assignment
  headerColor: HeaderColor
  onEdit: () => void
  onHover: OnHover
  // The handle that drags this column somewhere else. Made by the grid, which owns the
  // order; the trends table hands its own headers the same thing.
  //
  // Where this column can land is not here any more: the drop props go on the heading
  // element, which the frame draws. See columnHeaderProps.
  grip: React.ReactNode
}) {
  const gb = useGradebook()
  const subject = gb.subjects[assignment.subjectId]
  const firstStandard =
    assignment.standardIds[0] === undefined ? undefined : gb.standards[assignment.standardIds[0]]
  const color =
    headerColor === 'subject'
      ? subject?.color
      : headerColor === 'standard'
        ? (firstStandard?.color ?? subject?.color)
        : undefined
  const symbol =
    headerColor === 'standard' ? (firstStandard?.symbol ?? subject?.symbol) : subject?.symbol
  const tagged = assignment.standardIds.map((id) => gb.standards[id]).filter((s) => s !== undefined)
  const codes = tagged.map(standardShort)
  // A line each, handed to the grid's panel rather than joined into one string. It was
  // newline-joined, which only a browser tooltip renders as separate lines.
  const headerLines = present([
    assignment.title,
    grid.header.due(formatDate(assignment.dueDate), pointsLabel(assignment, gb.scales)),
    subject?.name === '' ? undefined : subject?.name,
    gb.categories[assignment.categoryId]?.name,
    categoryCounts(gb.categories[assignment.categoryId])
      ? undefined
      : setup.categories.notCountedShort,
    assignment.extraCredit ? grid.header.extraCredit : undefined,
    ...tagged.map((s) => standardName(s)),
  ])
  return (
    // No role of its own: the frame around it carries the heading's role and its place
    // across the top. The drop styling stays here because it is drawn here, and the drop
    // handlers are on the frame's element -- see columnHeaderProps.
    <div
      className="group border-b-input data-[over=before]:border-l-primary data-[over=after]:border-r-primary relative flex h-full w-full flex-col gap-0.5 border-r border-b px-2 pt-1 pb-1 data-[over=after]:border-r-2 data-[over=before]:border-l-2"
      style={{
        borderTop: `3px solid ${color ?? 'var(--border)'}`,
        background:
          color === undefined ? undefined : `color-mix(in srgb, ${color} 12%, var(--card))`,
      }}
    >
      {/* The grip over the title rather than beside it: only the grip is draggable, so
          pressing the title still opens the assignment, and out of the flow the title
          keeps the whole column width. A header is narrow and the names are long, so a
          grip's worth taken off every one of them cost a word where it was least
          affordable. Shown on hover, and on focus so the keyboard can still find it. */}
      <div className="group/head relative">
        {grip}
        <button
          type="button"
          className="line-clamp-2 h-8 w-full text-left text-xs leading-4 font-semibold hover:underline"
          onClick={onEdit}
          onMouseEnter={(e) => {
            onHover(e.currentTarget, headerLines)
          }}
        >
          {assignment.title}
        </button>
      </div>
      <span className="text-muted-foreground truncate text-xs tabular-nums">
        {formatDate(assignment.dueDate)} · {pointsLabel(assignment, gb.scales)}
      </span>
      <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
        {symbol !== undefined && <span>{symbol}</span>}
        {/* The codes are cut short here; the standards are spelled out one per line. */}
        <span
          className="truncate"
          onMouseEnter={(e) => {
            onHover(
              e.currentTarget,
              tagged.map((s) => standardName(s)),
            )
          }}
        >
          {codes.length === 0
            ? assignment.extraCredit
              ? assignments.extraCredit
              : ''
            : codes.join(', ')}
        </span>
      </span>
    </div>
  )
}

// What the grade column says for one student, before it is drawn.
//
// One of two columns, decided by the filters: one standard's level while exactly one
// standard is chosen, and the course grade otherwise. The main figure, the smaller one
// beside it, the level's color, and the hover are worked out here and drawn by GradeCell;
// the print sheet reads the same answer as text, so paper and screen cannot take
// different branches for the same student.
export type GradeShown =
  // Nothing to show, and why where there is a reason worth a hover: a course grade covers
  // one subject, so several chosen leave the column empty on purpose.
  | { kind: 'none'; column: 'level' | 'grade'; why: string | undefined }
  | {
      kind: 'shown'
      column: 'level' | 'grade'
      main: string
      aside: string | undefined
      color: string | undefined
      hover: string | undefined
    }

export function gradeShown(
  gb: Gradebook,
  studentId: StudentId,
  section: Section,
  filters: ResolvedGradeFilters,
  levelOnly: boolean,
): GradeShown {
  const rounding = section.gradingPolicy.rounding
  // One standard's rollup, so only while exactly one is chosen. The grid drops the column
  // itself in that case -- see showLevelColumn -- and this is the same answer read here.
  const onlyStandard = filters.standardIds.length === 1 ? filters.standardIds[0] : undefined
  if (levelOnly && onlyStandard !== undefined) {
    const rollup = selectStandardRollup(gb, studentId, onlyStandard, section.id, filters.range)
    if (rollup.kind === 'noEvidence') return { kind: 'none', column: 'level', why: undefined }
    const { level, scale } = rollup
    const percent = formatPercent(rollup.percent, rounding)
    return {
      kind: 'shown',
      column: 'level',
      main: level !== undefined && scale !== undefined ? levelShort(scale, level) : percent,
      aside: level === undefined ? undefined : `${String(Math.round(rollup.percent * 100))}%`,
      color: level?.color,
      hover:
        level !== undefined && scale !== undefined
          ? grid.summary.rollup(levelText(scale, level), percent, rollup.n)
          : undefined,
    }
  }
  // A course grade covers one subject, so it is worked out only while one is chosen, and
  // the cell says why it is empty rather than stating a number over work the filters have
  // taken off the screen. Nothing chosen is every subject, which is the whole-class grade
  // and is what this column has always shown.
  const onlySubject =
    filters.subjectIds.length === 0
      ? null
      : filters.subjectIds.length === 1
        ? (filters.subjectIds[0] ?? null)
        : undefined
  if (onlySubject === undefined)
    return { kind: 'none', column: 'grade', why: grid.summary.oneSubject }
  const grade = selectCourseGrade(gb, studentId, section.id, onlySubject, filters.range)
  if (grade.kind === 'noEvidence') return { kind: 'none', column: 'grade', why: undefined }
  return {
    kind: 'shown',
    column: 'grade',
    main: formatPercent(grade.percent, rounding),
    aside: grade.letter,
    color: undefined,
    hover: undefined,
  }
}

// The same answer as one line of text, for paper.
export function gradeText(shown: GradeShown): string {
  if (shown.kind === 'none') return grid.summary.none
  return shown.aside === undefined ? shown.main : `${shown.main} ${shown.aside}`
}

export function GradeCell({
  studentId,
  section,
  filters,
  levelOnly,
  onHover,
}: {
  studentId: GridModel['rows'][number]['student']['id']
  section: Section
  filters: ResolvedGradeFilters
  levelOnly: boolean
  onHover: OnHover
}) {
  const gb = useGradebook()
  const shown = gradeShown(gb, studentId, section, filters, levelOnly)
  const base =
    'flex h-full w-full items-center justify-end gap-1.5 border-r border-r-input border-b bg-card px-2.5 text-sm tabular-nums'
  return (
    <div
      className={shown.column === 'level' ? base : base + ' items-baseline gap-1'}
      onMouseEnter={(e) => {
        if (shown.kind === 'shown' && shown.hover !== undefined)
          onHover(e.currentTarget, [shown.hover])
      }}
    >
      {shown.kind === 'none' ? (
        shown.why === undefined ? (
          <span className="text-muted-foreground">{grid.summary.none}</span>
        ) : (
          <HoverHint hint={shown.why}>
            <span className="text-muted-foreground">{grid.summary.none}</span>
          </HoverHint>
        )
      ) : (
        <>
          {shown.color !== undefined && (
            <span
              className="inline-block size-2 rounded-full"
              style={{ background: shown.color }}
            />
          )}
          <span className="font-semibold">{shown.main}</span>
          {shown.aside !== undefined && (
            <span className="text-muted-foreground text-xs">{shown.aside}</span>
          )}
        </>
      )}
    </div>
  )
}

// The class average in the units the column was scored in: points for a points
// assignment, a percent otherwise. Never a level. One answer for the cell below and for
// the print sheet's footer row.
export function summaryText(gb: Gradebook, assignment: Assignment): string {
  const summary = selectAssignmentSummary(gb, assignment.id)
  if (summary?.mean === undefined) return grid.summary.none
  return assignment.scoreType.kind === 'points' && summary.meanEarned !== undefined
    ? trimNumber(Math.round(summary.meanEarned * 10) / 10)
    : `${String(Math.round(summary.mean * 100))}%`
}

// The width and the padding are Cell's, repeated rather than shared: this is not a Cell,
// which carries a score, a selection ring and an editor. Keep the two in step by hand --
// a figure that does not sit under the column it belongs to is the whole of what this
// row is for. What differs is deliberate: no border-b, because nothing follows it, and
// semibold, because it is a summary of the column rather than another value in it.
export function SummaryCell({ assignment, onHover }: { assignment: Assignment; onHover: OnHover }) {
  const gb = useGradebook()
  const summary = selectAssignmentSummary(gb, assignment.id)
  const text = summaryText(gb, assignment)
  return (
    <div
      role="gridcell"
      className="text-muted-foreground flex items-center justify-end border-r px-2.5 text-sm font-semibold tabular-nums"
      style={{ width: CELL_W }}
      onMouseEnter={(e) => {
        if (summary !== undefined)
          onHover(e.currentTarget, [
            grid.summary.counts(summary.scored, summary.missing, summary.notGraded),
          ])
      }}
    >
      {text}
    </div>
  )
}
