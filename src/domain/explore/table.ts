import { type Dataset, type Row, cellOf } from './dataset'
import { type CellValue, type FieldId, blank, textOf } from './field'
import type { PivotMatrix } from './pivot'

// The one flat shape both shapes end up as.
//
// The long table and the pivot are drawn from the same thing and written to a file from the
// same thing, so there is one notion of what is on screen rather than two. That is what
// makes "download what I am looking at" a checkable promise: the writers take this, and
// this is what the renderer took.

export type Table = {
  // What the table is called, for its caption and for a screen reader.
  readonly caption: string
  readonly head: readonly string[]
  readonly body: readonly (readonly CellValue[])[]
  // Which of the columns hold figures, so a renderer can align them right and a
  // spreadsheet can type them as numbers without inspecting every cell.
  readonly numeric: readonly boolean[]
}

// How wide each column wants to be, in characters.
//
// Worked out from the content rather than left to the browser, because the table has to be
// laid out in a fixed way: only the rows near the viewport are drawn, so a browser sizing
// columns from what it can see would resize them every time a teacher scrolled.
//
// The same rule the spreadsheet's column widths use, and for the same reason -- a column
// should be as wide as the widest thing in it, within reason, so one long note does not
// make a column the width of the screen.
//
// Only the first few hundred rows are measured. A term of scores is wider than any column
// needs to be judged by, and reading every cell of it to lay out a table is work nobody
// sees.
export function columnWidths(table: Table): readonly number[] {
  const sampled = table.body.slice(0, 200)
  return table.head.map((heading, column) => {
    // A heading is not only its words. It carries a grip to drag the column by, a funnel to
    // narrow it and a button to hide it, and a column sized to the words alone squeezed all
    // three against the label until the label itself had nowhere to go -- so the headings
    // came out as rows of icons with no names on them.
    let widest = heading.length + CONTROLS
    for (const row of sampled) {
      const length = textOf(row[column] ?? blank).length
      if (length > widest) widest = length
    }
    return Math.min(Math.max(widest + 2, 12), 40)
  })
}

// What the furniture on a heading comes to, counted in characters so it can be compared
// against the words beside it.
//
// The grip, the funnel, the hide button, the gaps between them and the cell's own padding
// measure about ninety pixels together, which is a dozen characters at the size this table
// is set in. Measured rather than guessed: the first attempt allowed eight and the headings
// still came out clipped.
const CONTROLS = 13

// Every chosen column, one row per fact.
export function longTable(
  dataset: Dataset,
  rows: readonly Row[],
  columns: readonly FieldId[],
  caption: string,
): Table {
  const fields = columns.flatMap((id) => {
    const field = dataset.fields.find((f) => f.id === id)
    return field === undefined ? [] : [field]
  })
  return {
    caption,
    head: fields.map((f) => f.label),
    body: rows.map((row) => fields.map((f) => cellOf(row, f.id))),
    numeric: fields.map((f) => f.role === 'measure'),
  }
}

// The pivot, with its row headings as the first column.
//
// The totals are left out of the body on purpose. They are a separate part of the matrix
// and a renderer draws them in a foot, where a spreadsheet gets them as their own row --
// folding them into the body would make them sortable, and a total that sorts into the
// middle of a table is a figure nobody can read.
export function pivotTable(matrix: PivotMatrix, rowHeading: string, caption: string): Table {
  return {
    caption,
    head: [rowHeading, ...matrix.columnHeadings.map((c) => c.label)],
    body: matrix.rowHeadings.map((heading, r) => [
      // The heading keeps what it orders by, so a summary sorted by its first column puts
      // standards in the order of the tree rather than of their spelling.
      {
        kind: 'text',
        text: heading.label,
        ...(typeof heading.sort === 'number' ? { order: heading.sort } : {}),
      } satisfies CellValue,
      ...matrix.columnHeadings.map((_, c) => {
        const cell = matrix.cells[r]?.[c]
        return cell === undefined || cell.kind === 'noRows' ? blank : cell.value
      }),
    ]),
    numeric: [false, ...matrix.columnHeadings.map(() => true)],
  }
}
