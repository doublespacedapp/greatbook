import type { BehaviorCounting } from '../compute/behavior-episodes'
import type { DateRange } from '../dates'
import type { SectionId, StudentId } from '../ids'
import {
  type CellValue,
  type Dimension,
  type Field,
  type FieldId,
  type Measure,
  blank,
} from './field'

// A body of numbers, as rows at one stated grain.
//
// Every table the viewer can draw is a filtering, an ordering or a pivot of one of these.
// That is the whole design: the Trends tab used to hold seven hand-written tables, five of
// which turned out to be the same behavior log grouped five different ways, and two of
// which were one set of weekly figures at two levels of aggregation. Writing the facts out
// once and grouping them on demand replaces all seven and answers questions none of them
// could.

export type DatasetId =
  | 'scores'
  | 'standardLevels'
  | 'benchmarkResults'
  | 'behaviorRecords'
  | 'behaviorEpisodes'
  | 'scheduledBlocks'
  | 'serviceWeeks'
  | 'minutesMissed'

export type Row = {
  // Stable across rebuilds of the same document, so a chosen row stays chosen through a
  // re-sort and a re-narrow.
  //
  // Built from the ids behind the grain and never from a position, because a row's
  // position is exactly what sorting changes -- a selection keyed on the index would
  // follow the slot rather than the child.
  readonly key: string
  readonly cells: ReadonlyMap<FieldId, CellValue>
}

export type Dataset = {
  readonly id: DatasetId
  readonly title: string
  // One sentence saying what a single row is.
  //
  // On screen, not only here. A table whose grain is unstated is a table a teacher can
  // misread without ever finding out: forty rows for twenty children means something quite
  // different if a row is a child than if a row is a piece of work.
  readonly grain: string
  // Said out loud where a figure needs a caveat -- a dimension that double-counts, or a
  // dataset that does not obey the date range the rest of the tab does. Undefined where
  // there is nothing to warn about, rather than an empty string nobody renders.
  readonly note: string | undefined
  // The column a summary of this dataset opens with across the top. Undefined for a dataset
  // that opens as a list of groups with one figure each, which is most of them.
  //
  // Benchmark results declare their session here. The score there cannot be pooled across
  // sessions (see Measure.settleFirst), so a summary opening with nothing across the top
  // would open on a refusal.
  readonly across?: FieldId
  // Which column a figure must be settled against is declared on the measure that cannot be
  // pooled, as Measure.settleFirst -- not here. It was a property of the whole dataset and
  // that was one step too coarse: it also refused to count how many results each child had,
  // which is a count and pools safely across any number of screeners.
  readonly fields: readonly Field[]
  readonly rows: readonly Row[]
}

// Who is being read, as the domain takes it.
//
// Its own type rather than the interface's TrendScope, because the domain cannot import
// the interface and because the two say different things: TrendScope carries a null mode
// and a possibly-absent student, being a record of what the teacher has and has not chosen
// yet, and by the time a dataset is built those have been resolved to an answer.
export type ExploreScope =
  { readonly kind: 'class' } | { readonly kind: 'student'; readonly studentId: StudentId }

export type ExploreInput = {
  readonly sectionId: SectionId
  readonly range: DateRange
  readonly scope: ExploreScope
  // How the behavior rows are counted. Read only by the behavior builders; left out, a
  // record is counted on its own.
  readonly behaviorCounting?: BehaviorCounting | undefined
}

// A cell, or blank where the row has nothing under that name.
//
// Every read goes through here so that a dataset may leave a cell out rather than store a
// blank for it, and so no caller has to remember which of the two it is looking at.
export function cellOf(row: Row, id: FieldId): CellValue {
  return row.cells.get(id) ?? blank
}

export function fieldOf(dataset: Dataset, id: FieldId): Field | undefined {
  return dataset.fields.find((f) => f.id === id)
}

export function dimensionsOf(dataset: Dataset): readonly Dimension[] {
  return dataset.fields.filter((f): f is Dimension => f.role === 'dimension')
}

// The columns worth grouping a summary by, which is not every column.
//
// A column holding one value throughout gives a summary one band deep. Reading one child,
// Student is that column -- and it is the first dimension every dataset declares, so it was
// the default as well. See Dimension.groupable.
export function groupableOf(dataset: Dataset): readonly Dimension[] {
  return dimensionsOf(dataset).filter((f) => f.groupable !== false)
}

// Everything a pivot may put in a cell, and everything a chosen set of rows can be
// summarized by.
//
// A running measure is included, because it combines by `last` and that is exact wherever
// a cell holds one row. The cell carries how many rows it held, so the interface can mark
// the ones where the figure is the latest of several rather than the only one.
export function measuresOf(dataset: Dataset): readonly Measure[] {
  return dataset.fields.filter((f): f is Measure => f.role === 'measure')
}
