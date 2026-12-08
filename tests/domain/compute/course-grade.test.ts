import { describe, expect, it } from 'vitest'

import { courseGrade } from '@/domain/compute'
import { calendarDate } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import type { GradingPolicy } from '@/domain/schema'

// A tiny class built by hand so every expected number can be checked on paper.
function setup(
  policyOverrides: Partial<GradingPolicy> = {},
  categoryExtras: { quizDrop?: number } = {},
) {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 4, policyOverrides)
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const q2 = b.term(section, 'Quarter 2', '2026-11-01', '2027-01-31')
  const math = b.subject('Math', '#2a78d6')
  const homework = b.category('Homework', { weight: 25 })
  const quiz = b.category('Quiz', {
    weight: 75,
    ...(categoryExtras.quizDrop === undefined ? {} : { dropLowestN: categoryExtras.quizDrop }),
  })
  const project = b.category('Project', { weight: 50 })
  const std = b.standard(math, 'M.1', 'Standard one')
  const student = b.student('Ana', 'Lee')
  b.enroll(section, [student])
  const mk = (
    title: string,
    due: string,
    points: number,
    category: typeof quiz,
    extra: { extraCredit?: boolean; term?: typeof q1 } = {},
  ) =>
    b.assignment({
      section,
      term: extra.term ?? q1,
      subject: math,
      title,
      dueDate: due,
      points,
      category,
      standards: [std],
      ...(extra.extraCredit === undefined ? {} : { extraCredit: extra.extraCredit }),
    })
  return { b, q1, q2, homework, quiz, project, section, student, mk }
}

