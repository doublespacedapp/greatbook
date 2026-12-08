import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { calendarDate, instant } from '@/domain/dates'
import { actions } from '@/store'
import { createEmptyGradebook } from '@/domain/defaults'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { newId, scoreKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import { type EntityMapName, ENTITY_MAPS, Gradebook, Scale, Term } from '@/domain/schema'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

const at = instant('2026-09-01T00:00:00.000Z')

function firstIssueMessages(input: unknown): string[] {
  const result = parseGradebook(input)
  if (result.isOk()) throw new Error('expected parse to fail')
  return result.error.issues.map((i) => i.message)
}

describe('gradebook schema', () => {
  it('accepts the elementary fixture', () => {
    const gb = buildElementaryGradebook()
    const result = parseGradebook(gb)
    expect(result.isOk()).toBe(true)
    // Two classes: twenty-four children in Room 14 and eighteen in Room 12 Math, with
    // fourteen pieces of work in the first and six in the second.
    expect(Object.keys(gb.students)).toHaveLength(42)
    expect(Object.keys(gb.assignments)).toHaveLength(20)
  })

  it('accepts the secondary fixture', () => {
    const result = parseGradebook(buildSecondaryGradebook())
    expect(result.isOk()).toBe(true)
  })

  it('accepts an empty gradebook, which owns nothing yet', () => {
    const gb = createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
    expect(parseGradebook(gb).isOk()).toBe(true)
    // Grading periods, scales and categories all belong to a class, so an empty gradebook
    // has none of any of them. The periods were the exception until they belonged to a
    // class too.
    expect(Object.keys(gb.terms)).toHaveLength(0)
    expect(Object.keys(gb.scales)).toHaveLength(0)
    expect(Object.keys(gb.categories)).toHaveLength(0)
  })

  it('gives the first class its four quarters', () => {
    const gb = createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
    const next = produce(gb, (d) => {
      actions.addSection(d, { name: 'Room 1', gradeLevel: 4 }, at)
    })
    expect(parseGradebook(next).isOk()).toBe(true)
    expect(Object.values(next.terms).map((t) => t.name)).toEqual([
      'Quarter 1',
      'Quarter 2',
      'Quarter 3',
      'Quarter 4',
    ])
  })

  // The second class does not join the first: it starts from the same dates and goes its
  // own way, which is what lets a semester course sit beside a year-long one.
  it('gives a second class its own copy of the first class periods', () => {
    const gb = createEmptyGradebook({ startYear: 2026, teachingShape: 'manyClassesOneSubject' })
    const next = produce(gb, (d) => {
      actions.addSection(d, { name: 'Period 1', gradeLevel: 7 }, at)
      actions.addSection(d, { name: 'Period 2', gradeLevel: 7 }, at)
    })
    expect(parseGradebook(next).isOk()).toBe(true)
    expect(Object.keys(next.terms)).toHaveLength(8)
    expect(new Set(Object.values(next.terms).map((t) => t.sectionId)).size).toBe(2)
  })

  it('gives a new class its own categories and scales', () => {
    const gb = createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
    const next = produce(gb, (d) => {
      actions.addSection(d, { name: 'Room 1', gradeLevel: 4 }, gb.meta.createdAt)
    })
    const section = Object.values(next.sections)[0]
    if (section === undefined) throw new Error('no section')
    expect(
      Object.values(next.scales)
        .filter((x) => x.sectionId === section.id)
        .map((x) => x.kind)
        .sort(),
    ).toEqual(['letter', 'mastery'])
    expect(Object.values(next.categories).filter((c) => c.sectionId === section.id)).toHaveLength(5)
    expect(next.scales[section.gradingPolicy.letterScaleId ?? '']?.sectionId).toBe(section.id)
    expect(parseGradebook(next).isOk()).toBe(true)
  })

  it('round-trips through JSON without change', () => {
    const gb = buildElementaryGradebook()
    const back = parseGradebook(JSON.parse(JSON.stringify(gb)))
    expect(back.isOk()).toBe(true)
    expect(back._unsafeUnwrap()).toEqual(gb)
  })

  it('rejects the wrong schema version with a readable message', () => {
    const gb = { ...buildElementaryGradebook(), schemaVersion: 99 }
    const result = parseGradebook(gb)
    expect(result.isErr()).toBe(true)
    expect(result._unsafeUnwrapErr().summary()).toContain('schemaVersion')
  })

  it('rejects an assignment tagged with a standard from another subject', () => {
    const gb = buildElementaryGradebook()
    const reading = Object.values(gb.standards).find((s) => s.code === 'RL.4.1')
    const mathAssignment = Object.values(gb.assignments).find(
      (a) => a.title === 'Place value check',
    )
    if (reading === undefined || mathAssignment === undefined) throw new Error('fixture changed')
    mathAssignment.standardIds = [...mathAssignment.standardIds, reading.id]
    expect(firstIssueMessages(gb).join('\n')).toContain('belongs to a different subject')
  })

  it('rejects an enrollment for an unknown student', () => {
    const gb = buildElementaryGradebook()
    const enrollment = Object.values(gb.enrollments)[0]
    if (enrollment === undefined) throw new Error('fixture changed')
    enrollment.studentId = newId.student('nobody')
    expect(firstIssueMessages(gb).join('\n')).toContain('unknown student')
  })

  it('rejects a score whose key does not match its student and assignment', () => {
    const gb = buildElementaryGradebook()
    const score = Object.values(gb.scores)[0]
    if (score === undefined) throw new Error('fixture changed')
    const other = Object.values(gb.students).find((s) => s.id !== score.studentId)
    if (other === undefined) throw new Error('fixture changed')
    score.studentId = other.id
    expect(firstIssueMessages(gb).join('\n')).toContain('Score key does not match')
  })

  it('rejects a level score outside the scale', () => {
    const gb = buildElementaryGradebook()
    const assignment = Object.values(gb.assignments)[0]
    const student = Object.values(gb.students)[0]
    const scale = Object.values(gb.scales).find((s) => s.kind === 'mastery')
    if (assignment === undefined || student === undefined || scale === undefined)
      throw new Error('fixture changed')
    assignment.scoreType = { kind: 'masteryLevel', scaleId: scale.id }
    const key = scoreKey(student.id, assignment.id)
    gb.scores[key] = {
      key,
      studentId: student.id,
      assignmentId: assignment.id,
      status: { kind: 'scored', value: 4 },
      late: false,
      updatedAt: gb.meta.updatedAt,
    }
    expect(firstIssueMessages(gb).join('\n')).toContain('level index')
  })

  it('rejects a scale whose levels are not ascending', () => {
    const result = Scale.safeParse({
      id: newId.scale('x'),
      kind: 'letter',
      name: 'Bad',
      levels: [
        { label: 'A', minPercent: 0.9 },
        { label: 'B', minPercent: 0.8 },
      ],
    })
    expect(result.success).toBe(false)
  })

  it('rejects a term that ends before it starts', () => {
    const result = Term.safeParse({
      id: newId.term('x'),
      name: 'Backwards',
      startDate: calendarDate('2026-10-01'),
      endDate: calendarDate('2026-09-01'),
      sortOrder: 0,
    })
    expect(result.success).toBe(false)
  })

  it('exposes the same type through the schema and the parser', () => {
    const gb = buildSecondaryGradebook()
    const direct = Gradebook.safeParse(gb)
    expect(direct.success).toBe(true)
  })
})

describe('a row filed under a key that is not its id', () => {
  // Checked for every map that keys its rows by an id, driven from the list of maps rather
  // than from a list written in the check -- which is what the catch-all at the end of
  // checkReferences used to be, seven maps named by hand with nothing keeping that list
  // level with the schema.
  const keyedById = (gb: Gradebook): readonly EntityMapName[] =>
    ENTITY_MAPS.filter((map) =>
      Object.values(gb[map] as Record<string, Record<string, unknown>>).some(
        (row) => typeof row['id'] === 'string',
      ),
    )

  it('is refused, in every map that keys its rows by an id', () => {
    const base = aGradebookWithSomethingEverywhere()

    for (const map of keyedById(base)) {
      const rows = base[map] as Record<string, { id: string }>
      const id = Object.keys(rows)[0]
      if (id === undefined) throw new Error(`${map} has no rows`)
      const row = rows[id]
      if (row === undefined) throw new Error(`${map} has no row under ${id}`)
      const moved = {
        ...base,
        [map]: {
          ...Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id)),
          'filed-in-the-wrong-place': row,
        },
      }

      const result = parseGradebook(moved)
      expect(result.isErr(), `${map} accepted a row under the wrong key`).toBe(true)
    }
  })

  it('says which map the row is in, so a complaint can be placed', () => {
    // The path is read rather than printed: bringing two copies together resolves a
    // complaint to the row it is about, and an id with no map in front of it is a complaint
    // it cannot place.
    //
    // A comment template, because nothing in a gradebook points at one. A map with rows
    // pointing at it raises a reference complaint as well, which names the map on its own
    // and would have let the bare path pass unnoticed.
    const base = aGradebookWithSomethingEverywhere()
    const [id, row] = Object.entries(base.commentTemplates)[0] ?? []
    if (id === undefined || row === undefined) throw new Error('no comment templates')
    const moved = {
      ...base,
      commentTemplates: {
        ...Object.fromEntries(Object.entries(base.commentTemplates).filter(([key]) => key !== id)),
        'filed-in-the-wrong-place': row,
      },
    }

    const result = parseGradebook(moved)
    if (result.isOk()) throw new Error('expected parse to fail')
    expect(result.error.issues.map((issue) => issue.path)).toEqual([
      'commentTemplates.filed-in-the-wrong-place',
    ])
  })
})

