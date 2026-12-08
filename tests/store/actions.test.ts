import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { scoredAcrossCopies, scoredOn, scoresLostBy } from '@/domain/copies'
import { calendarDate, instant } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import type { SectionId } from '@/domain/ids'
import { scoreKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Assignment, Gradebook } from '@/domain/schema'
import { ALL_PARTS, extractClass } from '@/domain/transfer'
import { actions } from '@/store'
import type { NewAssignment } from '@/store/actions'

const at = instant('2026-10-20T09:00:00.000Z')

function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

const gb0 = buildElementaryGradebook()
const student = Object.values(gb0.students)[0]
const assignment = Object.values(gb0.assignments)[0]
const section = Object.values(gb0.sections)[0]
if (student === undefined || assignment === undefined || section === undefined)
  throw new Error('fixture changed')

describe('score actions', () => {
  it('sets, changes, and clears a score, keeping late and comment across changes', () => {
    const key = scoreKey(student.id, assignment.id)
    let gb = apply(gb0, (d) => {
      actions.applyScoreInput(
        d,
        student.id,
        assignment.id,
        { kind: 'set', status: { kind: 'scored', value: 7 } },
        at,
      )
    })
    expect(gb.scores[key]?.status).toEqual({ kind: 'scored', value: 7 })
    gb = apply(gb, (d) => {
      actions.setLate(d, student.id, assignment.id, true, at)
      actions.setScoreComment(d, student.id, assignment.id, 'redo allowed', at)
    })
    gb = apply(gb, (d) => {
      actions.applyScoreInput(
        d,
        student.id,
        assignment.id,
        { kind: 'set', status: { kind: 'missing' } },
        at,
      )
    })
    expect(gb.scores[key]).toMatchObject({
      status: { kind: 'missing' },
      late: true,
      comment: 'redo allowed',
    })
    gb = apply(gb, (d) => {
      actions.applyScoreInput(d, student.id, assignment.id, { kind: 'clear' }, at)
    })
    expect(gb.scores[key]).toBeUndefined()
  })

  it('marking late on an ungraded cell records it as missing and late', () => {
    const cleared = apply(gb0, (d) => {
      actions.applyScoreInput(d, student.id, assignment.id, { kind: 'clear' }, at)
    })
    const gb = apply(cleared, (d) => {
      actions.setLate(d, student.id, assignment.id, true, at)
    })
    expect(gb.scores[scoreKey(student.id, assignment.id)]).toMatchObject({
      status: { kind: 'missing' },
      late: true,
    })
  })
})

describe('assignment actions', () => {
  it('removing an assignment removes its scores', () => {
    const gb = apply(gb0, (d) => {
      actions.removeAssignment(d, assignment.id, at)
    })
    expect(gb.assignments[assignment.id]).toBeUndefined()
    expect(Object.values(gb.scores).some((s) => s.assignmentId === assignment.id)).toBe(false)
  })
})