describe('courseGrade in total points mode', () => {
  it('divides earned by possible and adds extra credit to the numerator only', () => {
    const { b, quiz, homework, section, student, mk } = setup()
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('HW 1', '2026-09-06', 20, homework)
    const bonus = mk('Bonus', '2026-09-07', 5, quiz, { extraCredit: true })
    b.score(student, a1, { kind: 'scored', value: 8 })
    b.score(student, a2, { kind: 'scored', value: 15 })
    b.score(student, bonus, { kind: 'scored', value: 3 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind).toBe('grade')
    if (g.kind !== 'grade') return
    expect(g.earned).toBe(26)
    expect(g.possible).toBe(30)
    expect(g.percent).toBeCloseTo(26 / 30)
    expect(g.roundedPercent).toBe(86.7)
    expect(g.letter).toBe('B')
    expect(g.extraCreditEarned).toBe(3)
  })

  // Left out by default, and counted as a zero for a class that says so.
  it('leaves missing work out by default and can count it as zero instead', () => {
    const { b, quiz, section, student, mk } = setup()
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('Quiz 2', '2026-09-12', 10, quiz)
    b.score(student, a1, { kind: 'scored', value: 10 })
    b.score(student, a2, { kind: 'missing' })
    const left = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(left.kind === 'grade' && left.percent).toBe(1)

    const counted = setup({ missingTreatment: { kind: 'zero' } })
    const f1 = counted.mk('Quiz 1', '2026-09-05', 10, counted.quiz)
    const f2 = counted.mk('Quiz 2', '2026-09-12', 10, counted.quiz)
    counted.b.score(counted.student, f1, { kind: 'scored', value: 10 })
    counted.b.score(counted.student, f2, { kind: 'missing' })
    const g = courseGrade(counted.b.build(), {
      studentId: counted.student.id,
      sectionId: counted.section.id,
    })
    expect(g.kind === 'grade' && g.percent).toBe(0.5)
  })

  it('reports no evidence when nothing is graded, excused, or in the term', () => {
    const { b, quiz, section, student, mk, q2 } = setup()
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    mk('Quiz 2, never graded', '2026-09-12', 10, quiz)
    b.score(student, a1, { kind: 'excused' })
    const gb = b.build()
    expect(courseGrade(gb, { studentId: student.id, sectionId: section.id })).toEqual({
      kind: 'noEvidence',
    })
    expect(
      courseGrade(gb, {
        studentId: student.id,
        sectionId: section.id,
        range: { start: q2.startDate, end: q2.endDate },
      }),
    ).toEqual({ kind: 'noEvidence' })
  })

  it('leaves out work due before the student joined', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 4)
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const math = b.subject('Math', '#2a78d6')
    const quiz = b.category('Quiz')
    const student = b.student('Late', 'Joiner')
    b.enroll(section, [student], { [student.id]: calendarDate('2026-09-10') })
    const early = b.assignment({
      section,
      term: q1,
      subject: math,
      title: 'Early',
      dueDate: '2026-09-05',
      points: 10,
      category: quiz,
      standards: [],
    })
    const later = b.assignment({
      section,
      term: q1,
      subject: math,
      title: 'Later',
      dueDate: '2026-09-15',
      points: 10,
      category: quiz,
      standards: [],
    })
    b.score(student, early, { kind: 'missing' })
    b.score(student, later, { kind: 'scored', value: 9 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBe(0.9)
  })
})

describe('courseGrade in weighted categories mode', () => {
  it('combines category percents by weight and renormalizes over non-empty categories', () => {
    const { b, quiz, homework, section, student, mk } = setup({
      mode: { kind: 'weightedCategories' },
    })
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('HW 1', '2026-09-06', 20, homework)
    b.score(student, a1, { kind: 'scored', value: 9 }) // 90% at weight 75
    b.score(student, a2, { kind: 'scored', value: 10 }) // 50% at weight 25
    // Project (weight 50) has no work and must not cap the grade.
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind).toBe('grade')
    if (g.kind !== 'grade') return
    expect(g.percent).toBeCloseTo(0.9 * 0.75 + 0.5 * 0.25)
    expect(g.byCategory.map((c) => c.name)).toEqual(['Homework', 'Quiz'])
  })

  it('drops the lowest scores in a category, including missing zeros', () => {
    // Counted as a zero on purpose: this is about which score is dropped, and a paper
    // left out of the grade is not a score to drop.
    const { b, quiz, section, student, mk } = setup(
      { mode: { kind: 'weightedCategories' }, missingTreatment: { kind: 'zero' } },
      { quizDrop: 1 },
    )
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('Quiz 2', '2026-09-12', 10, quiz)
    const a3 = mk('Quiz 3', '2026-09-19', 10, quiz)
    b.score(student, a1, { kind: 'scored', value: 10 })
    b.score(student, a2, { kind: 'scored', value: 8 })
    b.score(student, a3, { kind: 'missing' })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind).toBe('grade')
    if (g.kind !== 'grade') return
    expect(g.percent).toBeCloseTo(0.9)
    expect(g.byCategory[0]?.dropped).toBe(1)
  })

  it('never drops the only score in a category', () => {
    const { b, quiz, section, student, mk } = setup(
      { mode: { kind: 'weightedCategories' } },
      { quizDrop: 2 },
    )
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    b.score(student, a1, { kind: 'scored', value: 7 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.7)
  })

  it('narrows to a subject and a term', () => {
    const { b, quiz, section, student, mk, q2 } = setup()
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('Quiz 2', '2026-11-05', 10, quiz, { term: q2 })
    b.score(student, a1, { kind: 'scored', value: 6 })
    b.score(student, a2, { kind: 'scored', value: 10 })
    const gb = b.build()
    expect(
      courseGrade(gb, { studentId: student.id, sectionId: section.id }).kind === 'grade' &&
        courseGrade(gb, { studentId: student.id, sectionId: section.id }),
    ).toMatchObject({ percent: 0.8 })
    expect(
      courseGrade(gb, {
        studentId: student.id,
        sectionId: section.id,
        range: { start: q2.startDate, end: q2.endDate },
      }),
    ).toMatchObject({ percent: 1 })
  })
})

