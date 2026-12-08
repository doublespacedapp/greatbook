import type { CalendarDate } from '../dates'
import type { BenchmarkBand, Scale } from '../schema'

// What one thing in a table is, and what a column of them is.
//
// The table viewer is one screen over every body of numbers this app holds, so it cannot
// know in advance what a column contains. A dataset describes its own columns with the
// types here, and the viewer, the sorter, the pivot and both file writers read nothing but
// these -- which is what lets a seventh dataset arrive without any of them changing.

// A column's name, as the dataset that declared it spells it.
export type FieldId = string & { readonly __brand: 'FieldId' }

export function fieldId(id: string): FieldId {
  return id as FieldId
}

// One part of a cell holding several names: one standard on a piece of work, one behavior
// on a record. The key is what a filter and a pivot group by; the label is what is read.
//
// The third is what it orders by, where the words are not the order.
//
// A summary grouped down the side by Day of the week is the case. Its headings are words,
// so ordering them by the words ran Friday, Monday, Thursday, Tuesday, Wednesday -- a
// column of days in alphabetical order, which is not an order anybody reads a week in.
// Dates and levels had the same fault: "Oct 16" before "Sep 14", "Meeting" before
// "Secure". The quantity underneath was there all along in the cell; it just never reached
// the heading.
//
// Undefined for a plain text column, where the words genuinely are the order and the rows
// arrive in the order the table was already sorted in. See headingsOf.
export type MultiPart = {
  readonly key: string
  readonly label: string
  readonly sort?: number | string
}

// A cell carries the thing it is and the words for it, together.
//
// Both, because the two are wanted at different moments and neither derives the other
// cheaply: sorting, summing and a spreadsheet's number cell want the quantity, while a
// table cell, a comma-separated field and a screen reader want the sentence. Working the
// words out again at the point of display is how a column ends up sorted by a string that
// reads "1,024" and puts it before "9".
// What a figure can be shaded by: the scale or the ranges it is read against.
//
// The thing it is measured on rather than a color, because which color is a decision for
// whatever draws the cell -- and the domain knows which scale a level is on, which a table
// handed only "77%" cannot work back to. A benchmark score carries the ranges of its own
// session, since the same screener asks for more in the spring than in the autumn.
//
// Compared by the scale or the ranges themselves (see sameShade), so a cell combined from
// several rows keeps its shading only when all of them were read against one thing.
export type Shade =
  | { readonly kind: 'level'; readonly scale: Scale }
  | { readonly kind: 'bands'; readonly bands: readonly BenchmarkBand[] }

export function sameShade(a: Shade | undefined, b: Shade | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  if (a.kind === 'level') return b.kind === 'level' && a.scale === b.scale
  return b.kind === 'bands' && a.bands === b.bands
}

export function shadeOf(cell: CellValue): Shade | undefined {
  return cell.kind === 'number' || cell.kind === 'percent' || cell.kind === 'level'
    ? cell.shade
    : undefined
}

export type CellValue =
  // Nothing was recorded. Distinct from zero everywhere in here, and sorted last: a score
  // nobody has entered is not a low score, and a week with no minutes logged is not a week
  // of no teaching.
  | { readonly kind: 'blank' }
  // Words, and where they stand when the words are not the order. A standard is the case:
  // read as text, a standard with no code files among the codes by its first letter and
  // 4.NBT.B.10 comes before 4.NBT.B.5, where a teacher arranged them as a tree. Absent for
  // ordinary words, which order as themselves.
  | { readonly kind: 'text'; readonly text: string; readonly order?: number | undefined }
  | {
      readonly kind: 'number'
      readonly value: number
      readonly text: string
      readonly shade?: Shade | undefined
    }
  // A fraction between 0 and 1, the way the whole domain carries a percent. The text has
  // already been through formatPercent with the class's own rounding, so a table and a
  // report card round a mark the same way.
  | {
      readonly kind: 'percent'
      readonly fraction: number
      readonly text: string
      readonly shade?: Shade | undefined
    }
  // A band on the class's mastery scale, and the fraction it was read from.
  //
  // Its own kind rather than a percent carrying the band's name as its words, which is what
  // this was. Everything that read the quantity behaved correctly -- it sorts and averages
  // by the fraction, as it should -- but the spreadsheet writer types a cell from its kind,
  // so a column reading "2 Developing" on screen and in the comma-separated file arrived in
  // Excel as 70%. In a class with percents turned off that is the one figure the whole
  // column exists to avoid, put in a file by the app that refuses to show it.
  | {
      readonly kind: 'level'
      readonly fraction: number
      readonly text: string
      readonly shade?: Shade | undefined
    }
  | { readonly kind: 'minutes'; readonly minutes: number; readonly text: string }
  | { readonly kind: 'date'; readonly date: CalendarDate; readonly text: string }
  // Several names in one cell. The text is them joined for reading; the parts are what a
  // pivot fans out over and what a filter matches against.
  | { readonly kind: 'multi'; readonly parts: readonly MultiPart[]; readonly text: string }

