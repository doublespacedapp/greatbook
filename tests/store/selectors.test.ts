import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import {
  actions,
  selectAssignments,
  selectCourseGrade,
  selectCurrentTerm,
  selectRoster,
} from '@/store'

const gb = buildElementaryGradebook()
const section = Object.values(gb.sections)[0]
const student = Object.values(gb.students)[0]
if (section === undefined || student === undefined) throw new Error('fixture changed')

describe('selectors', () => {
  it('return the same object for the same gradebook and arguments', () => {
    const a = selectCourseGrade(gb, student.id, section.id, null, {})
    const b = selectCourseGrade(gb, student.id, section.id, null, {})
    expect(a).toBe(b)
    expect(selectRoster(gb, section.id)).toBe(selectRoster(gb, section.id))
  })

  it('recompute after a commit produces a new gradebook', () => {
    const before = selectRoster(gb, section.id)
    const next = produce(gb, (d) => {
      actions.addStudents(
        d,
        section.id,
        [{ firstName: 'New', lastName: 'Kid' }],
        instant('2026-10-20T09:00:00.000Z'),
      )
    })
    const after = selectRoster(next, section.id)
    expect(after).not.toBe(before)
    expect(after).toHaveLength(before.length + 1)
  })

  it('filters assignments by subject and standard', () => {
    const math = Object.values(gb.subjects).find((s) => s.name === 'Math')
    const nbt5 = Object.values(gb.standards).find((s) => s.code === '4.NBT.B.5')
    if (math === undefined || nbt5 === undefined) throw new Error('fixture changed')
    expect(selectAssignments(gb, section.id, { subjectIds: [math.id] })).toHaveLength(7)
    expect(selectAssignments(gb, section.id, { standardIds: [nbt5.id] })).toHaveLength(4)
    expect(selectAssignments(gb, section.id, {})).toHaveLength(14)
  })

  // Several chosen mean any of them, which is the one thing a filter that had quietly
  // stayed single-select would get wrong: taking the first would answer 7, and requiring
  // both would answer 0.
  it('shows the work of every subject chosen', () => {
    const math = Object.values(gb.subjects).find((s) => s.name === 'Math')
    const reading = Object.values(gb.subjects).find((s) => s.name === 'Reading')
    if (math === undefined || reading === undefined) throw new Error('fixture changed')
    const both = selectAssignments(gb, section.id, { subjectIds: [math.id, reading.id] })
    const justMath = selectAssignments(gb, section.id, { subjectIds: [math.id] })
    const justReading = selectAssignments(gb, section.id, { subjectIds: [reading.id] })
    expect(both).toHaveLength(justMath.length + justReading.length)
    expect(both.length).toBeGreaterThan(justMath.length)
  })

  // A standard filter reaches everything nested under the standard, so several chosen are
  // the union of their subtrees rather than a count of them added up twice.
  it('unions the subtrees of several chosen standards', () => {
    const nbt = Object.values(gb.standards).find((s) => s.code === '4.NBT')
    const nbt1 = Object.values(gb.standards).find((s) => s.code === '4.NBT.A.1')
    const nbt5 = Object.values(gb.standards).find((s) => s.code === '4.NBT.B.5')
    if (nbt === undefined || nbt1 === undefined || nbt5 === undefined)
      throw new Error('fixture changed')
    const idsOf = (list: { id: string }[]) => new Set(list.map((a) => a.id))

    const separately = new Set([
      ...idsOf(selectAssignments(gb, section.id, { standardIds: [nbt1.id] })),
      ...idsOf(selectAssignments(gb, section.id, { standardIds: [nbt5.id] })),
    ])
    const together = idsOf(selectAssignments(gb, section.id, { standardIds: [nbt1.id, nbt5.id] }))
    expect(together).toEqual(separately)

    // A standard and one of its own children is the standard: the overlap is counted once.
    const parent = idsOf(selectAssignments(gb, section.id, { standardIds: [nbt.id] }))
    const parentAndChild = idsOf(
      selectAssignments(gb, section.id, { standardIds: [nbt.id, nbt5.id] }),
    )
    expect(parentAndChild).toEqual(parent)
  })

  it('picks the current term by date', () => {
    expect(selectCurrentTerm(gb, section.id, '2026-10-16')?.name).toBe('Quarter 1')
    expect(selectCurrentTerm(gb, section.id, '2026-12-01')?.name).toBe('Quarter 2')
    expect(selectCurrentTerm(gb, section.id, '2026-08-01')?.name).toBe('Quarter 1')
    expect(selectCurrentTerm(gb, section.id, '2027-07-01')?.name).toBe('Quarter 4')
  })
})
