import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { createEmptyGradebook } from '@/domain/defaults'
import { GradebookBuilder } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import {
  ALL_PARTS,
  deserializeClass,
  extractClass,
  insertClass,
  serializeClass,
} from '@/domain/transfer'

// Contact methods are the same kind of thing as the behavior vocabulary: the words a class
// logs with. They travel, and the conversations logged under them do not. The second half
// is the one worth testing, for the reason class-behaviors gives -- a template is a file a
// teacher emails a colleague, and who was rung about which child is a record of a family.
const at = instant('2026-10-01T00:00:00.000Z')

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2)
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const ada = b.student('Ada', 'Lovelace')
  b.enroll(section, [ada])
  const phone = b.contactMethod(section, 'Phone call')
  b.contactMethod(section, 'Note home')
  b.contact({
    student: ada,
    method: phone,
    date: '2026-09-14',
    contacted: 'Grandad',
    note: 'Rang about the reading homework.',
  })
  return { gb: b.build(), section }
}

function landed(gb: Gradebook): Gradebook {
  const parsed = parseGradebook(gb)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return gb
}

describe('a class template', () => {
  it('carries the contact methods', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    expect(bundle?.contactMethods.map((m) => m.name)).toEqual(['Phone call', 'Note home'])
  })

  // No part switches these on, so there is nothing to assert about a setting: the bundle
  // has no field for them at all.
  it('carries no contact records, at every setting', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    expect(JSON.stringify(bundle)).not.toContain('Rang about the reading homework')
    expect(JSON.stringify(bundle)).not.toContain('Grandad')
    expect(Object.keys(bundle ?? {})).not.toContain('contactRecords')
  })

  it('leaves the methods behind when the part is off', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, { ...ALL_PARTS, contactMethods: false }, at)
    expect(bundle?.contactMethods).toEqual([])
  })

  it('lands the methods in a gradebook that shares none of its ids', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('the class extracts')
    const back = deserializeClass(serializeClass(bundle))
    if (back.isErr()) throw new Error(back.error.message)

    const empty = createEmptyGradebook({
      startYear: 2027,
      teachingShape: 'oneClassManySubjects',
      createdAt: at,
    })
    const next = landed(
      produce(empty, (d) => {
        insertClass(d, back.value, { name: 'Room 2', parts: ALL_PARTS }, at)
      }),
    )

    expect(
      Object.values(next.contactMethods)
        .map((m) => m.name)
        .sort(),
    ).toEqual(['Note home', 'Phone call'])
    expect(Object.keys(next.contactRecords)).toHaveLength(0)
    // Fresh ids, so a template can land twice without the second copy editing the first.
    expect(Object.keys(next.contactMethods)).not.toContain(Object.keys(gb.contactMethods)[0])
  })

  it('lands twice without the two copies sharing a method', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('the class extracts')
    const empty = createEmptyGradebook({
      startYear: 2027,
      teachingShape: 'oneClassManySubjects',
      createdAt: at,
    })
    const next = landed(
      produce(empty, (d) => {
        insertClass(d, bundle, { name: 'Room 2', parts: ALL_PARTS }, at)
        insertClass(d, bundle, { name: 'Room 3', parts: ALL_PARTS }, at)
      }),
    )

    const methods = Object.values(next.contactMethods)
    expect(methods).toHaveLength(4)
    // Two classes, each with its own pair, so renaming one leaves the other alone.
    const bySection = new Set(methods.map((m) => m.sectionId))
    expect(bySection.size).toBe(2)
  })
})
