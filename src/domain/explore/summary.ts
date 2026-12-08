import type { Rounding } from '../schema'
import { type Dataset, type Row, cellOf, measuresOf } from './dataset'
import { type CellValue, type FieldId, keysOf } from './field'

import { numberOf } from './field'
import { measureCell } from './pivot'

// What a chosen set of rows comes to.
//
// Offered for the long shape only. A pivot cell is already a figure over a bucket of rows,
// so averaging a handful of them would be averaging averages -- and in the pivot the cell
// the teacher is looking at is the summary.

export type MeasureSummary = {
  readonly fieldId: FieldId
  readonly label: string
  // Rows that carried a figure, against rows that did not. Both, because "eighteen rows
  // chosen, average 82%" is misleading when eleven of them were never marked.
  readonly n: number
  readonly blanks: number
  readonly total: CellValue
  readonly mean: CellValue
  readonly lowest: CellValue
  readonly highest: CellValue
  // The one figure to lead with, already combined the way the column declares it should
  // be. A teacher is never asked whether they meant the sum or the average.
  readonly headline: CellValue
}

export type Summary = {
  readonly chosen: number
  readonly measures: readonly MeasureSummary[]
}

// The figures for a chosen set of rows.
//
// An empty choice gives no measures rather than a row of zeros: nothing chosen is not a
// choice of nothing, and printing "0 average" over an untouched table would be a figure
// about no children at all.
export function summarize(dataset: Dataset, chosen: readonly Row[], rounding: Rounding): Summary {
  if (chosen.length === 0) return { chosen: 0, measures: [] }
  const measures = measuresOf(dataset)
    // A column that counts rows says nothing about a set of them.
    //
    // It holds a 1 in every row, so over three chosen rows it reports an average of one and
    // a highest of one, which is true and useless. How many rows were chosen is already the
    // first thing the line says.
    .filter((measure) => measure.aggregate !== 'count')
    // A figure that cannot be pooled across a column is left out while the chosen rows
    // differ in that column.
    //
    // The same rule a summary keeps before it draws anything: see Measure.settleFirst. Two
    // benchmark results from different sessions, or two scores from different subjects, are
    // chosen rows like any others, and an average under them would be the figure the
    // summary above declines to draw.
    .filter((measure) => (measure.settleFirst ?? []).every((id) => agreeOn(chosen, id)))
    .flatMap((measure) => {
      const values: number[] = []
      let blanks = 0
      for (const row of chosen) {
        const value = numberOf(cellOf(row, measure.id))
        if (value === undefined) blanks += 1
        else values.push(value)
      }
      // A column nobody chose a figure in is left out entirely. A dataset can carry four
      // measures and a teacher can choose three rows that only fill one of them.
      if (values.length === 0) return []
      const total = values.reduce((sum, n) => sum + n, 0)
      const mean = total / values.length
      const dress = (n: number) => measureCell(measure, n, rounding)
      const leadWith = (): number => {
        switch (measure.aggregate) {
          case 'sum':
            return total
          case 'count':
            return values.length
          case 'min':
            return Math.min(...values)
          case 'max':
            return Math.max(...values)
          // The latest of the chosen rows, which is what a running figure means over a set
          // of them.
          case 'last':
            return values[values.length - 1] ?? mean
          // A median over a handful of chosen rows is not a figure a teacher asked for, so
          // it leads with the mean like the averaged columns do.
          case 'mean':
          case 'median':
            return mean
        }
      }
      return [
        {
          fieldId: measure.id,
          label: measure.label,
          n: values.length,
          blanks,
          total: dress(total),
          mean: dress(mean),
          lowest: dress(Math.min(...values)),
          highest: dress(Math.max(...values)),
          headline: dress(leadWith()),
        },
      ]
    })
  return { chosen: chosen.length, measures }
}

// Whether every row holds the same thing under one column. A row with nothing there agrees
// only with other rows that have nothing there.
function agreeOn(rows: readonly Row[], id: FieldId): boolean {
  const said = (row: Row): string =>
    keysOf(cellOf(row, id))
      .map((part) => part.key)
      .join('\n')
  const first = rows[0]
  if (first === undefined) return true
  const held = said(first)
  return rows.every((row) => said(row) === held)
}

// How many rows a chosen set actually holds, once the rows that are no longer shown have
// been dropped.
//
// Intersected on every derive rather than cleared by each control, because the alternative
// is a footer quoting figures for children a narrowing has taken off the screen -- and
// remembering to clear it is a thing a seventh control would forget to do.
export function chosenRows(rows: readonly Row[], chosen: ReadonlySet<string>): readonly Row[] {
  return chosen.size === 0 ? [] : rows.filter((row) => chosen.has(row.key))
}

// What one row is called, for the label on its own checkbox.
//
// Named after what is in it rather than where it sits, because where it sits is exactly
// what sorting changes: "Choose row 4" means a different child a moment later.
export function rowLabel(dataset: Dataset, row: Row): string {
  const parts: string[] = []
  for (const field of dataset.fields) {
    if (field.role !== 'dimension') continue
    const keys = keysOf(cellOf(row, field.id))
    if (keys.length === 0) continue
    parts.push(keys.map((k) => k.label).join(', '))
    if (parts.length === 2) break
  }
  return parts.join(' ')
}