describe('one assignment in several classes', () => {
  const sec = buildSecondaryGradebook()
  const [p3, p5] = Object.values(sec.sections)
  if (p3 === undefined || p5 === undefined) throw new Error('fixture changed')
  const source = Object.values(sec.assignments).find((a) => a.sectionId === p3.id)
  if (source === undefined) throw new Error('fixture changed')

  const draft = (): NewAssignment => ({
    sectionId: p3.id,
    subjectId: source.subjectId,
    title: 'Unit 4 quiz',
    dueDate: calendarDate('2026-10-21'),
    scoreType: { kind: 'points', total: 20 },
    categoryId: source.categoryId,
    standardIds: [...source.standardIds],
    countsTowardGrade: true,
    extraCredit: false,
  })

  const added = (gb: Gradebook): Assignment[] =>
    Object.values(gb.assignments).filter((a) => a.title === 'Unit 4 quiz')

  it('gives each class its own subject, category and standards', () => {
    const gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const copies = added(gb)
    expect(copies).toHaveLength(2)
    const inP5 = copies.find((a) => a.sectionId === p5.id)
    expect(inP5).toBeDefined()
    // Same words, different rows: P5's own subject and category, never P3's.
    expect(gb.subjects[inP5?.subjectId ?? source.subjectId]?.sectionId).toBe(p5.id)
    expect(gb.categories[inP5?.categoryId ?? source.categoryId]?.sectionId).toBe(p5.id)
    expect(gb.subjects[inP5?.subjectId ?? source.subjectId]?.name).toBe(
      gb.subjects[source.subjectId]?.name,
    )
    for (const standardId of inP5?.standardIds ?? [])
      expect(gb.standards[standardId]?.sectionId).toBe(p5.id)
    expect(inP5?.standardIds).toHaveLength(source.standardIds.length)
    // One group, shared, owned by neither.
    expect(copies[0]?.copyGroupId).toBeDefined()
    expect(new Set(copies.map((a) => a.copyGroupId)).size).toBe(1)
  })

  it('stays out of a class that has no category by that name, and then needs no group', () => {
    // P5 with no categories at all, and so nothing already graded under one.
    const bare: Gradebook = {
      ...sec,
      categories: Object.fromEntries(
        Object.entries(sec.categories).filter(([, c]) => c.sectionId !== p5.id),
      ),
      assignments: Object.fromEntries(
        Object.entries(sec.assignments).filter(([, a]) => a.sectionId !== p5.id),
      ),
      scores: Object.fromEntries(
        Object.entries(sec.scores).filter(
          ([, s]) => sec.assignments[s.assignmentId]?.sectionId !== p5.id,
        ),
      ),
    }
    const gb = apply(bare, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const copies = added(gb)
    expect(copies).toHaveLength(1)
    expect(copies[0]?.sectionId).toBe(p3.id)
    expect(copies[0]?.copyGroupId).toBeUndefined()
  })

  // The names have to agree, even where a class teaches one subject and there was no name to
  // get wrong.
  //
  // That case used to be the exception: a class with a single subject took the work whatever
  // its subject was called. What it hid is that the work then sits under a name the teacher
  // never chose -- in the grid, and in the report card that counts it -- with nothing on
  // either screen saying what it was called where it came from. Being told the class does not
  // teach Math is a fact that can be acted on in one rename.
  it('refuses a class whose only subject goes by another name', () => {
    const renamed: Gradebook = {
      ...sec,
      subjects: Object.fromEntries(
        Object.entries(sec.subjects).map(([id, s]) => [
          id,
          s.sectionId === p5.id ? { ...s, name: 'Mathematics' } : s,
        ]),
      ),
    }
    const gb = apply(renamed, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    // Kept in the class that was asked for it, and not carried into the one that calls its
    // subject something else.
    expect(added(gb)).toHaveLength(1)
    expect(added(gb)[0]?.sectionId).toBe(p3.id)
    // And nothing was renamed or invented in the class that was refused.
    const theirs = Object.values(gb.subjects).filter((s) => s.sectionId === p5.id)
    expect(theirs.map((s) => s.name)).toEqual(['Mathematics'])
  })

  // The drift a teacher's categories actually pick up. They start out the same in every
  // class and then one gets renamed.
  const categoryDrift = (rename: (name: string) => string): Gradebook => ({
    ...sec,
    categories: Object.fromEntries(
      Object.entries(sec.categories).map(([id, c]) => [
        id,
        c.sectionId === p5.id ? { ...c, name: rename(c.name) } : c,
      ]),
    ),
  })

  it.each([
    ['shouted, with spaces', (name: string) => ` ${name.toUpperCase()} `],
    ['pluralized', (name: string) => (name === 'Quiz' ? 'Quizzes' : `${name}s`)],
  ])('finds the category when the other class wrote it %s', (_how, rename) => {
    const gb = apply(categoryDrift(rename), (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const inP5 = added(gb).find((a) => a.sectionId === p5.id)
    expect(added(gb)).toHaveLength(2)
    expect(gb.categories[inP5?.categoryId ?? source.categoryId]?.sectionId).toBe(p5.id)
  })

  // A category typed into the panel while the work was being set. No other class can have
  // it yet, so the classes ticked beside it are given it rather than left out.
  describe('with a category added from the panel', () => {
    const withLabs = () => {
      let labs: ReturnType<typeof actions.findOrCreateCategory>
      const gb = apply(sec, (d) => {
        labs = actions.findOrCreateCategory(d, p3.id, 'Labs', at)
      })
      if (labs === undefined) throw new Error('no category was made')
      return { gb, labs }
    }

    it('adds it with no weight', () => {
      const { gb, labs } = withLabs()
      expect(gb.categories[labs]).toMatchObject({ sectionId: p3.id, name: 'Labs' })
      expect(gb.categories[labs]).not.toHaveProperty('weight')
    })

    it('finds the one the class already has rather than adding a second', () => {
      const name = sec.categories[source.categoryId]?.name ?? ''
      let found: ReturnType<typeof actions.findOrCreateCategory>
      const gb = apply(sec, (d) => {
        found = actions.findOrCreateCategory(d, p3.id, ` ${name.toUpperCase()}s `, at)
      })
      expect(found).toBe(source.categoryId)
      expect(Object.keys(gb.categories)).toHaveLength(Object.keys(sec.categories).length)
    })

    it('gives the other class the category too', () => {
      const { gb: before, labs } = withLabs()
      const gb = apply(before, (d) => {
        actions.addAssignmentToClasses(d, { ...draft(), categoryId: labs }, [p3.id, p5.id], at, {
          newCategory: true,
        })
      })
      const inP5 = added(gb).find((a) => a.sectionId === p5.id)
      expect(added(gb)).toHaveLength(2)
      const theirs = inP5 === undefined ? undefined : gb.categories[inP5.categoryId]
      expect(theirs).toMatchObject({ sectionId: p5.id, name: 'Labs' })
      expect(theirs).not.toHaveProperty('weight')
    })

    it('leaves the other class out when the category is not a new one', () => {
      // The same save without saying the category is new: the rule every other category
      // keeps, which is that a class is not given a category it did not have.
      const { gb: before, labs } = withLabs()
      const gb = apply(before, (d) => {
        actions.addAssignmentToClasses(d, { ...draft(), categoryId: labs }, [p3.id, p5.id], at)
      })
      expect(added(gb).map((a) => a.sectionId)).toEqual([p3.id])
      expect(Object.values(gb.categories).filter((c) => c.name === 'Labs')).toHaveLength(1)
    })

    it('gives it to a class ticked on a later save', () => {
      const { gb: before, labs } = withLabs()
      const one = apply(before, (d) => {
        actions.addAssignmentToClasses(d, { ...draft(), categoryId: labs }, [p3.id], at)
      })
      const mine = added(one)[0]
      if (mine === undefined) throw new Error('nothing was added')
      const gb = apply(one, (d) => {
        actions.setAssignmentClasses(
          d,
          mine.id,
          { ...draft(), categoryId: labs },
          [p3.id, p5.id],
          at,
          { newCategory: true },
        )
      })
      const inP5 = added(gb).find((a) => a.sectionId === p5.id)
      expect(gb.categories[inP5?.categoryId ?? labs]).toMatchObject({
        sectionId: p5.id,
        name: 'Labs',
      })
    })
  })

  it('still refuses a class whose categories are something else entirely', () => {
    const gb = apply(
      categoryDrift(() => 'Coursework'),
      (d) => {
        actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
      },
    )
    expect(added(gb)).toHaveLength(1)
    expect(added(gb)[0]?.sectionId).toBe(p3.id)
  })

  it('an edit reaches every class, and a class ticked later joins the group', () => {
    let gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id], at)
    })
    const alone = added(gb)[0]
    if (alone === undefined) throw new Error('nothing added')
    expect(alone.copyGroupId).toBeUndefined()

    gb = apply(gb, (d) => {
      actions.setAssignmentClasses(
        d,
        alone.id,
        { ...draft(), title: 'Unit 4 quiz', scoreType: { kind: 'points', total: 25 } },
        [p3.id, p5.id],
        at,
      )
    })
    const copies = added(gb)
    expect(copies).toHaveLength(2)
    expect(copies.every((a) => a.scoreType.kind === 'points' && a.scoreType.total === 25)).toBe(
      true,
    )
    expect(new Set(copies.map((a) => a.copyGroupId)).size).toBe(1)
    expect(copies[0]?.copyGroupId).toBeDefined()
  })

  it('unticking a class takes that copy and its scores, and leaves the other alone', () => {
    let gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const inP5 = added(gb).find((a) => a.sectionId === p5.id)
    const inP3 = added(gb).find((a) => a.sectionId === p3.id)
    if (inP5 === undefined || inP3 === undefined) throw new Error('nothing added')
    const scored = Object.values(gb.enrollments).find((e) => e.sectionId === p5.id)
    if (scored === undefined) throw new Error('fixture changed')

    gb = apply(gb, (d) => {
      actions.applyScoreInput(
        d,
        scored.studentId,
        inP5.id,
        { kind: 'set', status: { kind: 'scored', value: 18 } },
        at,
      )
    })
    expect(Object.values(gb.scores).filter((s) => s.assignmentId === inP5.id)).toHaveLength(1)

    gb = apply(gb, (d) => {
      actions.setAssignmentClasses(d, inP3.id, draft(), [p3.id], at)
    })
    expect(gb.assignments[inP5.id]).toBeUndefined()
    expect(Object.values(gb.scores).some((s) => s.assignmentId === inP5.id)).toBe(false)
    expect(gb.assignments[inP3.id]).toBeDefined()
    // Alone again, so there is no group left to be in.
    expect(gb.assignments[inP3.id]?.copyGroupId).toBeUndefined()
  })

  it('will not hang a comment on a cell that has no mark', () => {
    // There is nowhere to put one. A comment lives on the score row, and the only
    // statuses a row can have are scored, missing and excused -- so making a row to hold
    // a comment would have to claim one of those, and missing goes through
    // normalizeMissing and moves the child's grade. Losing the comment was the old
    // answer and writing a wrong grade would be a worse one, so the menu item that led
    // here is disabled instead and this states what the action itself does.
    const gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id], at)
    })
    const assignment = added(gb)[0]
    const enrolled = Object.values(gb.enrollments).find((e) => e.sectionId === p3.id)
    if (assignment === undefined || enrolled === undefined) throw new Error('fixture changed')
    const key = scoreKey(enrolled.studentId, assignment.id)
    expect(gb.scores[key]).toBeUndefined()

    const after = apply(gb, (d) => {
      actions.setScoreComment(d, enrolled.studentId, assignment.id, 'spoke to mum', at)
    })

    // No row invented, and in particular no 'missing' standing in for one.
    expect(after.scores[key]).toBeUndefined()
  })

  it('counts the marks a change of scoring would touch across every class', () => {
    // The warning before a rescore asked the open copy how many marks it had, while the
    // rescore itself runs over every copy in the group. Opening the quiz from the class
    // that has not been marked yet showed no warning and emptied the other class's column.
    let gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const inP5 = added(gb).find((a) => a.sectionId === p5.id)
    const inP3 = added(gb).find((a) => a.sectionId === p3.id)
    if (inP5 === undefined || inP3 === undefined) throw new Error('nothing added')

    const scored = Object.values(gb.enrollments).find((e) => e.sectionId === p5.id)
    if (scored === undefined) throw new Error('fixture changed')
    gb = apply(gb, (d) => {
      actions.applyScoreInput(
        d,
        scored.studentId,
        inP5.id,
        { kind: 'set', status: { kind: 'scored', value: 18 } },
        at,
      )
    })

    // Nothing marked in the class the teacher has open, and a mark in the other one.
    expect(scoredOn(gb, inP3.id)).toBe(0)
    expect(scoredAcrossCopies(gb, inP3)).toBe(1)
  })

  it('deleting one copy leaves the other, and says what it is about to erase', () => {
    let gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    const inP5 = added(gb).find((a) => a.sectionId === p5.id)
    const inP3 = added(gb).find((a) => a.sectionId === p3.id)
    if (inP5 === undefined || inP3 === undefined) throw new Error('nothing added')

    const loss = scoresLostBy(gb, inP3, [p3.id])
    expect(loss).toHaveLength(1)
    expect(loss[0]?.sectionId).toBe(p5.id)
    expect(loss[0]?.className).toBe(p5.name)
    expect(loss[0]?.records).toBe(0)
    expect(scoresLostBy(gb, inP3, [p3.id, p5.id])).toHaveLength(0)

    gb = apply(gb, (d) => {
      actions.removeAssignment(d, inP5.id, at)
    })
    expect(gb.assignments[inP3.id]).toBeDefined()
    expect(gb.assignments[inP3.id]?.copyGroupId).toBeUndefined()
  })

  it('deleting a class leaves no group of one behind', () => {
    let gb = apply(sec, (d) => {
      actions.addAssignmentToClasses(d, draft(), [p3.id, p5.id], at)
    })
    gb = apply(gb, (d) => {
      actions.removeSection(d, p5.id, at)
    })
    const copies = added(gb)
    expect(copies).toHaveLength(1)
    expect(copies[0]?.copyGroupId).toBeUndefined()
  })
})

