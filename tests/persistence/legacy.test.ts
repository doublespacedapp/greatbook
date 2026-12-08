import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { isTabOn } from '@/domain/tabs'
import { deserializeGradebook, isLegacyDocument, upgradeLegacyDocument } from '@/persistence'

// Every map the app gained after the old shape did. A document from that era has none of
// them, and the rescue has to supply all thirteen itself, because it stamps the current
// version and the migrations therefore never see what comes out of it.
//
// Removed here rather than left on the fixture: building the old shape from the current
// one means the input already carries whatever the schema has since grown, so the rescue
// is never actually asked to supply anything and an omission cannot fail. A version's
// case has to lack what that version lacked.
const addedSinceTheOldShape = [
  'benchmarks',
  'benchmarkWindows',
  'benchmarkResults',
  'behaviors',
  'antecedents',
  'consequences',
  'behaviorRecords',
  'contactMethods',
  'contactRecords',
  'serviceMinutes',
  'lists',
  'listOptions',
  'listEntries',
  // Added in version 20, along with the two per-row changes stripped below.
  'removals',
  'adults',
  'listCategories',
  'lessons',
]

// What version 19 and everything before it did not say about a block or a day.
//
// The same rule the list above follows, and the reason it is here: `teacher` is required
// and has no default, so a rescued document holding a block without it does not open --
// and building the old shape from the current fixture, which writes `teacher` on every
// block, is exactly how that went unnoticed.
function asVersion19(gb: Record<string, unknown>): void {
  const timeBlocks = gb['timeBlocks'] as Record<string, Record<string, unknown>> | undefined
  for (const block of Object.values(timeBlocks ?? {})) {
    delete block['teacher']
    delete block['adultIds']
  }
  // And the third day shape, which version 20 removed from the union. The date it emptied
  // has to come off the blocks, or a field trip comes back as a full timetable.
  const dayPlans = gb['dayPlans'] as Record<string, Record<string, unknown>> | undefined
  const first = Object.values(dayPlans ?? {})[0]
  if (first !== undefined) first['shape'] = { kind: 'notMeeting' }
}

// A gradebook shaped the way the app saved one before a class owned what it teaches
// with: subjects, standards, categories, and scales shared across the gradebook, a
// class naming the subjects it taught, and a rule for combining scores on a standard.
function oldShape(): Record<string, unknown> {
  const gb = JSON.parse(JSON.stringify(buildElementaryGradebook())) as Record<string, unknown>
  const sections = gb['sections'] as Record<string, Record<string, unknown>>
  const subjects = gb['subjects'] as Record<string, Record<string, unknown>>

  for (const key of ['subjects', 'standards', 'categories', 'scales']) {
    const map = gb[key] as Record<string, Record<string, unknown>>
    for (const entity of Object.values(map)) delete entity['sectionId']
  }
  for (const section of Object.values(sections)) {
    const policy = section['gradingPolicy'] as Record<string, unknown>
    policy['standardAggregation'] = { kind: 'decayingAverage', factor: 0.65 }
    section['subjectIds'] = Object.keys(subjects)
    // Which tabs a class has, said the way version 17 and everything before it said it:
    // five booleans on the policy, and no bar at all.
    const tabs = section['tabs'] as { tab: string; shown?: boolean }[]
    for (const tab of ['benchmarks', 'behaviors', 'contacts', 'calendar', 'lists'])
      policy[`${tab}Mode`] = tabs.some((c) => c.tab === tab && c.shown === true)
    delete section['tabs']
  }
  asVersion19(gb)
  gb['schemaVersion'] = 4
  // The later maps are left out rather than removed, which is the same document and keeps
  // the keys out of the result without deleting a computed key.
  const lacking = new Set(addedSinceTheOldShape)
  return Object.fromEntries(Object.entries(gb).filter(([key]) => !lacking.has(key)))
}

