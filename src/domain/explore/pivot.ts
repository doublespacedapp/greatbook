import { formatDuration } from '../format'
import { formatPercent, levelText, matchLevel } from '../compute/rounding'
import type { Rounding } from '../schema'
import { type Dataset, type Row, cellOf, fieldOf } from './dataset'
import { NO_VALUE } from './filter'
import {
  type Aggregation,
  type CellValue,
  type FieldId,
  type Measure,
  type MultiPart,
  type Shade,
  blank,
  keysOf,
  numberOf,
  sameShade,
  shadeOf,
} from './field'

// Rows crossed by columns, with one figure in each cell.
//
// This is what replaces five of the seven tables the Trends tab used to hand-write: week
// by week, what was recorded, what came before, day of the week and time of day are all
// the same behavior log grouped by a different column. Once the facts are written out
// once, the grouping is a choice rather than a component.

// What joins a row's key to a column's key, to bucket one cell.
//
// A character no key can hold, so "a|b" down and "c" across cannot be confused with "a"
// down and "b|c" across. Built rather than written, because the byte itself in the source
// made git read this file as binary and refuse to diff it.
const SEP = String.fromCharCode(0)

export type PivotSpec = {
  // Either axis may be left out, and the two are symmetric.
  //
  // No column is a pivot one column wide: a list of groups with one figure each, which is
  // the shape four of the replaced tables had. No row is that same reading turned on its
  // side -- one row of figures, one per group -- which is what makes swapping the two
  // axes a swap rather than an operation that only works in one direction.
  //
  // Both left out gives nothing back, since a pivot grouped by nothing is a single figure
  // and there are simpler ways to ask for one.
  readonly rowField: FieldId | undefined
  readonly columnField: FieldId | undefined
  readonly measure: FieldId
}

// Nothing landed here, against something landing here and adding to nothing.
//
// The distinction the whole file is built to keep. A cell with no rows behind it is empty
// -- no child was scheduled for that activity that week, so there is no figure to give --
// while a cell with rows that total nothing is a real zero, and a teacher reading a quiet
// Friday needs to see the zero rather than a gap.
//
// This is the same line assignmentSummary draws by leaving a mean undefined rather than
// calling it zero, and the one classTrend draws by skipping an assignment rather than
// plotting an invented point.
export type PivotCell =
  | { readonly kind: 'noRows' }
  | { readonly kind: 'value'; readonly value: CellValue; readonly n: number }

export const noRows: PivotCell = { kind: 'noRows' }

export type PivotMatrix = {
  readonly rowHeadings: readonly MultiPart[]
  readonly columnHeadings: readonly MultiPart[]
  // The facts behind each row of the summary, in the same order as the headings.
  //
  // Carried out because choosing a summary row has to mean choosing the work underneath it.
  // The figures under the table are then worked out from the facts themselves rather than
  // from the cells above them -- which is the mean-of-means trap, and the reason choosing
  // rows was refused in this shape at first. It is the same rule the totals keep: aggregate
  // the rows again, never combine the cells.
  readonly rowGroups: readonly (readonly Row[])[]
  // Indexed row first, then column, matching the headings above.
  readonly cells: readonly (readonly PivotCell[])[]
  readonly rowTotals: readonly PivotCell[]
  readonly columnTotals: readonly PivotCell[]
  readonly grandTotal: PivotCell
  // True when either axis counted a row more than once, because the column it grouped by
  // holds several values at a time.
  //
  // Carried out rather than reconciled, so the viewer can say that a record naming two
  // behaviors is counted under each and the totals therefore need not add up. Quietly
  // making them add up would mean either dropping a behavior or inventing a fraction of a
  // record, and the behavior tallies have always double-counted for exactly this reason.
  readonly fannedOut: boolean
}

function combine(values: readonly number[], how: Aggregation): number | undefined {
  if (values.length === 0) return undefined
  switch (how) {
    case 'count':
      return values.length
    case 'sum':
      return values.reduce((total, n) => total + n, 0)
    case 'mean':
      return values.reduce((total, n) => total + n, 0) / values.length
    case 'median': {
      const sorted = [...values].sort((a, b) => a - b)
      const middle = Math.floor(sorted.length / 2)
      const at = (i: number) => sorted[i] ?? 0
      return sorted.length % 2 === 1 ? at(middle) : (at(middle - 1) + at(middle)) / 2
    }
    case 'min':
      return Math.min(...values)
    case 'max':
      return Math.max(...values)
    // The most recent one, which is what a running figure means over a group. The rows
    // arrive in the order the dataset built them, and the one dataset with a running
    // column builds them in date order.
    case 'last':
      return values[values.length - 1]
  }
}