describe('a class grade level', () => {
  it('can be left out when a class is added', () => {
    let id: SectionId | undefined
    const gb = apply(gb0, (d) => {
      id = actions.addSection(d, { name: 'Study hall' }, at)
    })
    if (id === undefined) throw new Error('no class added')
    expect('gradeLevel' in (gb.sections[id] ?? {})).toBe(false)
  })

  it('can be cleared, and set again', () => {
    expect(section.gradeLevel).toBeDefined()
    const cleared = apply(gb0, (d) => {
      actions.setGradeLevel(d, section.id, undefined, at)
    })
    expect('gradeLevel' in (cleared.sections[section.id] ?? {})).toBe(false)

    const set = apply(cleared, (d) => {
      actions.setGradeLevel(d, section.id, 'K', at)
    })
    expect(set.sections[section.id]?.gradeLevel).toBe('K')
  })
})

describe('roster actions', () => {
  it('removes a student entirely when they are in no other section', () => {
    const gb = apply(gb0, (d) => {
      actions.removeStudentFromSection(d, section.id, student.id, at)
    })
    expect(gb.students[student.id]).toBeUndefined()
    expect(Object.values(gb.enrollments).some((e) => e.studentId === student.id)).toBe(false)
    expect(Object.values(gb.scores).some((s) => s.studentId === student.id)).toBe(false)
  })

  it('keeps a student who is still in another section', () => {
    const sec = buildSecondaryGradebook()
    const [p3, p5] = Object.values(sec.sections)
    const shared = Object.values(sec.students)[0]
    if (p3 === undefined || p5 === undefined || shared === undefined)
      throw new Error('fixture changed')
    const gb = apply(sec, (d) => {
      actions.enrollStudent(d, p5.id, shared.id, at)
      actions.removeStudentFromSection(d, p3.id, shared.id, at)
    })
    expect(gb.students[shared.id]).toBeDefined()
    expect(Object.values(gb.enrollments).filter((e) => e.studentId === shared.id)).toHaveLength(1)
  })

  it('removing a section removes its students, assignments, and scores', () => {
    const gb = apply(gb0, (d) => {
      actions.removeSection(d, section.id, at)
    })
    // What went is this class and everything only it held. The teacher's other class is
    // still there, which is why these are read per class rather than as totals.
    expect(Object.values(gb.sections).map((s) => s.id)).not.toContain(section.id)
    expect(Object.values(gb.assignments).filter((a) => a.sectionId === section.id)).toEqual([])
    expect(Object.values(gb.enrollments).filter((e) => e.sectionId === section.id)).toEqual([])
    // And the children it held go with it: a student belongs to the gradebook, so one is
    // taken away when the last class naming them goes.
    expect(Object.keys(gb.students)).toHaveLength(18)
  })
})

