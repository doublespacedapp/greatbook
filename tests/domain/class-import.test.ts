import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { createEmptyGradebook } from '@/domain/defaults'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { ALL_PARTS, extractClass, insertClass } from '@/domain/transfer'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

// Opening a class file lands a bundle in a gradebook that has never seen any of its
// ids. Anything left pointing at the gradebook it came from is a reference the schema
// rejects, and the app writes without validating, so it would only surface as a
// gradebook that cannot be opened the next morning.
const at = '2026-10-01T00:00:00.000Z' as never

function bundleFromFixture(parts = ALL_PARTS) {
  const source = buildElementaryGradebook()
  const sectionId = Object.keys(source.sections)[0]
  if (sectionId === undefined) throw new Error('fixture changed')
  const bundle = extractClass(source, sectionId as never, parts, at)
  if (bundle === undefined) throw new Error('nothing extracted')
  // A file is JSON, and it arrives somewhere that shares nothing with its origin.
  return JSON.parse(JSON.stringify(bundle)) as typeof bundle
}

function emptyGradebook() {
  return createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
}

describe('opening a class into another gradebook', () => {
  it('produces a gradebook the schema accepts', () => {
    const bundle = bundleFromFixture()
    const next = produce(emptyGradebook(), (d) => {
      insertClass(d, bundle, { name: 'Imported', parts: ALL_PARTS }, at)
    })
    const parsed = parseGradebook(next)
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
    expect(parsed.isOk()).toBe(true)
  })

  // The fixture above has no frameworks and no standard that came from one, so the case
  // above cannot see the one reference on a standard that points outside the class. A
  // teacher who imported Common Core and saved the class as a template has both.
  it('carries the frameworks its standards name', () => {
    const source = aGradebookWithSomethingEverywhere()
    const sectionId = Object.keys(source.sections)[0]
    if (sectionId === undefined) throw new Error('fixture changed')
    const sourced = Object.values(source.standards).filter(
      (s) => s.sectionId === sectionId && s.source !== undefined,
    )
    expect(sourced.length).toBeGreaterThan(0)

    const bundle = extractClass(source, sectionId as never, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    const onFile = JSON.parse(JSON.stringify(bundle)) as typeof bundle
    const next = produce(emptyGradebook(), (d) => {
      insertClass(d, onFile, { name: 'Imported', parts: ALL_PARTS }, at)
    })

    const parsed = parseGradebook(next)
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
    // Every standard that arrived still names a framework, and that framework is here.
    const arrived = Object.values(next.standards).filter((s) => s.source !== undefined)
    expect(arrived.length).toBe(sourced.length)
    for (const standard of arrived) {
      const source = standard.source
      if (source === undefined) throw new Error('filtered to those with a source')
      expect(next.frameworks[source.frameworkId]).toBeDefined()
    }
  })

  // What the source on a standard is for: "a later import updates rather than duplicates".
  // A teacher opening two templates that both cite Common Core wants one of it.
  it('reuses a framework it already has rather than adding it again', () => {
    const source = aGradebookWithSomethingEverywhere()
    const sectionId = Object.keys(source.sections)[0]
    if (sectionId === undefined) throw new Error('fixture changed')
    const bundle = extractClass(source, sectionId as never, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    expect(bundle.frameworks.length).toBeGreaterThan(0)
    const onFile = JSON.parse(JSON.stringify(bundle)) as typeof bundle

    const once = produce(emptyGradebook(), (d) => {
      insertClass(d, onFile, { name: 'First', parts: ALL_PARTS }, at)
    })
    const twice = produce(once, (d) => {
      insertClass(d, onFile, { name: 'Second', parts: ALL_PARTS }, at)
    })

    // The same template opened twice leaves the frameworks it names, not two of each.
    expect(Object.keys(twice.frameworks)).toHaveLength(bundle.frameworks.length)
    const parsed = parseGradebook(twice)
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
  })

  // A template written before frameworks travelled names one that cannot come with it.
  // Keeping the source would be the reference the schema refuses, so it is dropped and
  // the standard arrives as the teacher's own rather than as an import.
  it('drops a source whose framework did not come along', () => {
    const source = aGradebookWithSomethingEverywhere()
    const sectionId = Object.keys(source.sections)[0]
    if (sectionId === undefined) throw new Error('fixture changed')
    const bundle = extractClass(source, sectionId as never, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    const older = { ...JSON.parse(JSON.stringify(bundle)), frameworks: [] } as typeof bundle

    const next = produce(emptyGradebook(), (d) => {
      insertClass(d, older, { name: 'Imported', parts: ALL_PARTS }, at)
    })
    expect(Object.values(next.standards).some((s) => s.source !== undefined)).toBe(false)
    const parsed = parseGradebook(next)
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
  })

  it('produces a valid gradebook when only some parts are taken', () => {
    const cases = [
      { ...ALL_PARTS, grading: false },
      { ...ALL_PARTS, categories: false },
      { ...ALL_PARTS, standards: false },
      { ...ALL_PARTS, subjects: false, standards: false, assignments: false, scores: false },
      { ...ALL_PARTS, scores: false },
    ]
    for (const parts of cases) {
      const bundle = bundleFromFixture(parts)
      const next = produce(emptyGradebook(), (d) => {
        insertClass(d, bundle, { name: 'Imported', parts }, at)
      })
      const parsed = parseGradebook(next)
      if (parsed.isErr())
        throw new Error(
          `${JSON.stringify(parts)}: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
        )
    }
  })
})

// A class that came from a Google Classroom export carries links back to it. A template
// is opened next year, or by somebody else, so what travels and what does not matters.
describe('opening a class that was imported from Google Classroom', () => {
  const source = { system: 'googleClassroom' as const, course: 'Room 14 Math', externalId: 'x' }

  function linkedBundle() {
    const bundle = bundleFromFixture()
    const student = bundle.students[0]
    const assignment = bundle.assignments[0]
    if (student === undefined || assignment === undefined) throw new Error('fixture changed')
    student.source = { ...source, externalId: 'akim@school.org' }
    assignment.source = { ...source, externalId: 'quiz1' }
    return { bundle, student, assignment }
  }

  it('does not carry an assignment link into a class that was never in that course', () => {
    const { bundle } = linkedBundle()
    const next = produce(emptyGradebook(), (d) => {
      insertClass(d, bundle, { name: 'Imported', parts: ALL_PARTS }, at)
    })
    expect(Object.values(next.assignments).every((a) => a.source === undefined)).toBe(true)
    expect(parseGradebook(next).isOk()).toBe(true)
  })

  it('finds the same student by their link rather than by name', () => {
    const { bundle, student } = linkedBundle()
    const landed = produce(emptyGradebook(), (d) => {
      insertClass(d, bundle, { name: 'First', parts: ALL_PARTS }, at)
    })
    // The same child, spelled differently. Only the link says they are one person.
    const renamed = produce(landed, (d) => {
      const s = Object.values(d.students).find(
        (x) => x.source?.externalId === student.source?.externalId,
      )
      if (s !== undefined) s.firstName = 'Nickname'
    })
    const before = Object.keys(renamed.students).length
    const again = produce(renamed, (d) => {
      insertClass(d, bundle, { name: 'Second', parts: ALL_PARTS }, at)
    })
    expect(Object.keys(again.students)).toHaveLength(before)
    expect(parseGradebook(again).isOk()).toBe(true)
  })

  it('gives a student matched by name the link the arriving copy had', () => {
    const { bundle, student } = linkedBundle()
    // A gradebook that already knows this child, from a roster typed in by hand.
    const known = produce(emptyGradebook(), (d) => {
      const plain = { ...student }
      delete plain.source
      d.students[plain.id] = plain
    })
    const next = produce(known, (d) => {
      insertClass(d, bundle, { name: 'Imported', parts: ALL_PARTS }, at)
    })
    expect(next.students[student.id]?.source).toEqual(student.source)
    expect(parseGradebook(next).isOk()).toBe(true)
  })
})
