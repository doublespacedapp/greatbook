import { describe, expect, it } from 'vitest'

import { parseScoreInput } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import { defaultMasteryScale } from '@/domain/defaults'
import { newId } from '@/domain/ids'
import type { Assignment, ScoreType } from '@/domain/schema'
import { grid } from '@/copy'
import { keyRows, typedRows } from '@/ui/grid/cell-hint-rows'

const mastery = defaultMasteryScale(newId.section('sec'), newId.scale('m'))
const scales = { [mastery.id]: mastery }

function assignment(scoreType: ScoreType): Assignment {
  return {
    id: newId.assignment('a'),
    sectionId: newId.section('s'),
    subjectId: newId.subject('math'),
    title: 'Quiz',
    dueDate: calendarDate('2026-09-15'),
    scoreType,
    categoryId: newId.category('quiz'),
    standardIds: [],
    countsTowardGrade: true,
    extraCredit: false,
    sortOrder: 0,
    createdAt: instant('2026-09-01T00:00:00.000Z'),
  }
}

const everyScoreType: ScoreType[] = [
  { kind: 'points', total: 10 },
  // A total the four-fifths example does not divide evenly, so a rounded example still
  // has to be one the parser takes.
  { kind: 'points', total: 3 },
  { kind: 'percent' },
  { kind: 'masteryLevel', scaleId: mastery.id },
  { kind: 'completeIncomplete' },
]

// The panel is a promise about what the cell will take, and parseScoreInput is what
// actually decides. This is the test that keeps the two from drifting: every example the
// panel prints goes back through the parser, and none of them may be refused.
describe('what the hint panel says a cell will take', () => {
  for (const scoreType of everyScoreType) {
    it(`only offers ${scoreType.kind} forms the parser accepts`, () => {
      const a = assignment(scoreType)
      const rows = typedRows(a, scales).flat()
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) {
        // The one row that is not something to type: it stands for leaving the box empty,
        // which the parser reads from the empty string.
        const typed = row.cap === grid.cellHints.nothing ? '' : row.cap
        const parsed = parseScoreInput(typed, a, scales)
        expect(parsed.isOk(), `${scoreType.kind} refused ${JSON.stringify(row.cap)}`).toBe(true)
      }
    })
  }

  it('marks the late example late rather than just scoring it', () => {
    const a = assignment({ kind: 'points', total: 10 })
    const row = typedRows(a, scales)
      .flat()
      .find((r) => r.means === grid.cellHints.typed.late)
    if (row === undefined) throw new Error('no late row')
    const parsed = parseScoreInput(row.cap, a, scales)._unsafeUnwrap()
    expect(parsed).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
      late: true,
    })
  })

  it('puts a level range in the words and keeps the example typeable', () => {
    const a = assignment({ kind: 'masteryLevel', scaleId: mastery.id })
    const highest = mastery.levels.length
    const row = typedRows(a, scales)
      .flat()
      .find((r) => r.means === grid.cellHints.typed.level(highest))
    if (row === undefined) throw new Error('no level row')
    expect(row.cap).toBe(String(highest))
    expect(parseScoreInput(row.cap, a, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: highest - 1 },
    })
  })

  it('splits every score type into two lines, the score then the codes', () => {
    for (const scoreType of everyScoreType) {
      const [score, codes] = typedRows(assignment(scoreType), scales)
      // The codes line is always there; the score line can be empty, which is a level
      // scale with no labels to type.
      expect(codes.length, scoreType.kind).toBeGreaterThan(0)
      // The late example belongs with the codes, not with the plain score forms.
      expect(
        codes.some((r) => r.means === grid.cellHints.typed.late),
        scoreType.kind,
      ).toBe(true)
      expect(
        score.some((r) => r.means === grid.cellHints.typed.late),
        scoreType.kind,
      ).toBe(false)
      expect(
        score.some((r) => r.cap === grid.cellHints.nothing),
        scoreType.kind,
      ).toBe(false)
    }
  })

  it('leaves missing off a level scale, which is the one place it is not offered', () => {
    const levels = typedRows(
      assignment({ kind: 'masteryLevel', scaleId: mastery.id }),
      scales,
    ).flat()
    expect(levels.some((r) => r.means === grid.cellHints.typed.missing)).toBe(false)
    const points = typedRows(assignment({ kind: 'points', total: 10 }), scales).flat()
    expect(points.some((r) => r.means === grid.cellHints.typed.missing)).toBe(true)
  })
})

// What the hint panel calls the keys, which is not the same on both platforms.
//
// The handlers were never the problem: every key check in the app takes Ctrl and Command
// alike, and copy, cut and paste arrive as clipboard events rather than as chords. What was
// wrong is that the panel printed the Windows caps on a Mac -- "Ctrl+C" for a chord a
// teacher presses with Command, and a Del key their keyboard does not have.
describe('the key caps the hint panel prints', () => {
  const capsOn = (mac: boolean) =>
    keyRows(true, mac)
      .flat()
      .map((row) => row.cap)

  it('names the Windows keys off a Mac', () => {
    expect(capsOn(false)).toContain('Ctrl+C')
    expect(capsOn(false)).toContain('Del')
    expect(capsOn(false)).not.toContain('⌘C')
  })

  it('names the keys a Mac actually has', () => {
    expect(capsOn(true)).toContain('⌘C')
    expect(capsOn(true)).toContain('⌘X')
    expect(capsOn(true)).toContain('⌘V')
    // Backspace is what a Mac calls its delete key, and the grid already answers to it.
    expect(capsOn(true)).toContain('⌫')
    expect(capsOn(true)).not.toContain('Ctrl+C')
  })

  it('leaves the single-letter keys alone, which are the same on both', () => {
    // L for late is a letter a teacher types, not a chord, so it does not change platform.
    expect(capsOn(true)).toContain('L')
    expect(capsOn(false)).toContain('L')
  })
})