export type CellKind = CellValue['kind']

export const blank: CellValue = { kind: 'blank' }

// How a quantity combines when several rows land in one place.
//
// Declared by the field and never asked of the teacher. A mean of means is not a mean, and
// which of sum or average is right for a column is a fact about the column rather than a
// preference -- minutes add up, a percentage does not.
// `last` is what a running figure combines by: the level after the most recent piece of
// work in the group, which is the level as of the end of it. Averaging running averages
// would answer nothing, and taking the latest one is the only combination of them that
// means something. It relies on the dataset building its rows in date order, which the
// one dataset that uses it does.
export type Aggregation = 'sum' | 'mean' | 'median' | 'count' | 'min' | 'max' | 'last'

// Something a row is, which a table can be grouped or narrowed by.
export type Dimension = {
  readonly role: 'dimension'
  readonly id: FieldId
  readonly label: string
  readonly kind: 'text' | 'date' | 'number' | 'multi'
  // True where one row holds several values at once, so a pivot over this counts the row
  // once for each of them.
  //
  // Its own flag rather than read off the kind, because the warning a teacher is owed is
  // about the counting and not about the shape of the cell: standards on a piece of work
  // and behaviors on a record both double-count, and both have to say so.
  readonly fanOut: boolean
  // Which control narrows this column best.
  //
  // A list of the values present is the right answer for most columns and the wrong one for
  // three. A date column offers sixty separate days over a term, where the question a
  // teacher is actually asking is a stretch of the calendar. A clock column is that same
  // question asked of one day. A day of the week has exactly five answers, which is a row of
  // buttons rather than a list to open and search.
  //
  // Declared by the dataset rather than guessed from the kind, because the kind cannot tell
  // the day of the week apart from any other small number.
  readonly picker?: 'values' | 'dates' | 'clock' | 'weekday'
  // False where every row in this dataset holds the same value, so grouping by it is a
  // summary of one band.
  //
  // Student, when the teacher is reading one child. The rows are that child's, so the
  // column says their name over and over: offering it down the side gives a summary one
  // row deep, and it is the first dimension every dataset declares, so it was also the
  // default -- a teacher switching to Summary on one child got a one-row table.
  //
  // The column itself stays. It is what names the child in the details and in the file
  // that downloads, and a spreadsheet of one child's work with no name in it is worse than
  // a column that repeats. What goes is the offer to group by it.
  readonly groupable?: boolean
}

