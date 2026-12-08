import { explore } from '@/copy'
import {
  type Dataset,
  type Dimension,
  type Filter,
  type FieldId,
  type PivotMatrix,
  type Row,
  type SortKey,
  type Table,
  applyFilters,
  groupableOf,
  dimensionsOf,
  fieldOf,
  longTable,
  measuresOf,
  pivot,
  pivotTable,
  noRows,
  sortRows,
  sortValueOf,
} from '@/domain/explore'
import type { Rounding } from '@/domain/schema'

// What the viewer is currently showing, and how that becomes a table.
//
// One place, and pure. Every control writes into this and nothing else, and the table on
// screen and the file that downloads are both read out of the same derive -- which is what
// makes "download what I am looking at" a promise that can be checked rather than a second
// code path that agrees with the first until it does not.

export type Shape = 'long' | 'pivoted'

export type PivotChoice = {
  readonly rowField: FieldId | undefined
  readonly columnField: FieldId | undefined
  readonly measure: FieldId | undefined
}

export type TableViewState = {
  readonly shape: Shape
  readonly pivot: PivotChoice
  readonly sort: readonly SortKey[]
  readonly filters: readonly Filter[]
  readonly hidden: readonly FieldId[]
  // The columns a teacher has dragged into an order of their own, first to last.
  //
  // Empty means the order the dataset declared its fields in, which is the order they are
  // read in: who, then what, then when, then the figures. Only the columns actually moved
  // need be in here -- anything absent keeps its place after them.
  readonly order: readonly FieldId[]
  // Ordering and hiding in a summary, which cannot be said in fields.
  //
  // A summary's columns are values a teacher spread across the top -- one per child, one per
  // subject -- so there is no field to name and no field to order the underlying rows by.
  // Pressing "Math" has to order the summary's own lines by what is in that column, and
  // hiding it has to drop that column from the summary rather than from the dataset.
  //
  // Held apart from sort and hidden for that reason: those name fields and survive a change
  // of dataset, while these name a position and a value and do not.
  readonly pivotSort: { readonly column: number; readonly dir: 'asc' | 'desc' } | undefined
  readonly pivotHidden: readonly string[]
  // The summary columns a teacher has dragged into an order of their own, by the value on
  // each. The same rule `order` keeps for fields: the moved ones first, then everything they
  // have not touched, so a column that appears later falls in after them rather than going
  // missing.
  readonly pivotOrder: readonly string[]
}

// Before any dataset has been read.
//
// The pivot fields are empty because they name columns, and which columns exist is a fact
// about a dataset. Reconcile fills them in from whichever dataset arrives first, which is
// the same path a change of dataset takes -- so there is one rule for "these fields do not
// fit this dataset" rather than one for the first render and another for the rest.
export const nothingYet: TableViewState = {
  shape: 'long',
  pivot: { rowField: undefined, columnField: undefined, measure: undefined },
  sort: [],
  filters: [],
  hidden: [],
  order: [],
  pivotSort: undefined,
  pivotHidden: [],
  pivotOrder: [],
}

// What a dataset opens as.
//
// The first dimension down the side and the first measure in the cells, which for every
// dataset here is the reading its own card led with: scores by child, records by week,
// minutes by subject. The column across the top is left empty, so the table opens as a
// list of groups with one figure each rather than as a grid a teacher has to decode.
export function defaultsFor(dataset: Dataset, shape: Shape = 'long'): TableViewState {
  // The groupable ones, which is not every column: reading one child, Student holds that
  // child's name on every row and is the first dimension every dataset declares -- so it
  // was the default, and a teacher switching to Summary on one child got a one-row table.
  const dimensions = groupableOf(dataset)
  const measures = measuresOf(dataset)
  // Whatever is left to go down the side once the dataset's own column has gone across the
  // top, where it declares one. See Dataset.across.
  const across = dimensions.find((f) => f.id === dataset.across)?.id
  return {
    shape,
    pivot: {
      rowField: dimensions.find((f) => f.id !== across)?.id,
      columnField: across,
      measure: measures[0]?.id,
    },
    sort: [],
    filters: [],
    hidden: [],
    order: [],
    pivotSort: undefined,
    pivotHidden: [],
    pivotOrder: [],
  }
}

