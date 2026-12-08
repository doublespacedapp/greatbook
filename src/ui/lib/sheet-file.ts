import { type Sheet, type SheetCell, sheetWidths } from '@/domain/explore'

// Turning a described workbook into the bytes of one.
//
// The only file that knows a spreadsheet library exists. The domain says what the cells
// are and what type each one holds; putting them into a zip of XML is a boundary concern,
// and keeping it here means the shape of a workbook stays testable without a zip.
//
// The import is dynamic, so the hundred kilobytes it costs are fetched the first time a
// teacher downloads a spreadsheet and never by the teacher who never does.

// What the writer takes for one cell. Named here rather than imported, so the dynamic
// import stays the only reference to the library and nothing else in the app has to know
// its types.
type Written = {
  value?: string | number | Date
  type?: typeof String | typeof Number | typeof Date
  format?: string
  fontWeight?: 'bold'
  align?: 'right'
}

// How each kind of cell is written.
//
// A percent goes out as the fraction it is with a percent format over it, so the column
// adds up and charts in the spreadsheet rather than arriving as text a teacher has to
// convert. A date goes out as a date, for the same reason. This is the whole argument for
// offering a workbook at all: a file of strings would be the comma-separated one in a zip.
//
// A blank stays genuinely empty. Writing it as a zero would undo the distinction the pivot
// works to keep, at the last possible moment: a week nobody was scheduled for is not a
// week of no minutes.
function written(cell: SheetCell): Written {
  switch (cell.kind) {
    case 'blank':
      return {}
    case 'text':
      return { value: cell.text, type: String }
    case 'date':
      // The library takes a Date and does its own serial arithmetic, so the serial the
      // domain worked out is turned back into a day here. Built in UTC, because a calendar
      // date is a day rather than a moment and a zone would name the day before it west of
      // Greenwich.
      return {
        value: new Date(Date.UTC(1899, 11, 30) + cell.serial * 86400000),
        type: Date,
        format: 'yyyy-mm-dd',
      }
    case 'number':
      // A length goes out as a real duration rather than as the text the table shows.
      //
      // The screen says "3h 45m", and writing that string into the file would be the one
      // place this whole function exists to avoid: a column a teacher has to retype before
      // it will add up. A spreadsheet's own duration is a fraction of a day under an
      // elapsed-hours format, so the number is divided by the minutes in a day and given
      // that format. It then reads as hours and minutes and still sums, averages and
      // charts, which is what the column is for.
      //
      // [h] rather than h: square brackets are what stop the hours wrapping at twenty-four,
      // and a term of Math is comfortably more than a day.
      if (cell.format === 'minutes')
        return { value: cell.value / 1440, type: Number, align: 'right', format: '[h]:mm' }
      return {
        value: cell.value,
        type: Number,
        align: 'right',
        ...(cell.format === 'percent' ? { format: '0%' } : {}),
      }
  }
}

export async function sheetBlob(sheet: Sheet): Promise<Blob> {
  const writeXlsxFile = (await import('write-excel-file/browser')).default
  const head: Written[] = sheet.head.map((heading) => ({
    value: heading,
    type: String,
    fontWeight: 'bold',
  }))
  const rows: Written[][] = [head, ...sheet.rows.map((row) => row.map(written))]
  return writeXlsxFile(rows, {
    sheet: sheet.name,
    columns: sheetWidths(sheet).map((width) => ({ width })),
    // The headings stay in view while a teacher scrolls a term of scores, which is the
    // one thing a spreadsheet can do for a long table that a file of text cannot.
    stickyRowsCount: 1,
  }).toBlob()
}
