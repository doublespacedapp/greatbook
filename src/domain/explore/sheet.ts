import type { CellValue } from './field'
import type { Table } from './table'

// A table as typed spreadsheet cells.
//
// The reason to offer a real workbook rather than only a comma-separated file: a score
// arrives in a spreadsheet as a number that sums and charts, and a date arrives as a date
// that sorts. A file whose every cell is text is a file a teacher has to retype before
// they can do anything with it, and at that point the download has not saved them the
// work it existed to save.
//
// Neutral about which library writes it. This describes what the cells are; putting bytes
// in a file is a boundary concern and lives in the interface, because it needs a zip.

export type SheetCell =
  | { readonly kind: 'blank' }
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'number'
      readonly value: number
      // How the number should read. A percent is stored as the fraction it is, and the
      // format is what makes a spreadsheet show it as 82% -- writing 82 with a percent
      // format would show 8200%.
      readonly format: 'plain' | 'percent' | 'minutes'
    }
  | { readonly kind: 'date'; readonly serial: number }

export type Sheet = {
  readonly name: string
  readonly head: readonly string[]
  readonly rows: readonly (readonly SheetCell[])[]
}

// The epoch a spreadsheet counts days from.
//
// 1899-12-30 rather than 1900-01-01, which is the famous off-by-two: the format was
// written to match a spreadsheet that believed 1900 was a leap year, and every reader
// since has had to keep believing it.
const SHEET_EPOCH = Date.UTC(1899, 11, 30)
const MS_PER_DAY = 86400000

export function dateSerial(date: string): number {
  const [y, m, d] = date.split('-')
  const at = Date.UTC(Number(y), Number(m) - 1, Number(d))
  return Math.round((at - SHEET_EPOCH) / MS_PER_DAY)
}

// One cell, typed.
//
// A blank stays blank rather than becoming an empty string or a zero, which is the same
// distinction the pivot works to keep -- a cell nobody filled in must not sum as nothing.
export function sheetCell(cell: CellValue): SheetCell {
  switch (cell.kind) {
    case 'blank':
      return { kind: 'blank' }
    case 'text':
      return { kind: 'text', text: cell.text }
    case 'multi':
      return cell.parts.length === 0 ? { kind: 'blank' } : { kind: 'text', text: cell.text }
    case 'number':
      return { kind: 'number', value: cell.value, format: 'plain' }
    case 'percent':
      return { kind: 'number', value: cell.fraction, format: 'percent' }
    // The band, in words, as it reads everywhere else.
    //
    // Not the fraction behind it, which is what a level used to be written as: a column
    // reading "2 Developing" on screen and in the comma-separated file arrived in Excel as
    // 70%. The two files disagreed with each other and with the table they were taken from,
    // and a class with percents turned off got them anyway. A level is a name for a band,
    // and the number underneath is how it was arrived at rather than what it is.
    case 'level':
      return { kind: 'text', text: cell.text }
    case 'minutes':
      return { kind: 'number', value: cell.minutes, format: 'minutes' }
    case 'date':
      return { kind: 'date', serial: dateSerial(cell.date) }
  }
}

export function toSheet(table: Table, name: string): Sheet {
  return {
    name,
    head: table.head,
    rows: table.body.map((row) => row.map(sheetCell)),
  }
}

// How wide each column is drawn, worked out from the longest thing in it.
//
// Sized here rather than left to the writer, because a spreadsheet's default width cuts
// off an assignment title and a teacher opening the file should not have to drag a column
// before they can read it. Capped, because one long note must not make a column the width
// of the screen.
export function sheetWidths(sheet: Sheet): readonly number[] {
  return sheet.head.map((heading, column) => {
    let widest = heading.length
    for (const row of sheet.rows) {
      const cell = row[column]
      if (cell === undefined) continue
      const length =
        cell.kind === 'text'
          ? cell.text.length
          : cell.kind === 'blank'
            ? 0
            : cell.kind === 'date'
              ? 10
              : 8
      if (length > widest) widest = length
    }
    return Math.min(Math.max(widest + 2, 10), 40)
  })
}
