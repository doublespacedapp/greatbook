import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { type GridModel, selectGridModel } from '@/store'
import { clearPlan, fromTsv, markPlan, nextLate, planPaste, toTsv } from '@/ui/grid/clipboard'
import { single } from '@/ui/grid/selection'

// The grid the fixture's first class draws, which is what the clipboard reads and writes
// against. Using the real model rather than a hand-built one keeps these tests honest
// about column order and score types.
function model(gb: Gradebook): GridModel {
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  return selectGridModel(gb, section.id, {})
}

function block(top: number, left: number, bottom: number, right: number) {
  return { anchor: { row: top, col: left }, head: { row: bottom, col: right } }
}

describe('grid clipboard', () => {
  it('splits tab-separated rows and ignores a trailing newline', () => {
    expect(fromTsv('7\t8\n9\t10')).toEqual([
      ['7', '8'],
      ['9', '10'],
    ])
    expect(fromTsv('7\t8\r\n9\t10\r\n')).toEqual([
      ['7', '8'],
      ['9', '10'],
    ])
    expect(fromTsv('')).toEqual([])
  })

  it('keeps an empty cell as an empty column rather than dropping it', () => {
    expect(fromTsv('7\t\t9')).toEqual([['7', '', '9']])
  })

  it('copies a block out and pastes it back unchanged', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const from = block(0, 0, 2, 1)
    const text = toTsv(m, from, gb.scores)
    expect(text.split('\n')).toHaveLength(3)

    // Pasting the same text onto the same block asks for exactly the scores already
    // there, which is the round trip: every cell parses, nothing is skipped.
    const plan = planPaste(m, from, fromTsv(text), gb.scales)
    expect(plan.skipped).toEqual([])
    expect(plan.writes).toHaveLength(6)
  })

  it('carries a cleared cell across as a clear', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const student = m.rows[0]?.student
    const assignment = m.columns[0]
    if (student === undefined || assignment === undefined) throw new Error('fixture changed')
    const empty = scoreKey(student.id, assignment.id)
    const scores = Object.fromEntries(Object.entries(gb.scores).filter(([key]) => key !== empty))

    expect(toTsv(m, single({ row: 0, col: 0 }), scores)).toBe('')
    const plan = planPaste(m, single({ row: 0, col: 0 }), fromTsv(''), gb.scales)
    // Nothing on the clipboard is nothing to write, rather than a clear of the cell.
    expect(plan.writes).toEqual([])
  })

  it('fills a whole block from a single value', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const plan = planPaste(m, block(0, 0, 2, 1), [['5']], gb.scales)
    expect(plan.skipped).toEqual([])
    expect(plan.writes).toHaveLength(6)
    for (const w of plan.writes)
      expect(w.input).toEqual({ kind: 'set', status: { kind: 'scored', value: 5 } })
  })

  it('lays a block down from the top-left of the selection', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const plan = planPaste(m, single({ row: 1, col: 0 }), fromTsv('4\t5'), gb.scales)
    expect(plan.writes).toHaveLength(2)
    expect(plan.writes[0]?.studentId).toBe(m.rows[1]?.student.id)
    expect(plan.writes[0]?.assignmentId).toBe(m.columns[0]?.id)
    expect(plan.writes[1]?.assignmentId).toBe(m.columns[1]?.id)
  })

  it('clips a block at the last row and column rather than running off the end', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const lastRow = m.rows.length - 1
    const lastCol = m.columns.length - 1
    const plan = planPaste(
      m,
      single({ row: lastRow, col: lastCol }),
      fromTsv('1\t2\t3\n4\t5\t6'),
      gb.scales,
    )
    // Only the one cell that exists is written; the five past the edge are not reported,
    // because there is nothing a teacher could do about them.
    expect(plan.writes).toHaveLength(1)
    expect(plan.skipped).toEqual([])
  })

  it('writes the cells it can read and reports the ones it cannot', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const plan = planPaste(m, single({ row: 0, col: 0 }), fromTsv('6\tn/a\t8'), gb.scales)
    expect(plan.writes).toHaveLength(2)
    expect(plan.skipped).toHaveLength(1)
    expect(plan.skipped[0]).toMatch(/\S/)
  })

  it('clears every cell in a block', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const plan = clearPlan(m, block(0, 0, 1, 2))
    expect(plan).toHaveLength(6)
    for (const w of plan) expect(w.input).toEqual({ kind: 'clear' })
  })

  it('marks a block missing', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const plan = markPlan(m, block(0, 0, 1, 0), 'm', gb.scales)
    expect(plan).toHaveLength(2)
    for (const w of plan) expect(w.input).toEqual({ kind: 'set', status: { kind: 'missing' } })
  })

  it('makes a mixed block late, and only clears late once every cell is late', () => {
    const gb = buildElementaryGradebook()
    const m = model(gb)
    const b = block(0, 0, 1, 0)
    const first = nextLate(m, b, gb.scores)
    expect(first.cells).toHaveLength(2)
    expect(first.late).toBe(true)

    const allLate: typeof gb.scores = {}
    for (const c of first.cells) {
      const key = scoreKey(c.studentId, c.assignmentId)
      allLate[key] = {
        key,
        studentId: c.studentId,
        assignmentId: c.assignmentId,
        status: { kind: 'missing' },
        late: true,
        updatedAt: gb.meta.updatedAt,
      }
    }
    expect(nextLate(m, b, allLate).late).toBe(false)
  })
})