// The pivot choices a dataset can still honor, once the teacher has changed what they are
// looking at underneath one.
//
// Kept rather than reset where the new dataset has a column of the same name -- most of
// them have a Student and a Date -- and replaced with that dataset's own default where it
// does not. Resetting everything would throw away a reading a teacher had just set up; and
// keeping a field that no longer exists would leave the table blank with no way to see why.
// Returns the state it was given, untouched, where every field it names still exists.
//
// That identity matters as much as the reconciling does. This runs on every render, and a
// fresh object every time means nothing downstream can be memoized: deriving the table --
// narrowing, ordering and laying out every row -- ran again on every pointer move of a
// sweep, which is exactly what made the gesture feel heavy.
export function reconcile(dataset: Dataset, state: TableViewState): TableViewState {
  const has = (id: FieldId | undefined): boolean =>
    id !== undefined && dataset.fields.some((f) => f.id === id)
  // An axis has to be a column worth grouping by as well as one that exists. A teacher who
  // had a summary by child and then switched to reading one child carried the field across
  // -- it is still in the dataset -- and landed on a summary one row deep.
  const groupable = groupableOf(dataset)
  const canGroup = (id: FieldId | undefined): boolean =>
    id !== undefined && groupable.some((f) => f.id === id)
  const fits =
    (state.pivot.rowField === undefined || canGroup(state.pivot.rowField)) &&
    (state.pivot.columnField === undefined || canGroup(state.pivot.columnField)) &&
    (state.pivot.measure === undefined || has(state.pivot.measure)) &&
    state.sort.every((key) => has(key.fieldId)) &&
    state.filters.every((filter) => has(filter.fieldId)) &&
    state.hidden.every((id) => has(id)) &&
    state.order.every((id) => has(id))
  // Still missing the fields a fresh dataset should fill in, which is the one case where an
  // untouched state is not yet the right one: the pivot opens with nothing named.
  //
  // One axis is enough. A teacher who swapped a list of groups onto its side has a summary
  // with nothing down the side on purpose, and treating that as unfinished put the old
  // field straight back -- the swap undid itself between one render and the next.
  const complete =
    (state.pivot.rowField !== undefined || state.pivot.columnField !== undefined) &&
    state.pivot.measure !== undefined
  if (fits && complete) return state

  const fallback = defaultsFor(dataset, state.shape)
  return {
    ...state,
    pivot: {
      // A row field is filled in only when there is no axis left at all. Kept empty where
      // the teacher emptied it and the top still holds something, which is the swapped
      // reading.
      rowField: canGroup(state.pivot.rowField)
        ? state.pivot.rowField
        : canGroup(state.pivot.columnField)
          ? undefined
          : fallback.pivot.rowField,
      columnField: canGroup(state.pivot.columnField) ? state.pivot.columnField : undefined,
      measure: has(state.pivot.measure) ? state.pivot.measure : fallback.pivot.measure,
    },
    sort: state.sort.filter((key) => has(key.fieldId)),
    filters: state.filters.filter((filter) => has(filter.fieldId)),
    hidden: state.hidden.filter((id) => has(id)),
    order: state.order.filter((id) => has(id)),
  }
}

export type TableView = {
  // The rows that survived the narrowing, in the order they are shown. What the long shape
  // draws and what a choice of rows is counted against.
  readonly rows: readonly Row[]
  readonly all: number
  readonly table: Table
  // Set in the pivoted shape, so the viewer can say when a figure counted a row twice.
  readonly matrix: PivotMatrix | undefined
  readonly columns: readonly FieldId[]
  // The field behind each heading, aligned with the table's head, or undefined where a
  // heading is not a field.
  //
  // Empty in the crossed shape on purpose. There the headings are values a teacher chose
  // to spread across the top, not columns of the dataset, so there is no field to order by
  // -- and ordering the underlying rows would leave the headings exactly where they were,
  // which is a press that looks broken.
  readonly sortFields: readonly (FieldId | undefined)[]
  // The column a summary of this dataset cannot be drawn without, while it is still
  // unsettled. Undefined whenever the summary is safe to draw, which includes every dataset
  // that declares no such column and the whole of the details shape.
  //
  // See Dataset.summaryNeeds. Reported rather than quietly drawn empty, because a teacher
  // who sees no table needs to know it is a question waiting for an answer and not a class
  // with nothing in it.
  readonly unsettled: Dimension | undefined
  // One entry per drawn row, aligned with table.body: what to remember a chosen row by, and
  // the facts behind it.
  //
  // The two shapes differ only in what a drawn row stands for. In the details it is one
  // fact, so its band is itself. In a summary it is a group, so its band is the work that
  // went into the figures on that line -- which is what lets choosing rows mean the same
  // thing in both, and lets the figures underneath be counted over facts rather than over
  // the cells above them.
  readonly bands: readonly Band[]
  // What each heading offers, aligned with table.head.
  //
  // Worked out here so the table draws one kind of heading rather than two. The two shapes
  // disagree about what a column is -- a field of the dataset, or a value spread across the
  // top -- and that difference used to reach the component as "the crossed shape has no
  // sortable headings at all". It is a narrower difference than that: a summary column can
  // be ordered by and hidden like any other, and only the funnel needs a field to narrow.
  readonly heads: readonly HeadInfo[]
  // The summary columns a teacher has taken off, by the words that were on them.
  //
  // Carried out because the matrix handed over has already had them dropped, and a rail
  // offering "put back elem-bh3k" instead of "put back Math" is a rail nobody can use. Empty
  // in the details, where a hidden column is a field and the dataset still names it.
  readonly hiddenColumns: readonly { readonly key: string; readonly label: string }[]
}

