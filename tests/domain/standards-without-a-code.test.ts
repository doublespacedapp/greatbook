import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { curriculum } from '@/copy'
import { type BroughtTogether, bringTogether } from '@/domain/bring-together'
import { assignmentPartsFor } from '@/domain/copies'
import { type Instant, instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { applyImport, fromCsv, planImport } from '@/domain/frameworks'
import { type SectionId, type StandardId, newId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { standardName, standardShort } from '@/domain/standard-text'
import { actions } from '@/store'

// A standard needs only a name. Everything that used to lean on its code -- how it is
// written out, what a copy of some work is matched against in another class, what makes
// two standards added on two computers the same one, what a file of them is read by --
// has to work from the name when the code is not there.

const at = instant('2026-10-20T09:00:00.000Z')
const later = instant('2026-10-20T15:00:00.000Z')

const fixture = buildElementaryGradebook()

// The two classes that both hold 4.NBT, and the subject it is filed under in each.
const coded = Object.values(fixture.standards).filter((s) => s.code === '4.NBT')
const [here, there] = coded
if (here === undefined || there === undefined || coded.length !== 2)
  throw new Error('the fixture has 4.NBT in two classes')
const subjectOf = (sectionId: SectionId) => {
  const standard = coded.find((s) => s.sectionId === sectionId)
  const subject = standard === undefined ? undefined : fixture.subjects[standard.subjectId]
  if (subject === undefined) throw new Error('the fixture files 4.NBT under a subject')
  return subject
}

// Written in as the editor writes one: through the action, with no code at all.
const added = (gb: Gradebook, sectionId: SectionId, label: string, when: Instant = at) => {
  let id: StandardId | undefined
  const next = produce(gb, (d) => {
    id = actions.upsertStandard(d, { sectionId, subjectId: subjectOf(sectionId).id, label }, when)
  })
  if (id === undefined) throw new Error('nothing was added')
  return { gb: next, id }
}

const orThrow = (result: BroughtTogether): Gradebook => {
  if (result.kind !== 'together') throw new Error(`not brought together: ${result.kind}`)
  return result.gradebook
}

describe('a standard with no code', () => {
  it('is a valid standard', () => {
    const { gb, id } = added(fixture, here.sectionId, 'Explains their thinking')
    expect(parseGradebook(gb).isOk()).toBe(true)
    expect(gb.standards[id]).not.toHaveProperty('code')
  })

  it('is written by its name, long and short', () => {
    expect(curriculum.standardName(undefined, 'Explains their thinking')).toBe(
      'Explains their thinking',
    )
    expect(curriculum.standardShort(undefined, 'Explains their thinking')).toBe(
      'Explains their thinking',
    )
    const { gb, id } = added(fixture, here.sectionId, 'Explains their thinking')
    const standard = gb.standards[id]
    if (standard === undefined) throw new Error('it was added')
    expect(standardName(standard)).toBe('Explains their thinking')
    expect(standardShort(standard)).toBe('Explains their thinking')
  })

  it('leaves a standard that has a code written as it was', () => {
    expect(curriculum.standardName('4.NBT.B.5', 'Multiply')).toBe('4.NBT.B.5 Multiply')
    expect(curriculum.standardShort('4.NBT.B.5', 'Multiply')).toBe('4.NBT.B.5')
  })

  it('is named in a message about a damaged gradebook', () => {
    const { gb, id } = added(fixture, here.sectionId, 'Explains their thinking')
    const broken = produce(gb, (d) => {
      const standard = d.standards[id]
      if (standard !== undefined) standard.parentStandardId = newId.standard()
    })
    expect(parseGradebook(broken)._unsafeUnwrapErr().summary()).toContain('Explains their thinking')
  })
})

describe('copying work to another class', () => {
  const category = Object.values(fixture.categories).find((c) => c.sectionId === there.sectionId)
  if (category === undefined) throw new Error('the other class has a category')
  const tagsIn = (gb: Gradebook, standardIds: StandardId[]) => {
    const parts = assignmentPartsFor(gb, there.sectionId, {
      subject: subjectOf(here.sectionId).name,
      category: category.name,
      scale: undefined,
      standardIds,
    })
    if (!parts.ok) throw new Error(`the other class cannot keep it: ${parts.because.kind}`)
    return parts.value.standardIds
  }

  it('carries a tag by name when the standard has no code', () => {
    const mine = added(fixture, here.sectionId, 'Explains their thinking')
    const theirs = added(mine.gb, there.sectionId, 'explains their thinking')
    expect(tagsIn(theirs.gb, [mine.id])).toEqual([theirs.id])
  })

  it('does not match a name against a code', () => {
    // The other class has a standard whose code is 4.NBT. A standard here that is merely
    // called that is a different thing.
    const mine = added(fixture, here.sectionId, '4.NBT')
    expect(tagsIn(mine.gb, [mine.id])).toEqual([])
  })

  it('still carries a tag by code', () => {
    expect(tagsIn(fixture, [here.id])).toEqual([there.id])
  })
})

describe('the same standard written in on two computers', () => {
  const named = (gb: Gradebook, label: string) =>
    Object.values(gb.standards).filter((s) => s.sectionId === here.sectionId && s.label === label)

  it('is one standard once the two are brought together', () => {
    const ours = added(fixture, here.sectionId, 'Explains their thinking', at)
    const theirs = added(fixture, here.sectionId, 'Explains their thinking', later)
    expect(ours.id).not.toBe(theirs.id)

    const merged = orThrow(bringTogether(fixture, ours.gb, theirs.gb))

    expect(named(merged, 'Explains their thinking')).toHaveLength(1)
    expect(parseGradebook(merged).isOk()).toBe(true)
  })

  it('stays two standards when the names differ', () => {
    const ours = added(fixture, here.sectionId, 'Explains their thinking', at)
    const theirs = added(fixture, here.sectionId, 'Checks their work', later)

    const merged = orThrow(bringTogether(fixture, ours.gb, theirs.gb))

    expect(named(merged, 'Explains their thinking')).toHaveLength(1)
    expect(named(merged, 'Checks their work')).toHaveLength(1)
  })

  it('is not folded into a standard whose code reads the same as its name', () => {
    const inClass = (gb: Gradebook) =>
      Object.values(gb.standards).filter((s) => s.sectionId === here.sectionId)
    // One computer writes in a standard called Fluency, with no code. The other adds one
    // whose code is Fluency. They are two new standards with the same word on them, and
    // they are not the same standard: one is known by that word and the other is coded it.
    const ours = added(fixture, here.sectionId, 'Fluency', at)
    let coded: StandardId | undefined
    const theirs = produce(fixture, (d) => {
      coded = actions.upsertStandard(
        d,
        {
          sectionId: here.sectionId,
          subjectId: subjectOf(here.sectionId).id,
          code: 'Fluency',
          label: 'Reads with accuracy',
        },
        later,
      )
    })

    const merged = orThrow(bringTogether(fixture, ours.gb, theirs))

    expect(inClass(merged)).toHaveLength(inClass(fixture).length + 2)
    expect(merged.standards[ours.id]).not.toHaveProperty('code')
    expect(merged.standards[coded ?? '']?.code).toBe('Fluency')
  })
})

describe('a list of standards with no code column', () => {
  const csv = [
    'name,parent,grade',
    'Number sense,,4',
    'Counts to 100,Number sense,4',
    'Compares two numbers,number sense,4',
    '',
  ].join('\n')

  it('is read, with each standard under the one it names', () => {
    const doc = fromCsv(csv, 'Our own')._unsafeUnwrap()
    expect(doc.nodes.map((n) => n.label)).toEqual([
      'Number sense',
      'Counts to 100',
      'Compares two numbers',
    ])
    for (const node of doc.nodes) expect(node).not.toHaveProperty('code')
    const top = doc.nodes[0]
    expect(top?.parentExternalId).toBeUndefined()
    expect(doc.nodes[1]?.parentExternalId).toBe(top?.externalId)
    expect(doc.nodes[2]?.parentExternalId).toBe(top?.externalId)
  })

  it('becomes nested standards, and a second import changes nothing', () => {
    const opts = { sectionId: here.sectionId, subjectId: subjectOf(here.sectionId).id }
    const doc = fromCsv(csv, 'Our own')._unsafeUnwrap()
    const plan = planImport(fixture, doc, opts, at)
    const next = produce(fixture, (d) => {
      applyImport(d, plan)
    })
    expect(parseGradebook(next).isOk()).toBe(true)

    const find = (label: string) => Object.values(next.standards).find((s) => s.label === label)
    expect(find('Counts to 100')?.parentStandardId).toBe(find('Number sense')?.id)
    expect(find('Counts to 100')).not.toHaveProperty('code')

    // The dialog finds the earlier import by the set's name and passes it along, which is
    // what lets a row with no code be recognized: it has only where it came from.
    const again = planImport(next, doc, { ...opts, existingFrameworkId: plan.framework.id }, later)
    expect(again.create).toHaveLength(0)
    expect(again.update).toHaveLength(0)
  })

  it('still reads a parent by its code where the list has codes', () => {
    const doc = fromCsv('code,label,parent\nA,Top,\nA.1,Under,A\n', 'Coded')._unsafeUnwrap()
    expect(doc.nodes[1]).toMatchObject({ code: 'A.1', parentExternalId: 'A' })
  })

  it('needs a column to name a standard by', () => {
    expect(fromCsv('code,notes\nA,b', 'x')._unsafeUnwrapErr().message).toContain('label')
  })
})