// A combined figure, dressed as the measure's own kind so it reads the way the column does.
export function measureCell(measure: Measure, value: number, rounding: Rounding): CellValue {
  switch (measure.kind) {
    case 'percent':
      return { kind: 'percent', fraction: value, text: formatPercent(value, rounding) }
    case 'minutes':
      return { kind: 'minutes', minutes: value, text: formatDuration(value) }
    // The band the combined fraction lands in, named. Not the fraction itself: a Level
    // column exists precisely so a teacher reads "Meeting" rather than 77%, and a summary of
    // it that printed the percentage back would be the one figure the column is there to
    // avoid. The fraction is still what sorts and combines -- only the words differ.
    case 'level': {
      const level =
        measure.scale === undefined ? undefined : matchLevel(measure.scale, value, rounding)
      return level === undefined || measure.scale === undefined
        ? blank
        : { kind: 'level', fraction: value, text: levelText(measure.scale, level) }
    }
    case 'number':
      // Rounded to a tenth only where it needs it, so a count stays a count and an average
      // of three scores does not read as 7.333333333333333.
      return {
        kind: 'number',
        value,
        text: Number.isInteger(value) ? String(value) : value.toFixed(1),
      }
  }
}

// What one bucket of rows comes to.
//
// `count` counts every row in the bucket whether it carried a figure or not, because the
// question it answers is how many things happened. Every other aggregation counts only the
// rows that carried one, and a bucket where none did is empty rather than zero: an average
// of nothing is not zero.
function cellFor(rows: readonly Row[], measure: Measure, rounding: Rounding): PivotCell {
  if (rows.length === 0) return noRows
  if (measure.aggregate === 'count')
    return { kind: 'value', value: measureCell(measure, rows.length, rounding), n: rows.length }
  const values: number[] = []
  // What the figures were read against, while they all agree. One row read against
  // something else -- another scale, another session's ranges -- and the combined figure is
  // on no one scale, so it is left plain rather than colored as if it were.
  let shade: Shade | undefined
  let agreed = true
  for (const row of rows) {
    const cell = cellOf(row, measure.id)
    const value = numberOf(cell)
    if (value === undefined) continue
    const own = shadeOf(cell)
    if (values.length === 0) shade = own
    else if (!sameShade(shade, own)) agreed = false
    values.push(value)
  }
  const combined = combine(values, measure.aggregate)
  if (combined === undefined) return noRows
  const dressed = measureCell(measure, combined, rounding)
  // A total is not a figure on the scale its parts were on: thirty and forty out of fifty
  // are both in a range, and seventy is in none of them.
  const shaded =
    agreed && shade !== undefined && measure.aggregate !== 'sum' && shadeOf(dressed) === undefined
      ? withShade(dressed, shade)
      : dressed
  return { kind: 'value', value: shaded, n: values.length }
}

function withShade(cell: CellValue, shade: Shade): CellValue {
  return cell.kind === 'number' || cell.kind === 'percent' || cell.kind === 'level'
    ? { ...cell, shade }
    : cell
}

// The bands of one axis, in the order they are drawn in.
//
// First-seen order for a column of words, which is not arbitrary: the rows arriving here
// have already been put in the teacher's chosen order, so a summary down the side by
// Student follows the sort on the table rather than being re-alphabetized behind their back.
//
// A column carrying a quantity orders by that quantity instead, because for those the words
// are not the order. Day of the week is the case this was written for -- alphabetical days
// are not a week -- and dates and levels had the same fault. The switch is "every heading
// knows what it sorts by", so a column where even one band does not falls back to the order
// it arrived in rather than sorting half of itself.
//
// "No value" has no quantity by definition and is pinned last, which is where every other
// comparator in the viewer puts a blank.
function headingsOf(
  rows: readonly Row[],
  fieldId: FieldId,
  noValueLabel: string,
): { headings: MultiPart[]; fanned: boolean } {
  const seen = new Map<string, MultiPart>()
  let fanned = false
  for (const row of rows) {
    const parts = keysOf(cellOf(row, fieldId))
    if (parts.length > 1) fanned = true
    if (parts.length === 0) {
      if (!seen.has(NO_VALUE)) seen.set(NO_VALUE, { key: NO_VALUE, label: noValueLabel })
      continue
    }
    for (const part of parts) if (!seen.has(part.key)) seen.set(part.key, part)
  }
  const headings = [...seen.values()]
  const named = headings.filter((h) => h.key !== NO_VALUE)
  if (named.length === 0 || named.some((h) => h.sort === undefined)) return { headings, fanned }
  const ordered = [
    ...named.sort((a, b) => {
      const left = a.sort ?? 0
      const right = b.sort ?? 0
      return left < right ? -1 : left > right ? 1 : 0
    }),
    ...headings.filter((h) => h.key === NO_VALUE),
  ]
  return { headings: ordered, fanned }
}

