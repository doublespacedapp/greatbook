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

// The vocabulary travels and the log does not, and the second half is the one worth a test
// of its own. A template is a file a teacher emails a colleague, and a record is a child's
// name attached to what they did: a bundle that quietly carried those would be a privacy
// leak nobody would notice until it had already happened.
const at = instant('2026-10-01T00:00:00.000Z')

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const ada = b.student('Ada', 'Lovelace')
  b.enroll(section, [ada])
  const calling = b.behavior(section, 'Calling out', 'interfering')
  b.behavior(section, 'Helped a classmate', 'desired')
  const transition = b.antecedent(section, 'Transition')
  b.behaviorRecord({
    student: ada,
    behavior: calling,
    date: '2026-09-14',
    time: '10:15',
    antecedents: [transition],
    note: 'After I asked twice.',
  })
  return { gb: b.build(), section }
}

function landed(gb: Gradebook): Gradebook {
  const parsed = parseGradebook(gb)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return gb
}

describe('a class template', () => {
  it('carries both name lists', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    expect(bundle?.behaviors.map((b) => b.name)).toEqual(['Calling out', 'Helped a classmate'])
    expect(bundle?.antecedents.map((a) => a.name)).toEqual(['Transition'])
  })

  // No part switches these on, so there is nothing to assert about a setting: the bundle
  // has no field for them at all.
  it('carries no records, at every setting', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    expect(JSON.stringify(bundle)).not.toContain('After I asked twice')
    expect(Object.keys(bundle ?? {})).not.toContain('behaviorRecords')
  })

  it('leaves the names behind when the part is off', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, { ...ALL_PARTS, behaviors: false }, at)
    expect(bundle?.behaviors).toEqual([])
    expect(bundle?.antecedents).toEqual([])
  })

  it('lands the names in a gradebook that shares none of its ids', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('the class extracts')
    const text = serializeClass(bundle)
    const back = deserializeClass(text)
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
      Object.values(next.behaviors)
        .map((b) => b.name)
        .sort(),
    ).toEqual(['Calling out', 'Helped a classmate'])
    expect(Object.values(next.antecedents).map((a) => a.name)).toEqual(['Transition'])
    expect(Object.keys(next.behaviorRecords)).toHaveLength(0)
    // Fresh ids, so a template can land twice without the second copy editing the first.
    expect(Object.keys(next.behaviors)).not.toContain(Object.keys(gb.behaviors)[0])
  })

  it('lands twice without the two copies sharing a name', () => {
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
    expect(Object.keys(next.behaviors)).toHaveLength(4)
    expect(new Set(Object.values(next.behaviors).map((b) => b.sectionId)).size).toBe(2)
  })
})
