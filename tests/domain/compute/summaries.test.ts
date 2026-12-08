import { describe, expect, it } from 'vitest'

import {
  assignmentSummary,
  classTrend,
  reportCardSummary,
  snapshotSubject,
  studentTrend,
} from '@/domain/compute'
import {
  GradebookBuilder,
  buildElementaryGradebook,
  buildSecondaryGradebook,
} from '@/domain/fixtures'
import { SubjectSnapshot } from '@/domain/schema'

const gb = buildElementaryGradebook()
const byTitle = (title: string) => {
  const a = Object.values(gb.assignments).find((x) => x.title === title)
  if (a === undefined) throw new Error(`fixture changed: ${title}`)
  return a
}
const avery = Object.values(gb.students).find((s) => s.firstName === 'Avery')
const room14 = Object.values(gb.sections)[0]
// The report covering Quarter 1, which the fixtures make alongside the period itself. A
// card is about a report now rather than about a grading period.
const q1 = Object.values(gb.reports).find((r) => r.name === 'Quarter 1')
if (avery === undefined || room14 === undefined || q1 === undefined)
  throw new Error('fixture changed')

describe('assignmentSummary', () => {
  it('counts every enrolled student exactly once', () => {
    const s = assignmentSummary(gb, byTitle('Unit 1 math test').id)
    if (s === undefined) throw new Error('no summary')
    expect(s.enrolled).toBe(24)
    expect(s.scored + s.missing + s.excused + s.notGraded).toBe(24)
    expect(s.distribution.reduce((n, b) => n + b.count, 0)).toBe(s.scored)
    expect(s.mean).toBeGreaterThan(0)
    expect(s.mean).toBeLessThanOrEqual(1)
    expect(s.meanEarned).toBeLessThanOrEqual(40)
  })

  it('reports the partly graded assignment as mostly not graded', () => {
    const s = assignmentSummary(gb, byTitle('Multiplication set C').id)
    if (s === undefined) throw new Error('no summary')
    expect(s.notGraded).toBe(16)
  })

  // The class average sits directly under the column it averages, so it has to count what
  // those cells count. It reads raw values rather than going through normalizeScore, which
  // is exactly why this is worth asserting.
  it('averages what late work counts for, and still counts it as late', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 4, { latePenalty: { kind: 'points', amount: 4 } })
    const term = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const math = b.subject('Math', '#2a78d6')
    const quiz = b.category('Quiz')
    const ana = b.student('Ana', 'Lee')
    const ben = b.student('Ben', 'Ray')
    b.enroll(section, [ana, ben])
    const a = b.assignment({
      section,
      term,
      subject: math,
      title: 'Quiz 1',
      dueDate: '2026-09-10',
      points: 20,
      category: quiz,
      standards: [],
    })
    b.score(ana, a, { kind: 'scored', value: 20 }, true)
    b.score(ben, a, { kind: 'scored', value: 20 })
    const s = assignmentSummary(b.build(), a.id)
    if (s === undefined) throw new Error('no summary')
    // 16 and 20 out of 20, so 18 on average rather than the 20 both of them typed.
    expect(s.meanEarned).toBe(18)
    expect(s.mean).toBeCloseTo(0.9)
    expect(s.late).toBe(1)
  })

  // A column where one child sat a shorter version. The average percent still means
  // something; an average in points does not, so the column stops offering one.
  it('averages a paper marked out of its own total against that total', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 4)
    const term = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const math = b.subject('Math', '#2a78d6')
    const quiz = b.category('Quiz')
    const ana = b.student('Ana', 'Lee')
    const ben = b.student('Ben', 'Ray')
    b.enroll(section, [ana, ben])
    const a = b.assignment({
      section,
      term,
      subject: math,
      title: 'Quiz 1',
      dueDate: '2026-09-10',
      points: 10,
      category: quiz,
      standards: [],
    })
    // Eight out of ten and four out of five: both four fifths, so the class average is
    // four fifths and not the six points that averaging 8 and 4 would give.
    b.score(ana, a, { kind: 'scored', value: 8 })
    b.score(ben, a, { kind: 'scored', value: 4, outOf: 5 })
    const s = assignmentSummary(b.build(), a.id)
    if (s === undefined) throw new Error('no summary')

    expect(s.mean).toBeCloseTo(0.8)
    expect(s.meanEarned).toBeUndefined()
    // Both land in the same band, which the bare numbers would not have done.
    expect(s.distribution.find((bin) => bin.min === 0.8)?.count).toBe(2)
  })
})

