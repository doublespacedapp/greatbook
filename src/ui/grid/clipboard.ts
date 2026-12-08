import { type ScoreInput, parseScoreInput } from '@/domain/compute'
import { type AssignmentId, type StudentId, scoreKey } from '@/domain/ids'
import type { Scale, Score } from '@/domain/schema'
import type { GridModel } from '@/store'

import { editableScoreText } from '../lib/score-format'
import { type Selection, bounds } from './selection'

// Copying scores out of the grid and pasting them back in.
//
// The exchange format is tab-separated rows, one line per student, which is what Excel
// and Google Sheets put on the clipboard and read off it. The text of one cell is the
// same text the cell editor would open with, because editableScoreText and
// parseScoreInput are already exact inverses of each other: a cleared cell is the empty
// string, which parseScoreInput reads back as a clear, and m, x, 8/10 and 80% all survive
// the round trip. So there are no formatting rules here beyond the tabs and newlines --
// anything else would be a second spelling of a score to keep in step with the parser.

export type PasteWrite = {
  studentId: StudentId
  assignmentId: AssignmentId
  input: ScoreInput
}

export type PastePlan = {
  writes: PasteWrite[]
  // One message per cell that could not be read, in the parser's own words, so a bad
  // paste is explained the same way a bad typed entry is.
  skipped: string[]
}

export function toTsv(
  model: GridModel,
  selection: Selection,
  scores: Record<string, Score>,
): string {
  const b = bounds(selection)
  const lines: string[] = []
  for (let row = b.top; row <= b.bottom; row++) {
    const student = model.rows[row]?.student
    const cells: string[] = []
    for (let col = b.left; col <= b.right; col++) {
      const assignment = model.columns[col]
      if (student === undefined || assignment === undefined) {
        cells.push('')
        continue
      }
      cells.push(editableScoreText(scores[scoreKey(student.id, assignment.id)], assignment))
    }
    lines.push(cells.join('\t'))
  }
  return lines.join('\n')
}

// No quote handling on purpose. A score is a number, a percent, a fraction, or one of a
// handful of letter codes, so no cell this grid can produce contains a tab, a newline or
// a quote, and treating a quote as a delimiter would only turn a teacher's stray
// character into a silently different score.
export function fromTsv(text: string): string[][] {
  const body = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (body === '') return []
  return body.split('\n').map((line) => line.split('\t'))
}

// What a paste would write, and what it could not read.
//
// A single value pasted over a block fills the block, which is how a spreadsheet answers
// "give all of these the same score". Anything larger is laid down from the top-left of
// the selection and clipped at the last row and column of the grid, so a block copied
// from a longer roster does not run off the end.
export function planPaste(
  model: GridModel,
  selection: Selection,
  clipboard: string[][],
  scales: Record<string, Scale>,
): PastePlan {
  const b = bounds(selection)
  const filling = clipboard.length === 1 && clipboard[0]?.length === 1
  const rows = filling ? b.bottom - b.top + 1 : clipboard.length
  const writes: PasteWrite[] = []
  const skipped: string[] = []

  for (let dr = 0; dr < rows; dr++) {
    const line = filling ? clipboard[0] : clipboard[dr]
    if (line === undefined) continue
    const cols = filling ? b.right - b.left + 1 : line.length
    for (let dc = 0; dc < cols; dc++) {
      const text = filling ? line[0] : line[dc]
      if (text === undefined) continue
      const row = b.top + dr
      const col = b.left + dc
      const student = model.rows[row]?.student
      const assignment = model.columns[col]
      // Past the edge of the grid: there is no cell to write, and nothing was skipped
      // that a teacher could act on, so it is not reported either.
      if (student === undefined || assignment === undefined) continue
      const parsed = parseScoreInput(text, assignment, scales)
      if (parsed.isErr()) skipped.push(parsed.error.message)
      else writes.push({ studentId: student.id, assignmentId: assignment.id, input: parsed.value })
    }
  }
  return { writes, skipped }
}

// Clearing a block, as its own plan so cut and Delete take the same path a paste does and
// land as one undo step.
export function clearPlan(model: GridModel, selection: Selection): PasteWrite[] {
  const out: PasteWrite[] = []
  const b = bounds(selection)
  for (let row = b.top; row <= b.bottom; row++)
    for (let col = b.left; col <= b.right; col++) {
      const student = model.rows[row]?.student
      const assignment = model.columns[col]
      if (student === undefined || assignment === undefined) continue
      out.push({
        studentId: student.id,
        assignmentId: assignment.id,
        input: { kind: 'clear' },
      })
    }
  return out
}

// Marking a whole block, each cell parsed against its own column so a column that will
// not take the mark declines it rather than the whole block failing. A mastery-level
// assignment has no missing code, which is why the grid's own m key already checks the
// score type before it offers one.
export function markPlan(
  model: GridModel,
  selection: Selection,
  text: string,
  scales: Record<string, Scale>,
): PasteWrite[] {
  const out: PasteWrite[] = []
  const b = bounds(selection)
  for (let row = b.top; row <= b.bottom; row++)
    for (let col = b.left; col <= b.right; col++) {
      const student = model.rows[row]?.student
      const assignment = model.columns[col]
      if (student === undefined || assignment === undefined) continue
      const parsed = parseScoreInput(text, assignment, scales)
      if (parsed.isErr()) continue
      out.push({ studentId: student.id, assignmentId: assignment.id, input: parsed.value })
    }
  return out
}

// Whether a block should be marked late or have late taken off.
//
// Late is a toggle on one cell, and over a block the useful reading is the one a teacher
// means by pressing it once: if any cell is not yet late, this makes them all late;
// only when every cell is already late does it clear them.
export function nextLate(
  model: GridModel,
  selection: Selection,
  scores: Record<string, Score>,
): { cells: { studentId: StudentId; assignmentId: AssignmentId }[]; late: boolean } {
  const cells: { studentId: StudentId; assignmentId: AssignmentId }[] = []
  const b = bounds(selection)
  let allLate = true
  for (let row = b.top; row <= b.bottom; row++)
    for (let col = b.left; col <= b.right; col++) {
      const student = model.rows[row]?.student
      const assignment = model.columns[col]
      if (student === undefined || assignment === undefined) continue
      cells.push({ studentId: student.id, assignmentId: assignment.id })
      if (scores[scoreKey(student.id, assignment.id)]?.late !== true) allLate = false
    }
  return { cells, late: !allLate }
}