export type Band = { readonly key: string; readonly rows: readonly Row[] }

export type HeadInfo = {
  readonly sort: 'asc' | 'desc' | undefined
  readonly canSort: boolean
  readonly canHide: boolean
  // The column a funnel on this heading narrows, where there is one. Undefined for a
  // summary's value columns: "Math" is a value of the column spread across the top, so a
  // funnel there would narrow the whole axis rather than that heading.
  readonly filterField: FieldId | undefined
}

// Which columns the long shape draws, in the order it draws them.
//
// The teacher's order first, then everything they have not moved, in the order the dataset
// declared it. Built that way rather than storing a full permutation so that a dataset
// gaining a column does not leave it off the table: an unknown column simply falls in after
// the moved ones instead of being silently absent.
export function shownColumns(dataset: Dataset, state: TableViewState): readonly FieldId[] {
  const visible = dataset.fields
    // A column that counts rows is left off the details.
    //
    // It holds a 1 in every row, because that is what it is for: dropped into a summary
    // cell it becomes "how many", which is the question these logs are most often asked.
    // As a column of ones beside the facts it is pure noise, and a teacher reading
    // "Records 1" down a table is right to wonder what it could possibly mean.
    .filter((f) => f.role !== 'measure' || f.aggregate !== 'count')
    .filter((f) => !state.hidden.includes(f.id))
    .map((f) => f.id)
  if (state.order.length === 0) return visible
  const moved = state.order.filter((id) => visible.includes(id))
  return [...moved, ...visible.filter((id) => !moved.includes(id))]
}

// The column the chosen figure cannot be summarised across, while it is still unsettled.
//
// Asked of the measure rather than of the dataset, because it is the figure that cannot be
// pooled and not the table: counting how many pieces of work a child has done is a fair
// question across every subject, while averaging their scores across two is not. Asked of
// the dataset it refused both.
//
// Settled two ways, and either is enough, because both leave every cell holding results
// that belong together. Narrowed to a single value means the whole table is one subject.
// Used as one of the two axes means each cell is one subject, which is a reading a teacher
// may well want -- every child down the side and every subject across the top -- and
// demanding a filter as well would be refusing to draw a table that was already sound.
//
// See Measure.settleFirst for which figures declare one and why.
export function unsettledFor(
  dataset: Dataset,
  state: TableViewState,
  measureId: FieldId | undefined,
): Dimension | undefined {
  const measure = measureId === undefined ? undefined : fieldOf(dataset, measureId)
  const needed = measure?.role === 'measure' ? (measure.settleFirst ?? []) : []
  // The first one still open, in the order the figure declares them, so a teacher is asked
  // one question at a time and in the same order every time.
  const open = needed.find((id) => {
    if (state.pivot.rowField === id || state.pivot.columnField === id) return false
    const filter = state.filters.find((f) => f.fieldId === id)
    return !(filter?.kind === 'oneOf' && filter.keys.length === 1)
  })
  return open === undefined ? undefined : dimensionsOf(dataset).find((f) => f.id === open)
}

// Every column any of this dataset's figures has to be settled against, for the rail: the
// control belongs above the pivot fields whether or not the measure chosen right now needs
// it, or it would appear and vanish as a teacher changed which figure they were reading.
export function settleableFields(dataset: Dataset): readonly FieldId[] {
  const needed = new Set(
    dataset.fields.flatMap((f) => (f.role === 'measure' ? (f.settleFirst ?? []) : [])),
  )
  return [...needed]
}

