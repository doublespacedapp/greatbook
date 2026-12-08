import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { createEmptyGradebook } from '@/domain/defaults'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { isTabOn, tabBarFor, withTabShown } from '@/domain/tabs'
import {
  ALL_PARTS,
  type ClassBundle,
  type ClassDrafts,
  applyDrafts,
  extractClass,
  insertClass,
} from '@/domain/transfer'

// A template opened by a teacher who has no gradebook yet is shown in the setup wizard
// with every answer already filled in, and any of them can be changed before the class
// exists. These are the changes that mean more than they look: a renamed subject must
// stay one subject, and a deleted one has to take its work with it rather than leave
// assignments pointing at a subject that never lands.
const at = '2026-10-01T00:00:00.000Z' as never

function bundleFromFixture(): ClassBundle {
  const source = buildElementaryGradebook()
  const sectionId = Object.keys(source.sections)[0]
  if (sectionId === undefined) throw new Error('fixture changed')
  const bundle = extractClass(source, sectionId as never, ALL_PARTS, at)
  if (bundle === undefined) throw new Error('nothing extracted')
  return JSON.parse(JSON.stringify(bundle)) as ClassBundle
}

// The wizard's answers as they open: the template's own, untouched.
function draftsFor(bundle: ClassBundle): ClassDrafts {
  const policy = bundle.section.gradingPolicy
  return {
    name: bundle.section.name,
    gradeLevel: bundle.section.gradeLevel,
    standardsMode: policy.standardsMode,
    tabs: tabBarFor(bundle.section),
    mode: policy.mode,
    missingTreatment: policy.missingTreatment,
    latePenalty: policy.latePenalty,
    subjects: [...bundle.subjects]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({ fromId: s.id, name: s.name, color: s.color, symbol: s.symbol ?? '' })),
    terms: [...bundle.terms]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((t) => ({ fromId: t.id, name: t.name, startDate: t.startDate, endDate: t.endDate })),
  }
}

// What the wizard does with the result: one class in a gradebook that has never seen any
// of these ids.
function opened(bundle: ClassBundle) {
  const next = produce(
    createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' }),
    (d) => {
      insertClass(d, bundle, { name: bundle.section.name, parts: ALL_PARTS }, at)
    },
  )
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
  return next
}

describe('folding the wizard’s answers into a template', () => {
  it('changes nothing when nothing was changed', () => {
    const bundle = bundleFromFixture()
    const same = applyDrafts(bundle, draftsFor(bundle))
    expect(same.subjects.map((s) => s.id)).toEqual(bundle.subjects.map((s) => s.id))
    expect(same.terms.map((t) => t.id)).toEqual(bundle.terms.map((t) => t.id))
    expect(Object.values(opened(same).assignments)).toHaveLength(bundle.assignments.length)
  })

  it('renames a subject rather than adding one beside it', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const renamed = {
      ...drafts,
      subjects: drafts.subjects.map((s) => (s.name === 'Science' ? { ...s, name: 'STEM' } : s)),
    }
    const gb = opened(applyDrafts(bundle, renamed))
    expect(
      Object.values(gb.subjects)
        .map((s) => s.name)
        .sort(),
    ).toEqual(['Math', 'Reading', 'STEM', 'Writing'])
  })

  it('adds a subject the template did not have', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const gb = opened(
      applyDrafts(bundle, {
        ...drafts,
        subjects: [...drafts.subjects, { name: 'Art', color: '#123456', symbol: '' }],
      }),
    )
    expect(Object.values(gb.subjects).map((s) => s.name)).toContain('Art')
    expect(Object.values(gb.subjects)).toHaveLength(bundle.subjects.length + 1)
  })

  // Deleting Science means the science work goes too, which is what deleting a subject
  // means. The gradebook still has to parse afterwards.
  it('takes a deleted subject’s work with it', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const science = bundle.subjects.find((s) => s.name === 'Science')
    if (science === undefined) throw new Error('fixture changed')
    const kept = bundle.assignments.filter((a) => a.subjectId !== science.id).length
    expect(kept).toBeLessThan(bundle.assignments.length)

    const gb = opened(
      applyDrafts(bundle, {
        ...drafts,
        subjects: drafts.subjects.filter((s) => s.name !== 'Science'),
      }),
    )
    expect(Object.values(gb.subjects).map((s) => s.name)).not.toContain('Science')
    expect(Object.values(gb.assignments)).toHaveLength(kept)
    expect(Object.values(gb.standards).every((s) => gb.subjects[s.subjectId] !== undefined)).toBe(
      true,
    )
  })

  // The opposite of what this used to assert, and deliberately.
  //
  // Deleting a grading period on the way in used to delete the work that named it, because
  // an assignment held a termId and one pointing at a period that was not coming would not
  // resolve. Work is filed by its due date now, so there is no reference to break: the
  // period goes and every assignment arrives. What a teacher loses is the period's name
  // over that stretch of the calendar, not the term's work.
  it('keeps the work of a grading period that was left out', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const first = drafts.terms[0]
    if (first?.fromId === undefined) throw new Error('fixture changed')

    const gb = opened(
      applyDrafts(bundle, { ...drafts, terms: drafts.terms.filter((t) => t !== first) }),
    )
    expect(Object.values(gb.terms)).toHaveLength(bundle.terms.length - 1)
    expect(Object.values(gb.assignments)).toHaveLength(bundle.assignments.length)
  })

  // A period still being typed is not a period from one date to nowhere.
  it('leaves a half-typed grading period out', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const folded = applyDrafts(bundle, {
      ...drafts,
      terms: [...drafts.terms, { name: 'Summer', startDate: '2027-06-01', endDate: '' }],
    })
    expect(folded.terms).toHaveLength(bundle.terms.length)
  })

  it('carries the grading settings the teacher chose, on the template’s own scales', () => {
    const bundle = bundleFromFixture()
    const drafts = draftsFor(bundle)
    const gb = opened(
      applyDrafts(bundle, {
        ...drafts,
        name: 'Room 9',
        standardsMode: true,
        tabs: withTabShown(drafts.tabs, 'benchmarks', false),
        missingTreatment: { kind: 'exclude' },
      }),
    )
    const section = Object.values(gb.sections)[0]
    expect(section?.name).toBe('Room 9')
    expect(section?.gradingPolicy.standardsMode).toBe(true)
    expect(isTabOn(section, 'benchmarks')).toBe(false)
    expect(section?.gradingPolicy.missingTreatment.kind).toBe('exclude')
    // The scales the policy names are the ones this gradebook now holds, not the ids the
    // file arrived with.
    const scaleId = section?.gradingPolicy.letterScaleId
    expect(scaleId === undefined ? undefined : gb.scales[scaleId]).toBeDefined()
  })
})