// Something a row measures, which a table can add up.
export type Measure = {
  readonly role: 'measure'
  readonly id: FieldId
  readonly label: string
  readonly kind: 'number' | 'percent' | 'minutes' | 'level'
  readonly aggregate: Aggregation
  // The scale a 'level' measure reads its fraction on. Undefined for every other kind.
  //
  // Carried on the field rather than looked up where a figure is dressed, because combining
  // a column happens in the domain -- a pivot cell, a total, the line under a chosen set of
  // rows -- and none of those places has a class to hand. Without it an averaged Level
  // column came out as "77%" under a heading reading Level, which is the one figure the
  // column exists not to show.
  readonly scale?: Scale | undefined
  // A running or cumulative figure rather than a fact about one row on its own.
  //
  // The level after a piece of work is a window over an ordered series. It combines by
  // `last` and by nothing else, and it is exact only where a cell holds one row -- which
  // is what the pivot reproducing the chart's own table does. A cell holding several says
  // how many it held, so the interface can mark it.
  readonly windowed: boolean
  // A column this figure has to be settled against before a summary of it means anything.
  //
  // Some figures are not comparable across one of their dataset's own columns. A benchmark
  // is the plain case: a reading screener out of two hundred and a math screener out of
  // fifty are both in the Score column, and averaging a child across the two gives a number
  // standing for nothing -- drawn with the same confidence as a real one. A score is the
  // same across subjects: Math is marked out of what Math is marked out of, and the average
  // of a child's Math and Reading is an average of two different things.
  //
  // Settled means narrowed to a single value, or used as one of the two axes, since either
  // way a cell holds one screener or one subject only.
  //
  // On the measure rather than on the dataset, which is where it started. Declared for the
  // whole dataset it also refused to count how many pieces of work each subject holds --
  // and a count pools perfectly safely, because counting things does not care whether they
  // were marked on the same scale. What cannot be pooled is an average, so the figure that
  // cannot be pooled is what carries the rule.
  //
  // A list, because a figure can fail to pool across more than one column, and every one of
  // them has to be settled. A benchmark score is not comparable across two screeners, and it
  // is not one figure across two sessions of the same screener either: the fall and the
  // spring score are the same child measured twice, and their average is neither.
  readonly settleFirst?: readonly FieldId[]
}

export type Field = Dimension | Measure

// What sorting compares.
//
// Undefined for blank, which every comparator here puts last rather than lowest. A multi
// cell compares by its joined text, because there is no one value a list of names has.
export function sortValueOf(cell: CellValue): number | string | undefined {
  switch (cell.kind) {
    case 'blank':
      return undefined
    case 'text':
      return cell.order ?? cell.text
    case 'number':
      return cell.value
    case 'percent':
      return cell.fraction
    // Ordered and combined by the fraction it was read from, the same as a percent: the
    // bands run in that order, so a level sorts into the right place and averages properly.
    // Only its words differ.
    case 'level':
      return cell.fraction
    case 'minutes':
      return cell.minutes
    case 'date':
      return cell.date
    case 'multi':
      return cell.parts.length === 0 ? undefined : cell.text
  }
}

// The quantity behind a cell, for adding up. Undefined wherever there is no number to add,
// which includes every dimension: a table cannot average a list of names.
export function numberOf(cell: CellValue): number | undefined {
  switch (cell.kind) {
    case 'number':
      return cell.value
    case 'percent':
      return cell.fraction
    // Ordered and combined by the fraction it was read from, the same as a percent: the
    // bands run in that order, so a level sorts into the right place and averages properly.
    // Only its words differ.
    case 'level':
      return cell.fraction
    case 'minutes':
      return cell.minutes
    case 'blank':
    case 'text':
    case 'date':
    case 'multi':
      return undefined
  }
}

// What a dimension's cell counts as, for grouping and for narrowing.
//
// One key for an ordinary cell and one per part for a multi cell. An empty list is a row
// that belongs in no group, which a pivot gives its own bucket rather than dropping: a
// record naming no antecedent is a record, and a teacher looking for how often that
// happens is asking a fair question.
export function keysOf(cell: CellValue): readonly MultiPart[] {
  switch (cell.kind) {
    case 'blank':
      return []
    case 'multi':
      return cell.parts
    // Each part carries what it orders by as well, which is the same quantity sortValueOf
    // reads. Text has none unless it says where it stands: its words are its order.
    case 'text':
      return [
        cell.order === undefined
          ? { key: cell.text, label: cell.text }
          : { key: cell.text, label: cell.text, sort: cell.order },
      ]
    case 'number':
      return [{ key: String(cell.value), label: cell.text, sort: cell.value }]
    case 'percent':
      return [{ key: String(cell.fraction), label: cell.text, sort: cell.fraction }]
    case 'level':
      return [{ key: String(cell.fraction), label: cell.text, sort: cell.fraction }]
    case 'minutes':
      return [{ key: String(cell.minutes), label: cell.text, sort: cell.minutes }]
    case 'date':
      return [{ key: cell.date, label: cell.text, sort: cell.date }]
  }
}

// The words in a cell. What a comma-separated field holds and what a search matches.
export function textOf(cell: CellValue): string {
  return cell.kind === 'blank' ? '' : cell.text
}