// A category with no weight, beside ones that have one.
//
// One added from the assignment panel arrives this way. It used to count as 1, which beside
// 25, 75 and 50 is next to nothing: the numbers below are chosen so that reading it as 1
// gives 89%, and reading it as the average of the others gives 74%.
describe('courseGrade with a category that has no weight', () => {
  it('counts it as the average of the weights that are set', () => {
    const { b, quiz, section, student, mk } = setup({ mode: { kind: 'weightedCategories' } })
    const labs = b.category('Labs')
    const a1 = mk('Quiz 1', '2026-09-05', 10, quiz)
    const a2 = mk('Lab 1', '2026-09-06', 10, labs)
    b.score(student, a1, { kind: 'scored', value: 9 }) // 90% at weight 75
    b.score(student, a2, { kind: 'scored', value: 5 }) // 50% at (25 + 75 + 50) / 3 = 50
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind).toBe('grade')
    if (g.kind !== 'grade') return
    expect(g.percent).toBeCloseTo((0.9 * 75 + 0.5 * 50) / 125)
    expect(g.byCategory.find((c) => c.name === 'Labs')?.weight).toBe(50)
  })

  it('counts every category equally where none has a weight', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 4, { mode: { kind: 'weightedCategories' } })
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const math = b.subject('Math', '#2a78d6')
    const quiz = b.category('Quiz')
    const labs = b.category('Labs')
    const student = b.student('Ana', 'Lee')
    b.enroll(section, [student])
    const mk = (title: string, points: number, category: typeof quiz) =>
      b.assignment({
        section,
        term: q1,
        subject: math,
        title,
        dueDate: '2026-09-05',
        points,
        category,
        standards: [],
      })
    // Unequal points, so equal shares and total points give different answers: 70% by
    // share, and 29 out of 50 by points.
    b.score(student, mk('Quiz 1', 10, quiz), { kind: 'scored', value: 9 })
    b.score(student, mk('Lab 1', 40, labs), { kind: 'scored', value: 20 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.7)
  })

  it('still counts a weight of zero as nothing, which is not the same as no weight', () => {
    const { b, quiz, section, student, mk } = setup({ mode: { kind: 'weightedCategories' } })
    const practice = b.category('Practice', { weight: 0 })
    b.score(student, mk('Quiz 1', '2026-09-05', 10, quiz), { kind: 'scored', value: 9 })
    b.score(student, mk('Warm-up', '2026-09-06', 10, practice), { kind: 'scored', value: 1 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(0.9)
  })

  it('leaves total points alone', () => {
    const { b, quiz, section, student, mk } = setup()
    const labs = b.category('Labs')
    b.score(student, mk('Quiz 1', '2026-09-05', 10, quiz), { kind: 'scored', value: 9 })
    b.score(student, mk('Lab 1', '2026-09-06', 30, labs), { kind: 'scored', value: 15 })
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.percent).toBeCloseTo(24 / 40)
  })
})

describe('courseGrade with a late penalty', () => {
  // The deduction lands once, in normalizeScore, so the grade is worked out from what the
  // work counts for rather than from what was typed.
  it('counts late work at what it is worth after the deduction', () => {
    const docking = setup({ latePenalty: { kind: 'points', amount: 5 } })
    const a1 = docking.mk('Quiz 1', '2026-09-05', 20, docking.quiz)
    const a2 = docking.mk('Quiz 2', '2026-09-12', 20, docking.quiz)
    docking.b.score(docking.student, a1, { kind: 'scored', value: 18 }, true)
    docking.b.score(docking.student, a2, { kind: 'scored', value: 18 })
    const g = courseGrade(docking.b.build(), {
      studentId: docking.student.id,
      sectionId: docking.section.id,
    })
    // 13 out of 20 for the late one, 18 out of 20 for the one that arrived on time.
    expect(g.kind === 'grade' && g.earned).toBe(31)
    expect(g.kind === 'grade' && g.possible).toBe(40)
  })

  it('leaves the same score alone when the class docks nothing', () => {
    const { b, quiz, section, student, mk } = setup()
    const a1 = mk('Quiz 1', '2026-09-05', 20, quiz)
    b.score(student, a1, { kind: 'scored', value: 18 }, true)
    const g = courseGrade(b.build(), { studentId: student.id, sectionId: section.id })
    expect(g.kind === 'grade' && g.earned).toBe(18)
  })
})