describe('standard actions', () => {
  it('removing a standard re-parents what was under it and untags assignments', () => {
    const nbt = Object.values(gb0.standards).find((s) => s.code === '4.NBT')
    const nbt5 = Object.values(gb0.standards).find((s) => s.code === '4.NBT.B.5')
    if (nbt === undefined || nbt5 === undefined) throw new Error('fixture changed')
    const gb = apply(gb0, (d) => {
      actions.removeStandard(d, nbt.id, at)
    })
    expect(gb.standards[nbt5.id]?.parentStandardId).toBeUndefined()
    const gb2 = apply(gb, (d) => {
      actions.removeStandard(d, nbt5.id, at)
    })
    expect(Object.values(gb2.assignments).some((a) => a.standardIds.includes(nbt5.id))).toBe(false)
  })

  // Nothing points at a grading period by id, so one holding work still goes and the work
  // stays where it is, outside every period until one covers its dates again.
  it('removes a grading period that holds work, and keeps the work', () => {
    const q1 = Object.values(gb0.terms)[0]
    if (q1 === undefined) throw new Error('fixture changed')
    const before = Object.keys(gb0.assignments).length
    expect(actions.termUseCount(gb0, q1.id)).toBeGreaterThan(0)
    const gb = apply(gb0, (d) => {
      actions.removeTerm(d, q1.id, at)
    })
    expect(gb.terms[q1.id]).toBeUndefined()
    expect(Object.keys(gb.assignments)).toHaveLength(before)
  })

  it('removing a subject takes its standards, assignments, and scores with it', () => {
    const math = Object.values(gb0.subjects).find((s) => s.name === 'Math')
    if (math === undefined) throw new Error('fixture changed')
    const doomed = Object.values(gb0.assignments).filter((a) => a.subjectId === math.id)
    expect(doomed.length).toBeGreaterThan(0)
    const gb = apply(gb0, (d) => {
      actions.removeSubject(d, math.id, at)
    })
    expect(gb.subjects[math.id]).toBeUndefined()
    expect(Object.values(gb.standards).some((x) => x.subjectId === math.id)).toBe(false)
    expect(Object.values(gb.assignments).some((a) => a.subjectId === math.id)).toBe(false)
    const ids = new Set(doomed.map((a) => a.id))
    expect(Object.values(gb.scores).some((x) => ids.has(x.assignmentId))).toBe(false)
  })
})

