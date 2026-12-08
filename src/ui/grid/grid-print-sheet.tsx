import { bullets, common, grid, scores } from '@/copy'
import { scoreKey } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { Section } from '@/domain/schema'
import { type GridModel, selectTerms } from '@/store'

import { useGradebook } from '../app-context'
import { type ResolvedGradeFilters, rangeLabel } from '../lib/date-range'
import { formatDate } from '../lib/format'
import { pointsLabel } from '../lib/score-format'
import { PrintSheet } from '../print/print-sheet'
import { scoreLook } from './cell'
import { gradeShown, gradeText, summaryText } from './grid-cells'

// The grid on paper: every student down the side, every assignment the filters left on
// across the top, the grade column and the class average, from the same model the grid
// draws.
//
// The grid windows both ways, so what the browser would print from the screen is a
// corner of the class. This is the whole of it, sideways: a term is forty columns wide and
// a sheet in landscape holds more of them before it runs on to a second page.
//
// Each figure is the text the cell shows, read through the same functions the cell reads
// it through -- scoreLook for a score, gradeShown for the grade column, summaryText for the
// average -- so paper and screen cannot disagree about a mark. What the screen says with a
// color is said here in text: the late corner becomes a glyph after the number, with a key
// under the table.
export function GridPrintSheet({
  model,
  section,
  filters,
}: {
  model: GridModel
  section: Section
  filters: ResolvedGradeFilters
}) {
  const gb = useGradebook()
  const terms = selectTerms(gb, section.id)
  const policy = section.gradingPolicy
  const masteryScale =
    policy.masteryScaleId === undefined ? undefined : gb.scales[policy.masteryScaleId]
  // The same two answers the grid gives about its summary column. See showLevelColumn.
  const filteredStandard =
    filters.standardIds.length === 1 ? gb.standards[filters.standardIds[0] ?? ''] : undefined
  const showLevelColumn = filteredStandard !== undefined
  const showGradeColumn = !policy.standardsMode || showLevelColumn

  const textOf = (
    studentId: GridModel['rows'][number]['student']['id'],
    column: GridModel['columns'][number],
  ) => {
    const score = gb.scores[scoreKey(studentId, column.id)]
    const look = scoreLook({
      score,
      assignment: column,
      scales: gb.scales,
      masteryScale,
      rounding: policy.rounding,
      latePenalty: policy.latePenalty,
      shadeByPerformance: false,
    })
    return score?.late === true ? `${look.text}${LATE}` : look.text
  }
  const anyLate = model.rows.some((row) =>
    model.columns.some((column) => gb.scores[scoreKey(row.student.id, column.id)]?.late === true),
  )

  return (
    <PrintSheet title={section.name} subtitle={rangeLabel(filters.range, terms)} landscape>
      <table>
        <thead>
          <tr>
            <th scope="col">
              {bullets([common.student, grid.header.studentCount(model.rows.length)])}
            </th>
            {showGradeColumn && (
              <th scope="col" data-numeric="">
                {showLevelColumn ? grid.header.level : grid.header.grade}
              </th>
            )}
            {model.columns.map((column) => (
              <th key={column.id} scope="col" data-numeric="">
                {column.title}
                {/* A line each, held on one line by print.css: the table lays itself out to
                    the page width, and joined on one line the date and the points broke
                    word by word under every heading. */}
                <br />
                <span className="print-plain">{formatDate(column.dueDate)}</span>
                <br />
                <span className="print-plain">{pointsLabel(column, gb.scales)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.rows.map((row) => (
            <tr key={row.student.id}>
              <th scope="row" className="print-plain">
                {lastFirst(row.student)}
              </th>
              {showGradeColumn && (
                <td data-numeric="">
                  {gradeText(gradeShown(gb, row.student.id, section, filters, showLevelColumn))}
                </td>
              )}
              {model.columns.map((column) => (
                <td key={column.id} data-numeric="">
                  {textOf(row.student.id, column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>{grid.header.classAverage}</td>
            {showGradeColumn && <td />}
            {model.columns.map((column) => (
              <td key={column.id} data-numeric="">
                {summaryText(gb, column)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {anyLate && (
        <p className="print-key">
          {LATE} {scores.hover.late}
        </p>
      )}
    </PrintSheet>
  )
}

// The late corner, as a character: the same upper-right triangle the cell draws.
const LATE = '◥'
