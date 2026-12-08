import { grid, scores } from '@/copy'
import type { Assignment, Scale } from '@/domain/schema'

// What the hint panel says a cell will take, as plain data. Kept out of the component for
// the same reason clipboard.ts is: this is the half that has to agree with the parser and
// the key handler, and a test can hold it to that without rendering anything.

// The key that marks a score late, which the parser takes as a suffix as well. It is a
// binding rather than a word, so it is written here beside the handler and the parser it
// has to agree with rather than in the copy table.
//
// Upper case, and the examples use it rather than the "8l" the parser also reads: a
// lower-case l beside a digit is the same shape as a 1 and an I in this font, so the short
// form printed as "4I" and taught a score nobody could type back.
const LATE_KEY = 'L'
// The clipboard chords, which arrive as real clipboard events rather than through the
// keydown handler. See the comment above onCopy in score-grid.tsx.
const CLIPBOARD = ['C', 'X', 'V'] as const
// The example every hint for a points or percent assignment is written around: four
// fifths, which is a plausible score against any total and never the total itself.
const EXAMPLE = 0.8

// The same four fifths written as marks, for the row about a paper marked out of its own
// total. Literal rather than built from the assignment: the whole point of the row is a
// total that is not the column's, so deriving it from the column would be the one thing it
// must not say.
const EXAMPLE_MARKS = '4/5'

// One entry in the panel: the key to press, or the shape to type, and what it does.
export type Row = { cap: string; means: string }

// The panel is two lines rather than one long one. The split is not just to keep it
// narrow: each line is one kind of thing, so a teacher scanning for what they want reads
// half the entries rather than all of them.
export type RowGroups = readonly [Row[], Row[]]

// The single keys and the clipboard, which are what a cell with the ring on it answers to.
// The marks it can put on a score go on the first line and the clipboard on the second,
// which is also the order a teacher needs them in.
//
// M is left out where it would do nothing. A block spanning a level-scored column marks
// the columns that have a missing code and leaves that one alone, so the key is still
// worth naming there; one level-scored cell on its own is the case the key declines
// outright.
// `mac` is passed in rather than sniffed here, so this file stays plain data a test can
// hold to without a browser -- which is the whole reason it is not in the component. See
// onAMac, which is where its one caller gets the answer.
export function keyRows(allowMissing: boolean, mac: boolean): RowGroups {
  const k = grid.cellHints.keys
  const [copy, cut, paste] = CLIPBOARD
  return [
    [
      ...(allowMissing ? [{ cap: scores.entered.missing, means: k.missing }] : []),
      { cap: LATE_KEY, means: k.late },
      { cap: scores.entered.excused, means: k.excused },
      { cap: grid.cellHints.del(mac), means: k.clear },
    ],
    [
      { cap: grid.cellHints.chord(mac, copy), means: k.copy },
      { cap: grid.cellHints.chord(mac, cut), means: k.cut },
      { cap: grid.cellHints.chord(mac, paste), means: k.paste },
    ],
  ]
}

// What the box accepts, which is wider than the keys and different for each way of
// scoring. The score itself goes on the first line and the codes that stand in for one on
// the second.
//
// Kept in step with parseScoreInput: every example here is something that parser takes,
// and they are built from the assignment, so they are never a format the cell in front of
// the teacher would refuse. A panel that teaches a score the cell then refuses is worse
// than no panel, and the two are far enough apart in the codebase that only a test keeps
// them honest.
export function typedRows(assignment: Assignment, scales: Record<string, Scale>): RowGroups {
  const t = grid.cellHints.typed
  const percent = Math.round(EXAMPLE * 100)
  // The second line: the same score handed in late, then the codes that replace a score
  // altogether. Missing is passed in rather than added here because a level scale is the
  // one place it is not offered.
  const codes = (example: string, missing: boolean): Row[] => [
    { cap: `${example} ${LATE_KEY}`, means: t.late },
    ...(missing ? [{ cap: scores.entered.missing, means: t.missing }] : []),
    { cap: scores.entered.excused, means: t.excused },
    { cap: grid.cellHints.nothing, means: t.clear },
  ]
  const scoreType = assignment.scoreType
  switch (scoreType.kind) {
    case 'points': {
      const earned = round2(scoreType.total * EXAMPLE)
      return [
        [
          { cap: String(earned), means: t.points },
          { cap: `${String(earned)}/${String(scoreType.total)}`, means: t.outOf },
          // The same form against another total, which the cell now takes and keeps. Two
          // rows rather than one because they are two different things to a teacher: the
          // first is copying the paper, the second is saying this paper was different.
          { cap: EXAMPLE_MARKS, means: t.outOfOwn },
          { cap: `${String(percent)}%`, means: t.percent },
        ],
        codes(String(earned), true),
      ]
    }
    case 'percent':
      return [
        [
          { cap: `${String(percent)}%`, means: t.percent },
          { cap: EXAMPLE_MARKS, means: t.outOfOwn },
        ],
        codes(`${String(percent)}%`, true),
      ]
    case 'masteryLevel': {
      const scale = scales[scoreType.scaleId]
      const levels = scale?.levels ?? []
      // A label is offered only when the scale has one to type, so a scale of bare
      // numbers does not advertise a form it cannot match.
      const label = levels.find((l) => l.label !== undefined)?.label
      return [
        [
          ...(levels.length === 0
            ? []
            : [{ cap: String(levels.length), means: t.level(levels.length) }]),
          ...(label === undefined ? [] : [{ cap: label, means: t.levelName }]),
        ],
        codes('1', false),
      ]
    }
    case 'completeIncomplete':
      return [
        [
          { cap: scores.entered.complete, means: t.complete },
          { cap: scores.entered.incomplete, means: t.incomplete },
        ],
        codes(scores.entered.complete, true),
      ]
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