// A summary with its hidden columns dropped and its lines put in the asked-for order.
//
// Done to the matrix rather than to the rows underneath, because a summary's columns are
// values rather than fields: ordering the dataset's rows by "Math" would leave the summary
// exactly as it was, which is a heading that looks broken when pressed. Here pressing a
// heading reorders the lines by the figures in that column, which is what it appears to do.
//
// Column 0 is the row headings, so it orders by the words down the side. The rest are the
// matrix's own columns, one to the left.
function shapeMatrix(matrix: PivotMatrix, state: TableViewState): PivotMatrix {
  // The moved columns first, in the order they were moved into, then everything untouched in
  // the order the summary built it. The same rule shownColumns keeps for fields, so a value
  // that turns up later falls in after the moved ones rather than going missing.
  const present = matrix.columnHeadings.map((heading, at) => ({ heading, at }))
  const moved = state.pivotOrder.flatMap((key) => present.filter((c) => c.heading.key === key))
  const rest = present.filter((c) => !state.pivotOrder.includes(c.heading.key))
  const keep = [...moved, ...rest].filter(({ heading }) => !state.pivotHidden.includes(heading.key))
  const narrowed: PivotMatrix = {
    ...matrix,
    columnHeadings: keep.map((k) => k.heading),
    cells: matrix.cells.map((row) => keep.map((k) => row[k.at] ?? noRows)),
    columnTotals: keep.map((k) => matrix.columnTotals[k.at] ?? noRows),
  }

  const order = state.pivotSort
  if (order === undefined) return narrowed
  // Blanks last whichever way it is pointing, the same rule sortRows keeps: a group with
  // nothing behind it is not a low figure.
  const at = (row: number): number | string | undefined => {
    // Column 0 is the words down the side, and it orders by what those words stand for
    // where they stand for something -- the weekday's place in the school week, the date,
    // the level's band. Ordering by the label ran the days of the week alphabetically.
    if (order.column === 0) {
      const heading = narrowed.rowHeadings[row]
      return heading?.sort ?? heading?.label
    }
    const cell = narrowed.cells[row]?.[order.column - 1]
    return cell === undefined || cell.kind === 'noRows' ? undefined : sortValueOf(cell.value)
  }
  const places = narrowed.rowHeadings
    .map((_, i) => i)
    .sort((a, b) => {
      const left = at(a)
      const right = at(b)
      if (left === undefined) return right === undefined ? a - b : 1
      if (right === undefined) return -1
      const by = left < right ? -1 : left > right ? 1 : 0
      return (order.dir === 'asc' ? by : -by) || a - b
    })
  return {
    ...narrowed,
    rowHeadings: places.map((i) => narrowed.rowHeadings[i] ?? { key: '', label: '' }),
    rowGroups: places.map((i) => narrowed.rowGroups[i] ?? []),
    cells: places.map((i) => narrowed.cells[i] ?? []),
    rowTotals: places.map((i) => narrowed.rowTotals[i] ?? noRows),
  }
}

// The table, from the dataset and the state and nothing else.
export function derive(dataset: Dataset, state: TableViewState, rounding: Rounding): TableView {
  const narrowed = applyFilters(dataset, dataset.rows, state.filters)
  const rows = sortRows(narrowed, state.sort)
  const columns = shownColumns(dataset, state)

  if (state.shape === 'pivoted') {
    const { rowField, measure } = state.pivot
    const unsettled = unsettledFor(dataset, state, measure)
    const raw =
      measure === undefined ||
      (rowField === undefined && state.pivot.columnField === undefined) ||
      unsettled !== undefined
        ? undefined
        : pivot(
            dataset,
            rows,
            { rowField, columnField: state.pivot.columnField, measure },
            rounding,
            explore.nothingRecorded,
          )
    const matrix = raw === undefined ? undefined : shapeMatrix(raw, state)
    // Named from the summary as it was built, before its hidden columns were dropped.
    const hiddenColumns =
      raw === undefined ? [] : raw.columnHeadings.filter((h) => state.pivotHidden.includes(h.key))
    const heading = dataset.fields.find((f) => f.id === rowField)?.label ?? ''
    return {
      rows,
      all: dataset.rows.length,
      matrix,
      columns,
      sortFields: [],
      unsettled,
      hiddenColumns,
      bands:
        matrix === undefined
          ? []
          : matrix.rowHeadings.map((heading, at) => ({
              key: heading.key,
              rows: matrix.rowGroups[at] ?? [],
            })),
      // No heading here narrows anything. A summary's columns are values rather than fields,
      // so a funnel on "Math" would narrow the field spread across the top -- changing which
      // columns there are at all rather than narrowing the one it hangs on -- and the same
      // picker would hang off every heading offering the same list. A summary is narrowed
      // from the rail, where a filter reads as what it does: fewer facts behind every cell.
      //
      // Everything can be ordered by, and everything but the labels can be hidden -- hiding
      // those would leave a summary whose lines have no names.
      heads:
        matrix === undefined
          ? []
          : [undefined, ...matrix.columnHeadings].map((_, at) => ({
              sort: state.pivotSort?.column === at ? state.pivotSort.dir : undefined,
              canSort: true,
              canHide: at > 0,
              filterField: undefined,
            })),
      table:
        matrix === undefined
          ? { caption: dataset.title, head: [], body: [], numeric: [] }
          : pivotTable(matrix, heading, dataset.title),
    }
  }

  return {
    rows,
    all: dataset.rows.length,
    matrix: undefined,
    columns,
    sortFields: columns,
    unsettled: undefined,
    hiddenColumns: [],
    bands: rows.map((row) => ({ key: row.key, rows: [row] })),
    heads: columns.map((id) => ({
      sort: state.sort.find((key) => key.fieldId === id)?.direction,
      canSort: true,
      canHide: true,
      filterField: id,
    })),
    table: longTable(dataset, rows, columns, dataset.title),
  }
}