describe('report cards follow what they report on', () => {
  const student = Object.values(gb0.students)[0]
  // The report covering the first grading period, which the fixtures make alongside it.
  const term = Object.values(gb0.reports)[0]
  const subject = Object.values(gb0.subjects).find((x) => x.name === 'Math')
  if (student === undefined || term === undefined || subject === undefined)
    throw new Error('fixture changed')

  const withCard = apply(gb0, (d) => {
    actions.setReportCardSubject(d, student.id, term.id, subject.id, { comment: 'Good work.' }, at)
  })

  it('drops the entry when its subject is removed', () => {
    const gb = apply(withCard, (d) => {
      actions.removeSubject(d, subject.id, at)
    })
    for (const card of Object.values(gb.reportCards))
      for (const entry of card.subjects) expect(gb.subjects[entry.subjectId]).toBeDefined()
    expect(parseGradebook(gb).isOk()).toBe(true)
  })

  it('drops the entry when the whole class is removed', () => {
    const sectionId = Object.values(gb0.sections)[0]?.id
    if (sectionId === undefined) throw new Error('fixture changed')
    const gb = apply(withCard, (d) => {
      actions.removeSection(d, sectionId, at)
    })
    for (const card of Object.values(gb.reportCards))
      for (const entry of card.subjects) expect(gb.subjects[entry.subjectId]).toBeDefined()
    expect(parseGradebook(gb).isOk()).toBe(true)
  })
})

