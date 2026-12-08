import { describe, expect, it } from 'vitest'

import {
  aggregateSeries,
  classTrend,
  standardRollup,
  studentTrend,
  workByStandard,
} from '@/domain/compute'
import { GradebookBuilder } from '@/domain/fixtures'
import type { GradingPolicy } from '@/domain/schema'

describe('aggregateSeries', () => {
  it('is the running average of the scores in view', () => {
    expect(aggregateSeries([0.5, 1.0, 0.75])).toEqual([0.5, 0.75, 0.75])
  })

  it('returns nothing for nothing', () => {
    expect(aggregateSeries([])).toEqual([])
  })
})

function setup(policyOverrides: Partial<GradingPolicy> = {}) {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 4, policyOverrides)
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const math = b.subject('Math', '#2a78d6')
  const quiz = b.category('Quiz')
  const std = b.standard(math, 'M.1', 'Standard one')
  const other = b.standard(math, 'M.2', 'Standard two')
  const student = b.student('Ana', 'Lee')
  b.enroll(section, [student])
  const mk = (title: string, due: string, points: number, standards = [std], extraCredit = false) =>
    b.assignment({
      section,
      term: q1,
      subject: math,
      title,
      dueDate: due,
      points,
      category: quiz,
      standards,
      extraCredit,
    })
  return { b, section, math, student, std, other, mk }
}

describe('standardRollup', () => {
  it('orders by due date and averages the work', () => {
    const { b, student, std, mk } = setup()
    const late = mk('Later', '2026-09-20', 10)
    const early = mk('Earlier', '2026-09-10', 4)
    b.score(student, late, { kind: 'scored', value: 10 })
    b.score(student, early, { kind: 'scored', value: 2 })
    const r = standardRollup(b.build(), { studentId: student.id, standardId: std.id })
    expect(r.kind).toBe('rollup')
    if (r.kind !== 'rollup') return
    expect(r.contributing.map((c) => c.title)).toEqual(['Earlier', 'Later'])
    expect(r.contributing.map((c) => c.percent)).toEqual([0.5, 1])
    expect(r.percent).toBeCloseTo(0.75)
    expect(r.level?.label).toBe('Proficient')
    expect(r.n).toBe(2)
  })

  it('counts each assignment once as a fraction regardless of size', () => {
    const { b, student, std, mk } = setup()
    const big = mk('Big', '2026-09-10', 100)
    const small = mk('Small', '2026-09-11', 2)
    b.score(student, big, { kind: 'scored', value: 100 })
    b.score(student, small, { kind: 'scored', value: 0 })
    const r = standardRollup(b.build(), { studentId: student.id, standardId: std.id })
    expect(r.kind === 'rollup' && r.percent).toBe(0.5)
  })

  // A level reads the class's one Missing work setting, the same one the course grade
  // reads: a class that counts a missing paper as a zero counts it as a zero here too.
  it('counts missing work as the policy says, as the course grade does', () => {
    const { b, student, std, mk } = setup()
    const a1 = mk('One', '2026-09-10', 10)
    const a2 = mk('Two', '2026-09-11', 10)
    b.score(student, a1, { kind: 'scored', value: 10 })
    b.score(student, a2, { kind: 'missing' })
    expect(standardRollup(b.build(), { studentId: student.id, standardId: std.id })).toMatchObject({
      percent: 1,
      n: 1,
    })

    const z = setup({ missingTreatment: { kind: 'zero' } })
    const z1 = z.mk('One', '2026-09-10', 10)
    const z2 = z.mk('Two', '2026-09-11', 10)
    z.b.score(z.student, z1, { kind: 'scored', value: 10 })
    z.b.score(z.student, z2, { kind: 'missing' })
    expect(
      standardRollup(z.b.build(), { studentId: z.student.id, standardId: z.std.id }),
    ).toMatchObject({ percent: 0.5, n: 2 })
  })

  it('ignores extra credit, other standards, and excused work', () => {
    const { b, student, std, other, mk } = setup()
    const a1 = mk('One', '2026-09-10', 10)
    const bonus = mk('Bonus', '2026-09-11', 10, [std], true)
    const elsewhere = mk('Other', '2026-09-12', 10, [other])
    const excused = mk('Excused', '2026-09-13', 10)
    b.score(student, a1, { kind: 'scored', value: 8 })
    b.score(student, bonus, { kind: 'scored', value: 10 })
    b.score(student, elsewhere, { kind: 'scored', value: 10 })
    b.score(student, excused, { kind: 'excused' })
    expect(standardRollup(b.build(), { studentId: student.id, standardId: std.id })).toMatchObject({
      percent: 0.8,
      n: 1,
    })
  })

  it('reports no evidence rather than zero', () => {
    const { b, student, std, mk } = setup()
    mk('Ungraded', '2026-09-10', 10)
    expect(standardRollup(b.build(), { studentId: student.id, standardId: std.id })).toEqual({
      kind: 'noEvidence',
    })
  })

  // Rollups read the same normalized percents the course grade does, so a class that docks
  // late work docks it here too.
  it('rolls up what late work counts for', () => {
    const { b, student, std, mk } = setup({ latePenalty: { kind: 'percent', amount: 50 } })
    const a = mk('Quiz 1', '2026-09-10', 10)
    b.score(student, a, { kind: 'scored', value: 10 }, true)
    expect(standardRollup(b.build(), { studentId: student.id, standardId: std.id })).toMatchObject({
      kind: 'rollup',
      percent: 0.5,
    })
  })
})

