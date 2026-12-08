import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { classTrend, courseGrade, standardRollup, unweightedShare } from '@/domain/compute'
import { instant } from '@/domain/dates'
import { GradebookBuilder, buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { SCHEMA_VERSION, type GradingPolicy } from '@/domain/schema'
import { migrate } from '@/persistence'
import { actions } from '@/store'

// A category set aside from the grade.
//
// Teachers file work under categories to find it again as well as to grade it. "Practice"
// here holds a score that would drag the grade down if it counted, so every figure below is
// one number when the category counts and a plainly different one when it does not.

function setup(policy: Partial<GradingPolicy> = {}, counts = false) {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 4, policy)
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const math = b.subject('Math', '#2a78d6')
  const quiz = b.category('Quiz', { weight: 60 })
  const practice = b.category('Practice', counts ? {} : { countsTowardGrade: false })
  const std = b.standard(math, 'M.1', 'Standard one')
  const student = b.student('Ana', 'Lee')
  b.enroll(section, [student])
  const mk = (title: string, due: string, category: typeof quiz) =>
    b.assignment({
      section,
      term: q1,
      subject: math,
      title,
      dueDate: due,
      points: 10,
      category,
      standards: [std],
    })
  b.score(student, mk('Quiz 1', '2026-09-05', quiz), { kind: 'scored', value: 9 })
  b.score(student, mk('Warm-up', '2026-09-06', practice), { kind: 'scored', value: 1 })
  return { gb: b.build(), section, student, std, practice }
}

describe('a category that does not count toward the grade', () => {
  it('is left out of a grade on total points', () => {
    const { gb, section, student } = setup()
    const g = courseGrade(gb, { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.9)
    expect(g.kind === 'grade' && g.byCategory.map((c) => c.name)).toEqual(['Quiz'])
  })

  it('is left out of a grade by weighted categories', () => {
    const { gb, section, student } = setup({ mode: { kind: 'weightedCategories' } })
    const g = courseGrade(gb, { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.9)
  })

  it('is left out of a standard’s level and of the class trend', () => {
    const { gb, section, student, std } = setup()
    const rollup = standardRollup(gb, {
      studentId: student.id,
      sectionId: section.id,
      standardId: std.id,
    })
    expect(rollup.kind === 'rollup' && rollup.contributing).toHaveLength(1)
    expect(classTrend(gb, { sectionId: section.id }).map((p) => p.title)).toEqual(['Quiz 1'])
  })

  it('counts again, in all of them, once it is said to', () => {
    // The same class with the category counting: the control for every test above.
    const { gb, section, student, std } = setup({}, true)
    const g = courseGrade(gb, { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.5)
    const rollup = standardRollup(gb, {
      studentId: student.id,
      sectionId: section.id,
      standardId: std.id,
    })
    expect(rollup.kind === 'rollup' && rollup.contributing).toHaveLength(2)
    expect(classTrend(gb, { sectionId: section.id })).toHaveLength(2)
  })

  it('has no say in what a category with no weight is worth', () => {
    expect(unweightedShare([{ weight: 20 }, { weight: 40 }])).toBe(30)
    expect(unweightedShare([{ weight: 20 }, { weight: 40, countsTowardGrade: false }])).toBe(20)
  })
})

describe('setting a category aside', () => {
  const at = instant('2026-10-20T09:00:00.000Z')

  it('writes the answer, and takes it away again rather than writing yes', () => {
    const { gb, practice } = setup({}, true)
    const aside = produce(gb, (d) => {
      actions.setCategoryCounts(d, practice.id, false, at)
    })
    expect(aside.categories[practice.id]?.countsTowardGrade).toBe(false)
    expect(parseGradebook(aside).isOk()).toBe(true)
    const back = produce(aside, (d) => {
      actions.setCategoryCounts(d, practice.id, true, at)
    })
    expect(back.categories[practice.id]).toEqual(gb.categories[practice.id])
  })
})

// The field is optional and missing means the category counts, so a document from before
// it existed needs nothing filled in. The bump is for the refusal by older copies of the
// app, and this says on purpose that the step rewrites nothing.
describe('a version 22 gradebook, from before a category could be set aside', () => {
  it('opens with every category exactly as it was, and all of them counting', () => {
    const before = { ...buildElementaryGradebook(), schemaVersion: 22 } as unknown as Record<
      string,
      unknown
    >
    for (const category of Object.values(before['categories'] as Record<string, object>))
      expect(category).not.toHaveProperty('countsTowardGrade')
    const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>
    expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
    expect(parseGradebook(upgraded).isOk()).toBe(true)
    expect(upgraded['categories']).toEqual(before['categories'])
  })
})