describe('rescuing a gradebook saved in the old shape', () => {
  it('recognizes one, and leaves a current document alone', () => {
    expect(isLegacyDocument(oldShape())).toBe(true)
    expect(isLegacyDocument(buildElementaryGradebook())).toBe(false)
  })

  it('converts it into a document the app accepts', () => {
    const upgraded = upgradeLegacyDocument(oldShape())
    const parsed = parseGradebook(upgraded)
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
    expect(parsed.isOk()).toBe(true)
  })

  // A rescued document is stamped with the current version, so the migrations never see
  // it and cannot build the bar the schema now asks every class for. It is built here or
  // nowhere, and nowhere means a teacher meets the backup screen instead of their year.
  it('gives every class the tab bar its old flags described', () => {
    const gb = parseGradebook(upgradeLegacyDocument(oldShape()))._unsafeUnwrap()
    for (const section of Object.values(gb.sections)) {
      expect(section.tabs.map((c) => c.tab)).toHaveLength(9)
      // Room 14 gave screeners; Room 12 Math did not. Both are in the fixture, so this
      // reads the flag rather than one blanket answer.
      expect(isTabOn(section, 'benchmarks')).toBe(section.name === 'Room 14')
      expect(isTabOn(section, 'grid')).toBe(true)
    }
  })

  it('keeps every student, assignment, and score', () => {
    const before = buildElementaryGradebook()
    const after = parseGradebook(upgradeLegacyDocument(oldShape()))._unsafeUnwrap()
    expect(Object.keys(after.students)).toHaveLength(Object.keys(before.students).length)
    expect(Object.keys(after.assignments)).toHaveLength(Object.keys(before.assignments).length)
    expect(Object.keys(after.scores)).toHaveLength(Object.keys(before.scores).length)
  })

  it('gives every class its own subjects, standards, categories, and scales', () => {
    const gb = parseGradebook(upgradeLegacyDocument(oldShape()))._unsafeUnwrap()
    const sectionIds = Object.keys(gb.sections)
    const owned = [
      ...Object.values(gb.subjects),
      ...Object.values(gb.standards),
      ...Object.values(gb.categories),
      ...Object.values(gb.scales),
    ]
    expect(owned.length).toBeGreaterThan(0)
    for (const entity of owned) expect(sectionIds).toContain(entity.sectionId)
  })

  it('repoints assignments and grading policies at the copies their class owns', () => {
    const gb = parseGradebook(upgradeLegacyDocument(oldShape()))._unsafeUnwrap()
    for (const assignment of Object.values(gb.assignments)) {
      expect(gb.subjects[assignment.subjectId]?.sectionId).toBe(assignment.sectionId)
      expect(gb.categories[assignment.categoryId]?.sectionId).toBe(assignment.sectionId)
      for (const id of assignment.standardIds)
        expect(gb.standards[id]?.sectionId).toBe(assignment.sectionId)
      if (assignment.scoreType.kind === 'masteryLevel')
        expect(gb.scales[assignment.scoreType.scaleId]?.sectionId).toBe(assignment.sectionId)
    }
    for (const section of Object.values(gb.sections)) {
      const { letterScaleId, masteryScaleId } = section.gradingPolicy
      if (letterScaleId !== undefined) expect(gb.scales[letterScaleId]?.sectionId).toBe(section.id)
      if (masteryScaleId !== undefined)
        expect(gb.scales[masteryScaleId]?.sectionId).toBe(section.id)
    }
  })

  it('keeps a standard under its parent within the same class', () => {
    const gb = parseGradebook(upgradeLegacyDocument(oldShape()))._unsafeUnwrap()
    const withParent = Object.values(gb.standards).filter((s) => s.parentStandardId !== undefined)
    expect(withParent.length).toBeGreaterThan(0)
    for (const standard of withParent)
      expect(gb.standards[standard.parentStandardId ?? '']?.sectionId).toBe(standard.sectionId)
  })

  it('repoints report cards, which named subjects that moved', () => {
    const raw = oldShape()
    const subjects = raw['subjects'] as Record<string, unknown>
    const students = raw['students'] as Record<string, unknown>
    const terms = raw['terms'] as Record<string, unknown>
    const subjectId = Object.keys(subjects)[0]
    const studentId = Object.keys(students)[0]
    const termId = Object.keys(terms)[0]
    if (subjectId === undefined || studentId === undefined || termId === undefined)
      throw new Error('fixture changed')
    raw['reportCards'] = {
      card1: {
        id: 'card1',
        studentId,
        termId,
        subjects: [{ subjectId, comment: 'Good work.' }],
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    }
    // Reported rather than unwrapped, so a failure says which invariant broke instead of
    // "called _unsafeUnwrap on an Err", which is the sibling test's pattern above.
    const parsed = parseGradebook(upgradeLegacyDocument(raw))
    if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
    const gb = parsed.value
    const card = gb.reportCards['card1']
    expect(card?.subjects).toHaveLength(1)
    expect(gb.subjects[card?.subjects[0]?.subjectId ?? '']).toBeDefined()
  })

  it('opens through a backup file as well as the browser store', () => {
    const back = deserializeGradebook(JSON.stringify(oldShape()))
    if (back.isErr()) throw new Error(back.error.message)
    expect(Object.keys(back.value.students)).toHaveLength(
      Object.keys(buildElementaryGradebook().students).length,
    )
  })

  it('refuses a gradebook from a newer app instead of rescuing it', () => {
    // Being unable to place a version must not look like the old shape: stamping
    // today's version onto it would drop whatever the newer app added and then
    // autosave the result back over the teacher's file.
    const newer = { ...buildElementaryGradebook(), schemaVersion: 99 }
    expect(isLegacyDocument(newer)).toBe(false)
    expect(deserializeGradebook(JSON.stringify(newer))._unsafeUnwrapErr().kind).toBe('newerVersion')
  })

  it('does not mistake arbitrary JSON for a gradebook to be rescued', () => {
    expect(isLegacyDocument({ hello: 'world' })).toBe(false)
    expect(isLegacyDocument([1, 2, 3])).toBe(false)
    expect(deserializeGradebook('{"hello":"world"}')._unsafeUnwrapErr().kind).toBe('invalid')
  })
})