describe('duplicateSection', () => {
  const source = Object.values(gb0.sections)[0]
  if (source === undefined) throw new Error('fixture changed')
  const countIn = (gb: Gradebook, sectionId: string) => ({
    students: Object.values(gb.enrollments).filter((e) => e.sectionId === sectionId).length,
    assignments: Object.values(gb.assignments).filter((a) => a.sectionId === sectionId).length,
    scores: Object.values(gb.scores).filter(
      (x) => gb.assignments[x.assignmentId]?.sectionId === sectionId,
    ).length,
  })

  it('copies the roster and the work without the scores', () => {
    let created: string | undefined
    const gb = apply(gb0, (d) => {
      created = actions.duplicateSection(
        d,
        source.id,
        {
          name: 'Room 15',
          subjects: true,
          standards: true,
          categories: true,
          grading: true,
          assignments: true,
          benchmarks: true,
          behaviors: true,
          contactMethods: true,
          schedule: true,
          lists: true,
          students: true,
        },
        at,
      )
    })
    if (created === undefined) throw new Error('nothing created')
    const before = countIn(gb0, source.id)
    const after = countIn(gb, created)
    expect(gb.sections[created]?.name).toBe('Room 15')
    expect(after.students).toBe(before.students)
    expect(after.assignments).toBe(before.assignments)
    expect(after.scores).toBe(0)
    // The original is untouched.
    expect(countIn(gb, source.id)).toEqual(before)
  })

  // Two classes or one course taught twice, which is the teacher's answer rather than the
  // app's. Off is what Duplicate has always meant.
  describe('keeping the copy in step', () => {
    const duplicate = (gb: Gradebook, link: { assignments: boolean; benchmarks: boolean }) => {
      let created: SectionId | undefined
      const next = apply(gb, (d) => {
        created = actions.duplicateSection(
          d,
          source.id,
          { name: 'Period 3', link, ...ALL_PARTS },
          at,
        )
      })
      if (created === undefined) throw new Error('nothing created')
      return { gb: next, created }
    }

    it('leaves the copies in no group when it was not asked for', () => {
      const { gb, created } = duplicate(gb0, { assignments: false, benchmarks: false })
      const copies = Object.values(gb.assignments).filter((a) => a.sectionId === created)
      expect(copies.length).toBeGreaterThan(0)
      for (const copy of copies) expect(copy.copyGroupId).toBeUndefined()
    })

    it('puts each copy in its original group, and an edit then reaches both', () => {
      const { gb: duplicated, created } = duplicate(gb0, { assignments: true, benchmarks: true })
      const original = Object.values(duplicated.assignments).find(
        (a) => a.sectionId === source.id && a.copyGroupId !== undefined,
      )
      if (original === undefined) throw new Error('nothing linked')
      const copy = Object.values(duplicated.assignments).find(
        (a) => a.sectionId === created && a.copyGroupId === original.copyGroupId,
      )
      expect(copy).toBeDefined()

      const gb = apply(duplicated, (d) => {
        const now = d.assignments[original.id]
        if (now === undefined) throw new Error('nothing to edit')
        actions.setAssignmentClasses(
          d,
          original.id,
          {
            sectionId: now.sectionId,
            subjectId: now.subjectId,
            title: 'Renamed once',
            dueDate: now.dueDate,
            scoreType: now.scoreType,
            categoryId: now.categoryId,
            standardIds: [...now.standardIds],
            countsTowardGrade: now.countsTowardGrade,
            extraCredit: now.extraCredit,
          },
          [source.id, created],
          at,
        )
      })
      expect(gb.assignments[original.id]?.title).toBe('Renamed once')
      expect(copy === undefined ? undefined : gb.assignments[copy.id]?.title).toBe('Renamed once')
    })

    // A template is opened next year, or beside a class that was never in this gradebook,
    // so there is nothing for it to be in step with.
    it('carries no group through a bundle written out and read back', () => {
      const bundle = extractClass(gb0, source.id, ALL_PARTS, at)
      if (bundle === undefined) throw new Error('nothing to extract')
      let created: SectionId | undefined
      const gb = apply(gb0, (d) => {
        created = actions.addSectionFromBundle(d, bundle, { name: 'From a file', ...ALL_PARTS }, at)
      })
      const copies = Object.values(gb.assignments).filter((a) => a.sectionId === created)
      expect(copies.length).toBeGreaterThan(0)
      for (const copy of copies) expect(copy.copyGroupId).toBeUndefined()
    })
  })

  it('never copies the scores, and nothing but the class when nothing was asked for', () => {
    let withScores: string | undefined
    let bare: string | undefined
    const gb = apply(gb0, (d) => {
      withScores = actions.duplicateSection(
        d,
        source.id,
        {
          name: 'With scores',
          subjects: true,
          standards: true,
          categories: true,
          grading: true,
          assignments: true,
          benchmarks: true,
          behaviors: true,
          contactMethods: true,
          schedule: true,
          lists: true,
          students: true,
        },
        at,
      )
      bare = actions.duplicateSection(
        d,
        source.id,
        {
          name: 'Empty',
          subjects: false,
          standards: false,
          categories: false,
          grading: false,
          assignments: false,
          benchmarks: false,
          behaviors: false,
          contactMethods: false,
          schedule: false,
          lists: false,
          students: false,
        },
        at,
      )
    })
    if (withScores === undefined || bare === undefined) throw new Error('nothing created')
    // The roster and the work came; the marks against them did not.
    expect(countIn(gb, withScores).students).toBe(countIn(gb0, source.id).students)
    expect(countIn(gb, withScores).scores).toBe(0)
    expect(countIn(gb, bare)).toEqual({ students: 0, assignments: 0, scores: 0 })
  })
})