// Rows grouped down the side and across the top, with one figure in each cell.
//
// Every total aggregates the rows underneath it again rather than combining the cells
// above it. That is what makes a row total over an averaged column right: the mean of a
// row's facts, not the mean of its four means, which would weight a cell holding one score
// the same as a cell holding twenty.
export function pivot(
  dataset: Dataset,
  rows: readonly Row[],
  spec: PivotSpec,
  rounding: Rounding,
  noValueLabel: string,
): PivotMatrix | undefined {
  // A spec naming a column this dataset does not have, or naming a measure where a
  // dimension belongs, gives nothing back rather than a table built on a guess. It happens
  // for a real reason: the teacher changed what they were looking at with a pivot still set
  // up, and the fields of the new dataset are not the fields of the old one.
  const measure = fieldOf(dataset, spec.measure)
  if (measure?.role !== 'measure') return undefined
  if (spec.rowField === undefined && spec.columnField === undefined) return undefined
  const rowField = spec.rowField === undefined ? undefined : fieldOf(dataset, spec.rowField)
  if (spec.rowField !== undefined && rowField?.role !== 'dimension') return undefined
  const columnField =
    spec.columnField === undefined ? undefined : fieldOf(dataset, spec.columnField)
  if (spec.columnField !== undefined && columnField?.role !== 'dimension') return undefined

  // An axis nobody grouped by is one unnamed band holding everything, labelled with the
  // measure. Written the same way for both, because the whole point of the two being
  // symmetric is that neither is the special one.
  const oneBand = { headings: [{ key: '', label: measure.label }], fanned: false }
  const down = spec.rowField === undefined ? oneBand : headingsOf(rows, spec.rowField, noValueLabel)
  const across =
    spec.columnField === undefined ? oneBand : headingsOf(rows, spec.columnField, noValueLabel)

  // Bucketed in one pass. A row lands in every combination its two cells name, which is
  // where the double-counting of a fanned column happens and why it is reported.
  const buckets = new Map<string, Row[]>()
  const downRows = new Map<string, Row[]>()
  const acrossRows = new Map<string, Row[]>()
  const at = (map: Map<string, Row[]>, key: string, row: Row) => {
    const held = map.get(key)
    if (held === undefined) map.set(key, [row])
    else held.push(row)
  }
  for (const row of rows) {
    const downKeys =
      spec.rowField === undefined
        ? ['']
        : (() => {
            const parts = keysOf(cellOf(row, spec.rowField))
            return parts.length === 0 ? [NO_VALUE] : parts.map((p) => p.key)
          })()
    const acrossKeys =
      spec.columnField === undefined
        ? ['']
        : (() => {
            const parts = keysOf(cellOf(row, spec.columnField))
            return parts.length === 0 ? [NO_VALUE] : parts.map((p) => p.key)
          })()
    for (const d of downKeys) {
      at(downRows, d, row)
      for (const a of acrossKeys) at(buckets, `${d}${SEP}${a}`, row)
    }
    for (const a of acrossKeys) at(acrossRows, a, row)
  }

  const cells = down.headings.map((d) =>
    across.headings.map((a) =>
      cellFor(buckets.get(`${d.key}${SEP}${a.key}`) ?? [], measure, rounding),
    ),
  )

  return {
    rowHeadings: down.headings,
    columnHeadings: across.headings,
    rowGroups: down.headings.map((d) => downRows.get(d.key) ?? []),
    cells,
    rowTotals: down.headings.map((d) => cellFor(downRows.get(d.key) ?? [], measure, rounding)),
    columnTotals: across.headings.map((a) =>
      cellFor(acrossRows.get(a.key) ?? [], measure, rounding),
    ),
    grandTotal: cellFor(rows, measure, rounding),
    fannedOut: down.fanned || across.fanned,
  }
}