describe('the list of entity maps', () => {
  // The compile-time check in gradebook.ts proves the written list matches the derived
  // type. It cannot prove the derived type matches the document, and the gap is real: a
  // map whose rows stopped carrying an id would drop out of the type, the list would no
  // longer be asked for it, and everything would still compile while anything walking the
  // document a map at a time quietly skipped it.
  //
  // So the four things that are not maps are named here instead, and checked against a new
  // gradebook rather than a fixture, because a fixture only holds what somebody thought to
  // put in it. Adding a map to the shape fails the check in gradebook.ts; adding a plain
  // value beside meta fails this one; and either way somebody decides which it is now
  // rather than finding out from a merge that quietly dropped a year of contact records.
  //
  // removals is the one that is a map of sorts and still not one of these. Its rows are
  // notes about rows that are gone rather than rows in their own right: nothing carries an
  // id, nothing points at one, and the things ENTITY_MAPS drives -- ordering, pruning,
  // asking the teacher which side to keep -- are all meaningless for a note. It is merged
  // by name in bring-together.ts instead, as a plain union, which is the decision this
  // check exists to make somebody take.
  const notMaps = ['schemaVersion', 'schoolYear', 'teachingShape', 'meta', 'removals']

  it('names every map a gradebook holds and nothing else', () => {
    const fresh = createEmptyGradebook({ startYear: 2026, teachingShape: 'manyClassesOneSubject' })

    expect([...ENTITY_MAPS].sort()).toEqual(
      Object.keys(fresh)
        .filter((key) => !notMaps.includes(key))
        .sort(),
    )
  })

  it('names only things a document keeps rows in', () => {
    const fresh = createEmptyGradebook({ startYear: 2026, teachingShape: 'manyClassesOneSubject' })

    for (const map of ENTITY_MAPS) {
      const rows: unknown = fresh[map]
      expect(rows, map).toBeTypeOf('object')
      expect(Array.isArray(rows), `${map} is a list, not a map keyed by id`).toBe(false)
    }
  })
})
