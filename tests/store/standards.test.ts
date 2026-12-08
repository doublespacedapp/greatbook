import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions, selectAssignments, selectStandards } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

const gb0 = buildElementaryGradebook()
const byCode = (code: string) => {
  const s = Object.values(gb0.standards).find((x) => x.code === code)
  if (s === undefined) throw new Error(`fixture changed: ${code}`)
  return s
}
const section = Object.values(gb0.sections)[0]
if (section === undefined) throw new Error('fixture changed')

describe('standards that hold others', () => {
  // There used to be a second kind, a group, which this was refused for.
  it('can be tagged like any other standard', () => {
    const math = Object.values(gb0.assignments).find(
      (a) => a.subjectId === byCode('4.NBT').subjectId,
    )
    if (math === undefined) throw new Error('fixture changed')
    const tagged = produce(gb0, (d) => {
      const a = d.assignments[math.id]
      if (a !== undefined) a.standardIds = [byCode('4.NBT').id]
    })
    expect(parseGradebook(tagged).isOk()).toBe(true)
  })

  it('come back from the selector followed by what is under them', () => {
    const codes = selectStandards(gb0, section.id).map((s) => s.code)
    expect(codes.slice(0, 5)).toEqual(['4.NBT', '4.NBT.A.1', '4.NBT.B.5', '4.OA', '4.OA.A.3'])
  })

  it('filtering by one shows every assignment tagged under it', () => {
    const viaGroup = selectAssignments(gb0, section.id, { standardIds: [byCode('4.NBT').id] })
    const nbt1 = selectAssignments(gb0, section.id, { standardIds: [byCode('4.NBT.A.1').id] })
    const nbt5 = selectAssignments(gb0, section.id, { standardIds: [byCode('4.NBT.B.5').id] })
    expect(viaGroup.length).toBe(new Set([...nbt1, ...nbt5].map((a) => a.id)).size)
    expect(viaGroup.length).toBeGreaterThan(nbt5.length)
  })
})

describe('moving a standard to another subject', () => {
  it('moves the subtree, drops the old parent, and untags assignments in the old subject', () => {
    const reading = Object.values(gb0.subjects).find((s) => s.name === 'Reading')
    if (reading === undefined) throw new Error('fixture changed')
    const nbt = byCode('4.NBT')
    let untagged = 0
    const gb = apply(gb0, (d) => {
      untagged = actions.moveStandardToSubject(d, nbt.id, reading.id, at)
    })
    expect(gb.standards[nbt.id]?.subjectId).toBe(reading.id)
    expect(gb.standards[nbt.id]?.parentStandardId).toBeUndefined()
    expect(gb.standards[byCode('4.NBT.B.5').id]?.subjectId).toBe(reading.id)
    expect(gb.standards[byCode('4.NBT.B.5').id]?.parentStandardId).toBe(nbt.id)
    expect(untagged).toBeGreaterThan(0)
    expect(
      Object.values(gb.assignments).some(
        (a) => a.subjectId !== reading.id && a.standardIds.includes(byCode('4.NBT.B.5').id),
      ),
    ).toBe(false)
  })

  it('does nothing when the subject is unchanged', () => {
    const math = Object.values(gb0.subjects).find((s) => s.name === 'Math')
    if (math === undefined) throw new Error('fixture changed')
    const gb = apply(gb0, (d) => {
      actions.moveStandardToSubject(d, byCode('4.NBT').id, math.id, at)
    })
    expect(gb).toBe(gb0)
  })
})
