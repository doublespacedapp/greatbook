import type { CalendarDate, TimeOfDay } from '../dates'
import { type Dataset, type Row, cellOf, fieldOf } from './dataset'
import { type FieldId, keysOf, numberOf } from './field'

// Narrowing a table.
//
// One filter per column, each holding the values a teacher chose to keep. Several columns
// narrowed at once is an and -- a teacher asking for Avery's reading standards means both
// -- while several values in one column is an or, because asking for two children means
// either of them. That is the reading every filter in this app already has.

export type Filter =
  // Keep the rows whose cell counts as one of these. The keys come from keysOf, so this
  // covers a plain cell and a multi cell alike: a record naming any of the behaviors asked
  // for is kept, which is how the behavior log's own filter reads a record.
  | { readonly kind: 'oneOf'; readonly fieldId: FieldId; readonly keys: readonly string[] }
  // Keep the rows whose date falls between these, either end open.
  //
  // Its own kind rather than a list of every date present, which is what a date column got
  // at first: a term's worth of work is sixty separate dates, and a teacher wanting the
  // fortnight before a parents' evening was being asked to tick fourteen boxes. A range is
  // the question they are actually asking, and it is the question the rest of the app asks
  // about dates everywhere else.
  | {
      readonly kind: 'between'
      readonly fieldId: FieldId
      readonly from: CalendarDate | undefined
      readonly to: CalendarDate | undefined
    }
  // Keep the rows whose clock time falls between these, either end open.
  //
  // Its own kind rather than a list of the hours present, for the same reason a date column
  // does not get a list of its days: "the morning" and "after lunch" are stretches, and a
  // teacher reading them off a column of ticked hours is doing arithmetic the control
  // should have done. Separate from 'between' because the column it narrows holds the hour
  // a record sits in rather than a date, and one kind covering both would have to guess
  // which from the cell it landed on.
  | {
      readonly kind: 'clock'
      readonly fieldId: FieldId
      readonly from: TimeOfDay | undefined
      readonly to: TimeOfDay | undefined
    }
  // Keep the rows that have, or have not, anything recorded here.
  | { readonly kind: 'isBlank'; readonly fieldId: FieldId; readonly blank: boolean }

// The key a row with nothing in a column is grouped and filtered under.
//
// A real key rather than a dropped row, because "how many records named no antecedent" is
// a fair question and the old tables could not answer it. The label is the dataset's own
// word for it, so a blank student and a blank subject can read differently if they should.
// The leading space is what keeps it from colliding with a real value: no key the app
// produces begins with one. It was a NUL byte, which did the same job and made the file
// read as binary -- git refused to diff it, and a source file nobody can review is worse
// than a sentinel that is merely unlikely.
export const NO_VALUE = ' none'

// The hour a stored time sits in. The column this narrows holds whole hours, which is what
// the hour bars on the card count, so both ends of the range are read to the hour too.
function hourOf(time: TimeOfDay): number {
  return Number(time.split(':')[0])
}

function matches(row: Row, filter: Filter): boolean {
  const cell = cellOf(row, filter.fieldId)
  if (filter.kind === 'isBlank') {
    const empty = keysOf(cell).length === 0
    return empty === filter.blank
  }
  if (filter.kind === 'between') {
    // A row with no date in this column cannot be inside a stretch of the calendar, so it
    // is left out rather than kept: a teacher asking for the fortnight before a meeting is
    // not asking for the work that was never dated.
    if (cell.kind !== 'date') return false
    if (filter.from !== undefined && cell.date < filter.from) return false
    if (filter.to !== undefined && cell.date > filter.to) return false
    return true
  }
  if (filter.kind === 'clock') {
    // A record with no time on it is left out, the same way an undated row is left out of a
    // stretch of the calendar: a teacher asking what happened before lunch is not asking
    // about the records nobody noted a time for.
    if (cell.kind !== 'number') return false
    if (filter.from !== undefined && cell.value < hourOf(filter.from)) return false
    if (filter.to !== undefined && cell.value > hourOf(filter.to)) return false
    return true
  }
  if (filter.keys.length === 0) return true
  const keys = keysOf(cell)
  if (keys.length === 0) return filter.keys.includes(NO_VALUE)
  return keys.some((part) => filter.keys.includes(part.key))
}

// The rows that survive every filter.
//
// A filter naming a column this dataset does not have is dropped rather than emptying the
// table. That is what lets a teacher switch what they are looking at with a narrowing
// still up: the parts that still apply keep applying, and the parts that cannot are
// forgotten rather than silently hiding everything.
export function applyFilters(
  dataset: Dataset,
  rows: readonly Row[],
  filters: readonly Filter[],
): readonly Row[] {
  const live = filters
    .filter((f) => fieldOf(dataset, f.fieldId) !== undefined)
    // A range with both ends open narrows nothing. It exists while a teacher has opened the
    // picker and not yet typed a date, and walking every row against it would empty the
    // table under them mid-keystroke.
    .filter(
      (f) =>
        (f.kind !== 'between' && f.kind !== 'clock') || f.from !== undefined || f.to !== undefined,
    )
  if (live.length === 0) return rows
  return rows.filter((row) => live.every((filter) => matches(row, filter)))
}

export type FilterValue = {
  readonly key: string
  readonly label: string
  readonly count: number
}

// What a column offers to narrow by: the values actually present, with how many rows hold
// each, most common first.
//
// Only what is present, because a list of every standard in the framework is not a list of
// the standards this fortnight's work was tagged with, and offering a value that would
// empty the table is offering a dead end.
//
// The count is of rows, and a multi column fans out -- so a record naming two behaviors
// adds one to each of them, and the counts down a fanned column add up to more than the
// table holds. That is the same double-count the behavior tallies have always shown, and
// the dataset's note says so.
export function valuesOf(
  rows: readonly Row[],
  fieldId: FieldId,
  noValueLabel: string,
): readonly FilterValue[] {
  const counts = new Map<string, { label: string; count: number }>()
  for (const row of rows) {
    const parts = keysOf(cellOf(row, fieldId))
    if (parts.length === 0) {
      const seen = counts.get(NO_VALUE)
      if (seen === undefined) counts.set(NO_VALUE, { label: noValueLabel, count: 1 })
      else seen.count += 1
      continue
    }
    for (const part of parts) {
      const seen = counts.get(part.key)
      if (seen === undefined) counts.set(part.key, { label: part.label, count: 1 })
      else seen.count += 1
    }
  }
  const values = [...counts].map(([key, { label, count }]) => ({ key, label, count }))
  // Commonest first, then by name, so the list a teacher reads is stable between draws and
  // the value they are most likely to want is at the top.
  return values.sort((a, b) =>
    b.count === a.count ? a.label.localeCompare(b.label) : b.count - a.count,
  )
}

// How far a numeric column reaches, for a caller that wants to say so. Undefined where the
// column holds no numbers at all.
export function extentOf(
  rows: readonly Row[],
  fieldId: FieldId,
): { readonly min: number; readonly max: number } | undefined {
  let min: number | undefined
  let max: number | undefined
  for (const row of rows) {
    const value = numberOf(cellOf(row, fieldId))
    if (value === undefined) continue
    if (min === undefined || value < min) min = value
    if (max === undefined || value > max) max = value
  }
  return min === undefined || max === undefined ? undefined : { min, max }
}
