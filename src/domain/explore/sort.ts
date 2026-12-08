import { type Row, cellOf } from './dataset'
import { type FieldId, sortValueOf } from './field'

// Putting a table in an order.
//
// Sorts on the quantity a cell carries, never on the words it shows. That is the whole
// reason a cell carries both: "Oct 16" sorts before "Sep 3" as text and after it as a
// date, and a column of fractions read as strings puts 9/10 below 10/20.

export type SortKey = { readonly fieldId: FieldId; readonly direction: 'asc' | 'desc' }

// Blanks last, whichever way the column is pointing.
//
// Not lowest, because "not recorded" is not a small number: a child with no score yet is
// not the bottom of the class, and a teacher sorting to find the lowest marks must not be
// handed the children who have not been marked. This is the rule the behavior log already
// keeps for a record with no time on it, and the one assignmentSummary keeps by leaving a
// mean undefined rather than calling it zero.
function compare(a: number | string | undefined, b: number | string | undefined): number {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  // localeCompare so accented names file where a teacher expects them rather than after z.
  return String(a).localeCompare(String(b))
}

// Ordered by each key in turn, and stable in what the keys do not decide.
//
// Stability matters more here than it looks: a teacher who sorts by standard wants the
// dates inside each standard left as they were, and a sort that shuffled them would make
// the same table look different every time it was drawn.
export function sortRows(rows: readonly Row[], keys: readonly SortKey[]): readonly Row[] {
  if (keys.length === 0) return rows
  return [...rows].sort((left, right) => {
    for (const key of keys) {
      const a = sortValueOf(cellOf(left, key.fieldId))
      const b = sortValueOf(cellOf(right, key.fieldId))
      const order = compare(a, b)
      if (order === 0) continue
      // Reversing the column reverses the values against each other, and leaves a blank
      // where it was. Negating the whole comparison instead would float the rows nobody
      // has filled in to the top of a descending sort.
      const bothPresent = a !== undefined && b !== undefined
      return bothPresent && key.direction === 'desc' ? -order : order
    }
    return 0
  })
}

// Which way a heading points when it is pressed again.
//
// Up, then down, then back to the order the dataset built the rows in -- which for every
// one of them is a sensible order in its own right: scores by due date, records oldest
// first, weeks in the order the term ran. So the third press is a way back rather than a
// press that appears to do nothing, and a teacher who sorted by accident can undo it
// without hunting for the column they touched.
export function nextSort(current: SortKey | undefined, fieldId: FieldId): SortKey | undefined {
  if (current?.fieldId !== fieldId) return { fieldId, direction: 'asc' }
  return current.direction === 'asc' ? { fieldId, direction: 'desc' } : undefined
}