// Work tagged with a standard counts for everything above it. The level of a standard that
// holds others is the average of the whole branch, each piece of work once.
describe('a standard that holds others', () => {
  function nested() {
    const s = setup()
    const { math } = s
    const domain = s.b.standard(math, 'D', 'Domain')
    const cluster = s.b.standard(math, 'D.A', 'Cluster', domain)
    const first = s.b.standard(math, 'D.A.1', 'First', cluster)
    const second = s.b.standard(math, 'D.A.2', 'Second', cluster)
    const elsewhere = s.b.standard(math, 'D.B', 'Another cluster', domain)
    return { ...s, domain, cluster, first, second, elsewhere }
  }
  const percentOf = (r: ReturnType<typeof standardRollup>) =>
    r.kind === 'rollup' ? r.percent : undefined
  const titlesOf = (r: ReturnType<typeof standardRollup>) =>
    r.kind === 'rollup' ? r.contributing.map((c) => c.title) : []

  it('has the average of the work tagged under it, with none tagged on it', () => {
    const { b, student, cluster, first, second, mk } = nested()
    b.score(student, mk('On the first', '2026-09-10', 10, [first]), { kind: 'scored', value: 10 })
    b.score(student, mk('On the second', '2026-09-12', 10, [second]), { kind: 'scored', value: 5 })
    const gb = b.build()
    const r = standardRollup(gb, { studentId: student.id, standardId: cluster.id })
    expect(titlesOf(r)).toEqual(['On the first', 'On the second'])
    expect(percentOf(r)).toBeCloseTo(0.75)
  })

  it('reaches work three levels down', () => {
    const { b, student, domain, first, elsewhere, mk } = nested()
    b.score(student, mk('Deep', '2026-09-10', 10, [first]), { kind: 'scored', value: 4 })
    b.score(student, mk('Beside', '2026-09-12', 10, [elsewhere]), { kind: 'scored', value: 8 })
    const gb = b.build()
    const r = standardRollup(gb, { studentId: student.id, standardId: domain.id })
    expect(titlesOf(r)).toEqual(['Deep', 'Beside'])
    expect(percentOf(r)).toBeCloseTo(0.6)
  })

  it('counts work tagged on it and on what it holds', () => {
    const { b, student, cluster, first, mk } = nested()
    b.score(student, mk('On the cluster', '2026-09-10', 10, [cluster]), {
      kind: 'scored',
      value: 10,
    })
    b.score(student, mk('On the first', '2026-09-12', 10, [first]), { kind: 'scored', value: 0 })
    const r = standardRollup(b.build(), { studentId: student.id, standardId: cluster.id })
    expect(percentOf(r)).toBeCloseTo(0.5)
  })

  // The case that goes wrong if each standard's work is gathered and the lists joined.
  it('counts one piece of work once, however many of its tags sit under it', () => {
    const { b, section, student, cluster, first, second, mk } = nested()
    b.score(student, mk('Both', '2026-09-10', 10, [first, second]), { kind: 'scored', value: 10 })
    b.score(student, mk('Parent too', '2026-09-11', 10, [cluster, first]), {
      kind: 'scored',
      value: 10,
    })
    b.score(student, mk('One', '2026-09-12', 10, [second]), { kind: 'scored', value: 1 })
    const gb = b.build()
    const r = standardRollup(gb, { studentId: student.id, standardId: cluster.id })
    expect(r.kind === 'rollup' ? r.n : 0).toBe(3)
    expect(percentOf(r)).toBeCloseTo(0.7)
    // The same answer through the index a caller builds once for the whole class.
    const filed = workByStandard(gb, section.id)
    expect(filed.get(cluster.id)?.map((a) => a.title)).toEqual(['Both', 'Parent too', 'One'])
    const viaIndex = standardRollup(gb, {
      studentId: student.id,
      standardId: cluster.id,
      candidates: filed.get(cluster.id) ?? [],
    })
    expect(viaIndex).toEqual(r)
  })

  it('leaves a standard out of what is tagged beside it or above it', () => {
    const { b, student, cluster, first, second, mk } = nested()
    b.score(student, mk('Mine', '2026-09-10', 10, [first]), { kind: 'scored', value: 10 })
    b.score(student, mk('My sibling', '2026-09-11', 10, [second]), { kind: 'scored', value: 0 })
    b.score(student, mk('My parent', '2026-09-12', 10, [cluster]), { kind: 'scored', value: 0 })
    const r = standardRollup(b.build(), { studentId: student.id, standardId: first.id })
    expect(titlesOf(r)).toEqual(['Mine'])
    expect(percentOf(r)).toBe(1)
  })

  it('draws the class line for the whole branch', () => {
    const { b, section, student, cluster, first, second, mk } = nested()
    b.score(student, mk('On the first', '2026-09-10', 10, [first]), { kind: 'scored', value: 10 })
    b.score(student, mk('On the second', '2026-09-12', 10, [second]), { kind: 'scored', value: 5 })
    b.score(student, mk('Unrelated', '2026-09-13', 10), { kind: 'scored', value: 5 })
    const gb = b.build()
    expect(
      classTrend(gb, { sectionId: section.id, standardId: cluster.id }).map((p) => p.title),
    ).toEqual(['On the first', 'On the second'])
    expect(
      studentTrend(gb, { studentId: student.id, standardId: cluster.id }).map((p) => p.value),
    ).toEqual([1, 0.75])
  })
})
