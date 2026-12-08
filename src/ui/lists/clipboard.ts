import { lists as words } from '@/copy'
import { TimeOfDay } from '@/domain/dates'
import type { ListId, ListOptionId, StudentId } from '@/domain/ids'
import { firstLast } from '@/domain/names'
import {
  type Gradebook,
  type List,
  type ListEntry,
  type ListValue,
  answerFits,
} from '@/domain/schema'
import { type ListsModel, listAnswer } from '@/store'

import { compose as composeDate, readWholeDate } from '../components/date-field'
import { compose as composeTime, readWholeTime } from '../components/time-field'
import { type Selection, bounds } from '../grid/selection'
import { listKindWord } from '../lib/list-format'

// The tab-separated reader is this grid's own rather than the marks grid's.
//
// The marks grid splits on newlines and tabs with no quote handling, and says why: a score
// is a number, a percent, a fraction or a letter code, so no cell it can produce holds a
// tab, a newline or a quote, and treating a quote as a delimiter would only turn a stray
// character into a different score. That reasoning is sound there and does not carry here.
// A text column can be multiline -- it is edited in a real textarea -- so an answer can
// hold a newline, and sharing the reader meant a two-line conference note was read back as
// two rows: every child below it took the answer above, and the last child took one that
// was never theirs.
//
// So a cell that holds a tab, a newline or a quote is quoted and its quotes doubled, and
// the reader below understands that. This is what Excel and Google Sheets already do in
// both directions, so it also fixes pasting a column of notes in from a spreadsheet, which
// arrives quoted and could not be read before.
const needsQuoting = /["\t\n\r]/

function quoteCell(text: string): string {
  return needsQuoting.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

// Rows of cells, honoring quoted cells that may themselves contain tabs and newlines.
//
// Walked one character at a time rather than split, because a split cannot know whether a
// tab or a newline is a delimiter or part of a quoted answer.
export function fromTsv(text: string): string[][] {
  const body = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (body === '') return []

  const rows: string[][] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < body.length; i++) {
    // charAt rather than an index, which is typed as possibly absent even inside the loop's
    // own bounds.
    const ch = body.charAt(i)
    if (quoted) {
      if (ch !== '"') {
        cell += ch
        continue
      }
      // A doubled quote inside a quoted cell is one literal quote.
      if (body.charAt(i + 1) === '"') {
        cell += '"'
        i++
      } else quoted = false
      continue
    }
    // Only opens a quoted cell at the very start of one, so a quote a teacher typed in the
    // middle of an answer stays the character they typed.
    if (ch === '"' && cell === '') {
      quoted = true
      continue
    }
    if (ch === '\t') {
      cells.push(cell)
      cell = ''
      continue
    }
    if (ch === '\n') {
      cells.push(cell)
      rows.push(cells)
      cells = []
      cell = ''
      continue
    }
    cell += ch
  }
  cells.push(cell)
  rows.push(cells)
  return rows
}

// Copying answers out of the Lists grid and pasting them back in.
//
// The exchange format is tab-separated rows, one line per student, which is what Excel and
// Google Sheets put on the clipboard and read off it. That much is the marks grid's
// clipboard exactly, except that a cell here can hold a tab or a newline and so is quoted
// -- see the reader above for why that grid's is not reused.
//
// What is different here is that one text form cannot be exact. The marks grid can promise
// that a cell's text is the text its editor opens with, because a score has one spelling
// and `parseScoreInput` inverts it. A column here holds one of seven kinds of answer, and
// two of them -- a choice and a student -- are stored as ids whose text is a label or a
// name that can be renamed, repeated, or written another way round. So the text form is a
// best effort for exchange, and the grid keeps the exact values of the last block it
// copied alongside it (see `blockValues`), which is what makes copying inside the grid
// lossless. The text is what crosses to a spreadsheet; the values are what come back when
// the paste is the app's own.
//
// listAnswerText is deliberately not reused for any of this. It writes answers for reading
// -- "a, b and c" through commaList, "Not set" for an empty one, dates and times in the
// teacher's format -- and none of those survive a round trip.

// One answer to write, or to take away. An absent value is a clear rather than an answer
// of nothing, which is the distinction the whole feature turns on: a column with no answer
// reads as never having been looked at.
export type ListWrite = {
  listId: ListId
  studentId: StudentId
  value: ListValue | undefined
}

export type ListPastePlan = {
  writes: ListWrite[]
  // One message per cell that could not be read, in the words the column would use, so a
  // bad paste is explained the same way a bad answer typed into a cell is.
  skipped: string[]
}

// Several answers in one cell, for a column that takes several.
//
// A semicolon rather than a comma, which is the one place this departs from what a
// spreadsheet would do. A choice may be called "Group 1, window side" and a student is
// written "Jo Adams" but a label is the teacher's to write, so a comma is a character that
// appears inside an answer -- and a comma separator would silently split one answer into
// two. A semicolon does not appear in the names this app makes.
const JOIN = '; '

function splitMany(text: string): string[] {
  return text
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

// The options a column offers, in the order it offers them.
function optionsOf(gb: Gradebook, listId: ListId) {
  return Object.values(gb.listOptions).filter((o) => o.listId === listId)
}

// What one cell puts on the clipboard.
//
// Empty for a cell with no answer, which is what `fromTsv` reads back as an empty string
// and what this module reads as a clear -- so a blank cell copied and pasted elsewhere
// empties what it lands on rather than being passed over.
// No column is needed: the unit a number column carries is the column's rather than the
// answer's, and writing it would make a cell that cannot be pasted back.
export function cellText(gb: Gradebook, entry: ListEntry | undefined): string {
  const value = entry?.value
  if (value === undefined) return ''
  switch (value.kind) {
    case 'check':
      return value.checked ? words.checked : words.unchecked
    case 'number':
      return String(value.amount)
    case 'text':
      return value.text
    // Both are stored in the form this writes, so these two are the one case that is
    // exactly invertible: readWholeDate tries ISO before anything else, and a stored time
    // is already the 24-hour clock.
    case 'date':
      return value.date
    case 'time':
      return value.time
    case 'choose': {
      const labels = value.optionIds
        .map((id) => gb.listOptions[id]?.label)
        .filter((label): label is string => label !== undefined)
      return labels.join(JOIN)
    }
    case 'student': {
      const names = value.studentIds
        .map((id) => {
          const student = gb.students[id]
          return student === undefined ? undefined : firstLast(student)
        })
        .filter((name): name is string => name !== undefined)
      return names.join(JOIN)
    }
    default: {
      const never: never = value
      throw new Error(`Unhandled answer ${String(never)}`)
    }
  }
}

export function toTsv(gb: Gradebook, model: ListsModel, selection: Selection): string {
  const b = bounds(selection)
  const lines: string[] = []
  for (let row = b.top; row <= b.bottom; row++) {
    const student = model.rows[row]?.student
    const cells: string[] = []
    for (let col = b.left; col <= b.right; col++) {
      const list = model.columns[col]
      if (student === undefined || list === undefined) {
        cells.push('')
        continue
      }
      cells.push(quoteCell(cellText(gb, listAnswer(gb, list.id, student.id))))
    }
    lines.push(cells.join('\t'))
  }
  return lines.join('\n')
}

// The block a copy is holding, as the answers themselves.
//
// Kept beside the text so that a paste back into this grid needs no matching at all: a
// seating group copied down a column arrives as the same option id it left as, and a
// renamed choice or two children with one name cannot come between the two.
export function blockValues(
  gb: Gradebook,
  model: ListsModel,
  selection: Selection,
): (ListValue | undefined)[][] {
  const b = bounds(selection)
  const block: (ListValue | undefined)[][] = []
  for (let row = b.top; row <= b.bottom; row++) {
    const student = model.rows[row]?.student
    const line: (ListValue | undefined)[] = []
    for (let col = b.left; col <= b.right; col++) {
      const list = model.columns[col]
      if (student === undefined || list === undefined) {
        line.push(undefined)
        continue
      }
      line.push(listAnswer(gb, list.id, student.id)?.value)
    }
    block.push(line)
  }
  return block
}

// Where a pasted block lands, and how far it reaches.
//
// A single cell fills the whole selection, which is the gesture this feature is for: copy
// one answer, select the column, paste. Anything larger keeps its own shape and is written
// from the top left of the selection, the way the marks grid does it -- a block that was
// copied as three rows means three rows wherever it lands.
function reach(selection: Selection, block: { length: number; width: number }) {
  const b = bounds(selection)
  const filling = block.length === 1 && block.width === 1
  return {
    filling,
    rows: filling ? b.bottom - b.top + 1 : block.length,
    cols: filling ? b.right - b.left + 1 : block.width,
    top: b.top,
    left: b.left,
  }
}

// Putting a block of answers back, with no text in between. See blockValues.
export function planFromValues(
  model: ListsModel,
  selection: Selection,
  block: (ListValue | undefined)[][],
): ListPastePlan {
  const first = block[0]
  if (first === undefined) return { writes: [], skipped: [] }
  const { filling, rows, cols, top, left } = reach(selection, {
    length: block.length,
    width: first.length,
  })
  const writes: ListWrite[] = []
  const skipped: string[] = []

  for (let dr = 0; dr < rows; dr++) {
    const line = filling ? first : block[dr]
    if (line === undefined) continue
    for (let dc = 0; dc < cols; dc++) {
      const value = filling ? line[0] : line[dc]
      const student = model.rows[top + dr]?.student
      const list = model.columns[left + dc]
      // Past the edge of the grid: there is no cell to write, and nothing was skipped that
      // a teacher could act on, so it is not reported either.
      if (student === undefined || list === undefined) continue
      // A column holds only what fits it, so the same block pasted one column across may
      // not be writable there. Reported rather than dropped, because setListAnswer refuses
      // it silently and the count would otherwise claim cells it never wrote.
      if (value !== undefined && !answerFits(list.input, value)) {
        skipped.push(mismatch(list, value))
        continue
      }
      writes.push({ listId: list.id, studentId: student.id, value })
    }
  }
  return { writes, skipped }
}

// Why an answer cannot go in this column. Only ever reached for a block moved between
// columns, so the two cases that can arise are a kind that does not match and a column
// that takes one answer where the block holds several.
function mismatch(list: List, value: ListValue): string {
  if (list.input.kind === value.kind) return words.clipboard.onlyOneAnswer(list.name)
  return words.clipboard.wrongKind(list.name, words.kind[listKindWord(list)])
}

// One cell of pasted text as an answer to one column, or the reason it cannot be.
//
// Total in both directions: an empty cell is a clear rather than a refusal, and everything
// it cannot read comes back as a sentence rather than as a thrown error, because a paste
// covers cells a teacher is not looking at and one unreadable one must not lose the rest.
export function readCell(
  gb: Gradebook,
  list: List,
  text: string,
): { value: ListValue | undefined } | { reason: string } {
  const trimmed = text.trim()
  if (trimmed === '') return { value: undefined }

  switch (list.input.kind) {
    case 'check': {
      const said = trimmed.toLowerCase()
      if (said === words.checked.toLowerCase()) return { value: { kind: 'check', checked: true } }
      if (said === words.unchecked.toLowerCase())
        return { value: { kind: 'check', checked: false } }
      return { reason: words.clipboard.notYesOrNo(list.name, trimmed) }
    }

    case 'number': {
      const amount = Number(trimmed)
      // Number('') is 0 and Number(' ') is 0, but both were caught above; what is left to
      // refuse is a word, which would otherwise be written as a silent zero.
      if (!Number.isFinite(amount))
        return { reason: words.clipboard.notANumber(list.name, trimmed) }
      return { value: { kind: 'number', amount } }
    }

    case 'text':
      // The one kind that takes whatever arrived. Not trimmed to the inner text, because a
      // long answer's own line breaks are its own -- but a cell cannot carry a newline
      // through the tab-separated form anyway, so this is the trimmed line.
      return { value: { kind: 'text', text: trimmed } }

    case 'date': {
      const parts = readWholeDate(trimmed, String(new Date().getFullYear()))
      const date = parts === undefined ? undefined : composeDate(parts)
      if (date === undefined) return { reason: words.clipboard.notADate(list.name, trimmed) }
      return { value: { kind: 'date', date } }
    }

    case 'time': {
      const time = readTime(trimmed)
      if (time === undefined) return { reason: words.clipboard.notATime(list.name, trimmed) }
      return { value: { kind: 'time', time } }
    }

    case 'choose': {
      const offered = optionsOf(gb, list.id)
      const optionIds: ListOptionId[] = []
      for (const label of splitMany(trimmed)) {
        // Matched on the label as the teacher wrote it, ignoring case, since a column's own
        // choices are few and a paste from a spreadsheet is unlikely to agree on capitals.
        const found = offered.find((o) => o.label.toLowerCase() === label.toLowerCase())
        if (found === undefined) return { reason: words.clipboard.noSuchChoice(list.name, label) }
        optionIds.push(found.id)
      }
      if (optionIds.length === 0) return { value: undefined }
      if (!list.input.pickMany && optionIds.length > 1)
        return { reason: words.clipboard.onlyOneAnswer(list.name) }
      return { value: { kind: 'choose', optionIds } }
    }

    case 'student': {
      const studentIds: StudentId[] = []
      for (const name of splitMany(trimmed)) {
        // Exactly as the app writes a name, which is the decision taken for this: a name is
        // easy to get slightly wrong and two children can share one, so a near miss is
        // reported rather than guessed at.
        const found = Object.values(gb.students).filter((s) => firstLast(s) === name)
        const only = found.length === 1 ? found[0] : undefined
        if (only === undefined) return { reason: words.clipboard.noSuchStudent(name) }
        studentIds.push(only.id)
      }
      if (studentIds.length === 0) return { value: undefined }
      if (!list.input.pickMany && studentIds.length > 1)
        return { reason: words.clipboard.onlyOneAnswer(list.name) }
      return { value: { kind: 'student', studentIds } }
    }

    default: {
      const never: never = list.input
      throw new Error(`Unhandled column ${String(never)}`)
    }
  }
}

// A time from text, preferring the 24-hour clock the app stores.
//
// The strict form first for the same reason readWholeDate tries ISO first: it is what this
// module writes, so the app's own copy round trips exactly. readWholeTime is the forgiving
// half, for "9:15pm" and "915" -- but it reports no half of the day for a bare "12:30",
// and composing that as morning would quietly move half past noon to half past midnight.
function readTime(text: string): TimeOfDay | undefined {
  const strict = TimeOfDay.safeParse(text)
  if (strict.success) return strict.data
  const parts = readWholeTime(text)
  if (parts === undefined) return undefined
  const half = parts.meridiem ?? (parts.hour === '12' ? 'pm' : 'am')
  return composeTime(parts.hour, parts.minute, half)
}

export function planPaste(
  gb: Gradebook,
  model: ListsModel,
  selection: Selection,
  cells: string[][],
): ListPastePlan {
  const first = cells[0]
  if (first === undefined) return { writes: [], skipped: [] }
  const { filling, rows, cols, top, left } = reach(selection, {
    length: cells.length,
    width: first.length,
  })
  const writes: ListWrite[] = []
  const skipped: string[] = []

  for (let dr = 0; dr < rows; dr++) {
    const line = filling ? first : cells[dr]
    if (line === undefined) continue
    for (let dc = 0; dc < cols; dc++) {
      const text = filling ? line[0] : line[dc]
      if (text === undefined) continue
      const student = model.rows[top + dr]?.student
      const list = model.columns[left + dc]
      if (student === undefined || list === undefined) continue
      const read = readCell(gb, list, text)
      if ('reason' in read) {
        skipped.push(read.reason)
        continue
      }
      writes.push({ listId: list.id, studentId: student.id, value: read.value })
    }
  }
  return { writes, skipped }
}

// Emptying every cell in a block. Only the cells that hold something, so a Delete over a
// column that was already blank has nothing to write and puts no step on the history.
export function clearPlan(gb: Gradebook, model: ListsModel, selection: Selection): ListWrite[] {
  const b = bounds(selection)
  const writes: ListWrite[] = []
  for (let row = b.top; row <= b.bottom; row++) {
    const student = model.rows[row]?.student
    if (student === undefined) continue
    for (let col = b.left; col <= b.right; col++) {
      const list = model.columns[col]
      if (list === undefined) continue
      if (listAnswer(gb, list.id, student.id) === undefined) continue
      writes.push({ listId: list.id, studentId: student.id, value: undefined })
    }
  }
  return writes
}
