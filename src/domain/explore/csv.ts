import type { Table } from './table'
import { textOf } from './field'

// A table as comma-separated values.
//
// Not src/ui/grid/clipboard.ts's toTsv, and that is worth saying plainly. That function
// has no quoting on purpose, and its comment is right about why: a score is a number, a
// percent, a fraction or one of a few letter codes, so no cell it can produce holds a tab
// or a newline. None of that is true here. These rows carry assignment titles, student
// names, behavior names and teacher notes -- free text somebody typed -- and a behavior
// called "Calling out, then leaving" written without quoting becomes two columns.

// Fields that would be read as something other than text.
//
// A leading =, + or @ is how a spreadsheet is told a cell is a formula, so a title
// beginning with one is prefixed with an apostrophe, which every spreadsheet reads as
// "this is text".
//
// A leading - is deliberately left alone when what follows is a number. The schedule
// produces genuine negative differences -- a child twenty minutes short of what they are
// owed -- and prefixing those would turn a figure a teacher wants to add up into text.
// The guard catches "-- see note" and leaves "-20" exactly as it is.
function neutralize(text: string): string {
  if (text === '') return text
  const first = text[0] ?? ''
  if (first === '=' || first === '+' || first === '@') return `'${text}`
  if (first === '-' && !/^-\d/.test(text)) return `'${text}`
  return text
}

// One field, quoted only where it has to be.
//
// Quoted when it holds a comma, a quote, a carriage return or a newline, and also when it
// begins or ends with a space: Excel eats leading and trailing spaces otherwise, and a
// name pasted out of a roster often has one. An embedded quote is doubled, which is how
// the format escapes it.
//
// Nothing else is quoted. Quoting every field doubles the size of the file and makes a
// diff of it unreadable.
function field(text: string): string {
  const safe = neutralize(text)
  const mustQuote =
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\n') ||
    safe.includes('\r') ||
    safe !== safe.trim()
  return mustQuote ? `"${safe.replace(/"/g, '""')}"` : safe
}

// Rows terminated by a carriage return and a newline, with nothing after the last one.
//
// CRLF because that is what the format says and what Excel writes. A bare newline survives
// Excel but trips some of the district systems a teacher has to hand a file to, which is
// the actual reason this matters.
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(field).join(',')).join('\r\n')
}

// A table's headings and cells as text, which is what the writer above takes.
//
// A blank cell is an empty field and a zero is "0", the distinction the pivot works to
// keep -- writing a blank as 0 in the file would undo it at the last step.
export function tableToRows(table: Table): readonly (readonly string[])[] {
  return [table.head, ...table.body.map((row) => row.map(textOf))]
}