describe('report card actions', () => {
  const q1 = Object.values(gb0.reports)[0]
  const math = Object.values(gb0.subjects).find((s) => s.name === 'Math')
  if (q1 === undefined || math === undefined) throw new Error('fixture changed')

  it('records a grade and comment, then finalizes and reopens', () => {
    let gb = apply(gb0, (d) => {
      actions.setReportCardSubject(
        d,
        student.id,
        q1.id,
        math.id,
        { assignedGrade: 'A-', comment: 'Great quarter.' },
        at,
      )
    })
    const card = Object.values(gb.reportCards)[0]
    expect(card?.subjects[0]).toMatchObject({
      subjectId: math.id,
      assignedGrade: 'A-',
      comment: 'Great quarter.',
    })

    gb = apply(gb, (d) => {
      actions.finalizeReportCard(
        d,
        student.id,
        q1.id,
        [{ subjectId: math.id, computed: { grade: null, standards: [] } }],
        at,
      )
    })
    expect(Object.values(gb.reportCards)[0]?.finalizedAt).toBe(at)

    // Finalized cards ignore edits.
    gb = apply(gb, (d) => {
      actions.setReportCardSubject(d, student.id, q1.id, math.id, { assignedGrade: 'B' }, at)
    })
    expect(Object.values(gb.reportCards)[0]?.subjects[0]?.assignedGrade).toBe('A-')

    gb = apply(gb, (d) => {
      actions.reopenReportCard(d, student.id, q1.id, at)
    })
    expect(Object.values(gb.reportCards)[0]?.finalizedAt).toBeUndefined()
    expect(Object.values(gb.reportCards)[0]?.subjects[0]?.computed).toBeUndefined()
  })
})