describe('trends', () => {
  it('class trend is in due-date order and only includes graded work', () => {
    const math = Object.values(gb.subjects).find((s) => s.name === 'Math')
    if (math === undefined) throw new Error('fixture changed')
    const points = classTrend(gb, { sectionId: room14.id, subjectId: math.id })
    expect(points.length).toBeGreaterThan(3)
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1]
      const cur = points[i]
      if (prev !== undefined && cur !== undefined) expect(prev.dueDate <= cur.dueDate).toBe(true)
    }
  })

  it('student trend is the running level for one standard', () => {
    const nbt5 = Object.values(gb.standards).find((s) => s.code === '4.NBT.B.5')
    if (nbt5 === undefined) throw new Error('fixture changed')
    const points = studentTrend(gb, { studentId: avery.id, standardId: nbt5.id })
    expect(points.length).toBeGreaterThan(1)
    for (const p of points) {
      expect(p.value).toBeGreaterThanOrEqual(0)
      expect(p.value).toBeLessThanOrEqual(1)
    }
  })
})

describe('reportCardSummary', () => {
  it('covers every subject with work in the term and snapshots validate', () => {
    const rc = reportCardSummary(gb, avery.id, q1.id)
    expect(rc.subjects.map((s) => s.subject.name)).toEqual([
      'Math',
      'Reading',
      'Writing',
      'Science',
    ])
    const math = rc.subjects[0]
    if (math === undefined) throw new Error('no math')
    expect(math.grade.kind).toBe('grade')
    expect(
      math.standards
        .filter((s) => s.standard.parentStandardId !== undefined)
        .map((s) => s.standard.code),
    ).toEqual(['4.NBT.A.1', '4.NBT.B.5', '4.OA.A.3', '4.NF.A.1'])
    for (const subject of rc.subjects) {
      expect(SubjectSnapshot.safeParse(snapshotSubject(subject)).success).toBe(true)
    }
  })

  // A standard that holds others is a line on the card like any other, with the level of
  // everything under it, and it is frozen with the rest when the card is settled.
  it('gives a standard that holds others the level of what is under it', () => {
    const rc = reportCardSummary(gb, avery.id, q1.id)
    const math = rc.subjects[0]
    if (math === undefined) throw new Error('no math')
    const row = (code: string) => {
      const found = math.standards.find((s) => s.standard.code === code)
      if (found === undefined) throw new Error(`no row for ${code}`)
      return found
    }
    const parent = row('4.NBT').rollup
    const one = row('4.NBT.A.1').rollup
    const five = row('4.NBT.B.5').rollup
    if (parent.kind !== 'rollup' || one.kind !== 'rollup' || five.kind !== 'rollup')
      throw new Error('the fixture has work on both')
    const under = new Set([...one.contributing, ...five.contributing].map((c) => c.assignmentId))
    expect(new Set(parent.contributing.map((c) => c.assignmentId))).toEqual(under)
    expect(parent.n).toBe(under.size)

    const frozen = snapshotSubject(math).standards.find(
      (s) => s.standardId === row('4.NBT').standard.id,
    )
    expect(frozen?.percent).toBeCloseTo(parent.percent)
    expect(frozen?.evidenceCount).toBe(parent.n)
  })

  it('handles a student in a section with a different policy', () => {
    const sec = buildSecondaryGradebook()
    const student = Object.values(sec.students)[0]
    const report = Object.values(sec.reports)[0]
    if (student === undefined || report === undefined) throw new Error('fixture changed')
    const rc = reportCardSummary(sec, student.id, report.id)
    expect(rc.subjects).toHaveLength(1)
    expect(rc.subjects[0]?.grade.kind).toBe('grade')
  })
})

// A grade above full marks, on the copy a parent keeps.
//
// The snapshot held the percent down to 1, so a class with extra credit, or a scale with a
// band above 100, showed one grade in the draft and a lower one the moment the card was
// settled. Settling a card must not change what it says.
describe('a finalized card with a grade over full marks', () => {
  it('keeps the percent rather than flattening it to a hundred', () => {
    const rc = reportCardSummary(gb, avery.id, q1.id)
    const math = rc.subjects[0]
    if (math?.grade.kind !== 'grade') throw new Error('no math grade')

    // 104%: what a paper marked eleven out of ten leaves on a subject.
    const over = { ...math, grade: { ...math.grade, percent: 1.04 } }
    const snapshot = snapshotSubject(over)
    expect(snapshot.grade?.percent).toBe(1.04)
    // And it is still a shape the schema will store, which is the other half of the change.
    expect(SubjectSnapshot.safeParse(snapshot).success).toBe(true)
  })

  it('still refuses a percent below nothing', () => {
    const rc = reportCardSummary(gb, avery.id, q1.id)
    const math = rc.subjects[0]
    if (math?.grade.kind !== 'grade') throw new Error('no math grade')
    const under = { ...math, grade: { ...math.grade, percent: -0.2 } }
    expect(snapshotSubject(under).grade?.percent).toBe(0)
  })
})