// The grades grid draws its columns in the teacher's own order now, so the number behind
// that order has to mean something: within one class, and left alone in every other.
describe('arranging the grades columns', () => {
  const work = (gb: Gradebook, sectionId: SectionId): string[] =>
    Object.values(gb.assignments)
      .filter((a) => a.sectionId === sectionId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((a) => a.id)

  it('writes the order it is given, within the one class', () => {
    const ours = work(gb0, section.id)
    expect(ours.length).toBeGreaterThan(2)
    const moved = [ours[1], ours[0], ...ours.slice(2)].filter((id) => id !== undefined)

    const after = apply(gb0, (d) => {
      actions.reorderAssignments(d, section.id, moved as Assignment['id'][], at)
    })
    expect(work(after, section.id)).toEqual(moved)
  })

  it('leaves another class where it was', () => {
    const other = Object.values(gb0.sections).find((s) => s.id !== section.id)
    if (other === undefined) throw new Error('the fixture has two classes')
    const before = work(gb0, other.id)
    const ours = work(gb0, section.id)
    const moved = [ours[1], ours[0], ...ours.slice(2)].filter((id) => id !== undefined)

    const after = apply(gb0, (d) => {
      actions.reorderAssignments(d, section.id, moved as Assignment['id'][], at)
    })
    expect(work(after, other.id)).toEqual(before)
  })

  // New work lands at the end of its own class rather than somewhere in the middle of it,
  // which is what a count over every class at once used to give.
  it('puts new work last in its class', () => {
    const before = work(gb0, section.id)
    const template = gb0.assignments[before[0] ?? '']
    if (template === undefined) throw new Error('the class has work')
    const after = apply(gb0, (d) => {
      actions.addAssignment(
        d,
        {
          sectionId: template.sectionId,
          subjectId: template.subjectId,
          categoryId: template.categoryId,
          title: 'A late make-up quiz',
          dueDate: template.dueDate,
          scoreType: template.scoreType,
          standardIds: [],
          extraCredit: false,
          countsTowardGrade: true,
        },
        at,
      )
    })
    const now = work(after, section.id)
    expect(now).toHaveLength(before.length + 1)
    expect(after.assignments[now[now.length - 1] ?? '']?.title).toBe('A late make-up quiz')
  })
})
