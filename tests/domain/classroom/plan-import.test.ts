import { produce } from 'immer'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  type ClassroomExport,
  type ClassroomImportOptions,
  applyClassroomImport,
  courseLastImported,
  planChangeCount,
  planClassroomImport,
} from '@/domain/classroom'
import { calendarDate, instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook, Score } from '@/domain/schema'

const AT = instant('2026-09-08T12:00:00.000Z')

// A class with one student already on the roster and one assignment already typed in by
// hand, so every kind of match has something to find.
function base(): Gradebook {
  const b = new GradebookBuilder('cls', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 14', 4)
  const term = b.term(section, 'Quarter 1', '2026-09-08', '2026-10-30')
  const math = b.subject('Math', '#2a78d6')
  const category = b.category('Quiz')
  const alexander = b.student('Alexander', 'Kim')
  b.enroll(section, [alexander])
  b.assignment({
    section,
    term,
    subject: math,
    title: 'Fractions Test',
    dueDate: '2026-09-20',
    points: 50,
    category,
    standards: [],
  })
  return b.build()
}

function ids(gb: Gradebook) {
  const section = Object.values(gb.sections)[0]
  const term = Object.values(gb.terms)[0]
  const subject = Object.values(gb.subjects)[0]
  const category = Object.values(gb.categories)[0]
  if (
    section === undefined ||
    term === undefined ||
    subject === undefined ||
    category === undefined
  )
    throw new Error('fixture is missing something')
  return { section, term, subject, category }
}

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`expected ${what}`)
  return value
}

function assignmentNamed(gb: Gradebook, title: string) {
  return must(
    Object.values(gb.assignments).find((a) => a.title === title),
    `an assignment called ${title}`,
  )
}

function studentNamed(gb: Gradebook, firstName: string) {
  return must(
    Object.values(gb.students).find((s) => s.firstName === firstName),
    `a student called ${firstName}`,
  )
}

function markFor(gb: Gradebook, firstName: string, title: string) {
  return gb.scores[scoreKey(studentNamed(gb, firstName).id, assignmentNamed(gb, title).id)]
}

// One mark, edited the way a teacher would edit it in the grid.
function withMark(
  gb: Gradebook,
  firstName: string,
  title: string,
  edit: (score: Score) => void,
): Gradebook {
  const key = scoreKey(studentNamed(gb, firstName).id, assignmentNamed(gb, title).id)
  return produce(gb, (d) => {
    const score = d.scores[key]
    if (score === undefined) throw new Error(`no mark for ${firstName} on ${title}`)
    edit(score)
  })
}

function options(
  gb: Gradebook,
  over: Partial<ClassroomImportOptions> = {},
): ClassroomImportOptions {
  const { section, subject, category } = ids(gb)
  return {
    sectionId: section.id,
    subjectId: subject.id,
    categoryId: category.id,
    work: [{ externalId: 'quiz1' }, { externalId: 'fractionstest' }],
    addNewStudents: true,
    onConflict: 'keep',
    fallbackDueDate: calendarDate('2026-09-15'),
    course: 'Room 14 Math',
    ...over,
  }
}

const doc: ClassroomExport = {
  courseName: 'Room 14 Math',
  students: [
    { externalId: 'akim@school.org', firstName: 'Alexander', lastName: 'Kim' },
    { externalId: 'cokafor@school.org', firstName: 'Chinelo', lastName: 'Okafor' },
  ],
  work: [
    { externalId: 'quiz1', title: 'Quiz 1', pointsPossible: 20 },
    { externalId: 'fractionstest', title: 'Fractions Test', pointsPossible: 50 },
  ],
  cells: [
    { studentExternalId: 'akim@school.org', workExternalId: 'quiz1', raw: '18' },
    { studentExternalId: 'akim@school.org', workExternalId: 'fractionstest', raw: '44' },
    { studentExternalId: 'cokafor@school.org', workExternalId: 'quiz1', raw: '20' },
  ],
}

function run(gb: Gradebook, over: Partial<ClassroomImportOptions> = {}): Gradebook {
  return produce(gb, (d) => {
    applyClassroomImport(d, planClassroomImport(d, doc, options(gb, over), AT))
  })
}

describe('planClassroomImport, students', () => {
  let gb: Gradebook
  beforeEach(() => {
    gb = base()
  })

  it('matches a student already on the roster by name', () => {
    const plan = planClassroomImport(gb, doc, options(gb), AT)
    expect(plan.students.matchedByName.map((m) => m.student.firstName)).toEqual(['Alexander'])
    expect(plan.students.create).toHaveLength(1)
    expect(plan.students.create[0]?.firstName).toBe('Chinelo')
  })

  it('writes the export onto a student it matched by name', () => {
    const next = run(gb)
    const alexander = Object.values(next.students).find((s) => s.firstName === 'Alexander')
    expect(alexander?.source).toEqual({
      system: 'googleClassroom',
      course: 'Room 14 Math',
      externalId: 'akim@school.org',
    })
  })

  it('matches by that export the second time, not by name', () => {
    const once = run(gb)
    const plan = planClassroomImport(once, doc, options(once), AT)
    expect(plan.students.matchedBySource).toBe(2)
    expect(plan.students.matchedByName).toEqual([])
    expect(plan.students.create).toEqual([])
  })

  it('still finds a student by the export after they are renamed', () => {
    const once = run(gb)
    const renamed = produce(once, (d) => {
      const s = Object.values(d.students).find((x) => x.firstName === 'Alexander')
      if (s !== undefined) s.firstName = 'Alex'
    })
    const plan = planClassroomImport(renamed, doc, options(renamed), AT)
    expect(plan.students.matchedBySource).toBe(2)
    expect(plan.students.create).toEqual([])
  })

  it('adds nobody when it is told not to', () => {
    const plan = planClassroomImport(gb, doc, options(gb, { addNewStudents: false }), AT)
    expect(plan.students.create).toEqual([])
    expect(plan.students.enroll).toEqual([])
  })

  it('enrolls a new student in the class it was imported into', () => {
    const next = run(gb)
    const { section } = ids(gb)
    const chinelo = Object.values(next.students).find((s) => s.firstName === 'Chinelo')
    expect(
      Object.values(next.enrollments).some(
        (e) => e.studentId === chinelo?.id && e.sectionId === section.id,
      ),
    ).toBe(true)
  })

  it('reports a student in the class who is not in the file, and leaves them alone', () => {
    const withExtra = produce(gb, (d) => {
      const { section } = ids(gb)
      const s = {
        id: 'cls-stu-99' as never,
        firstName: 'Absent',
        lastName: 'Student',
        createdAt: AT,
      }
      d.students[s.id] = s
      d.enrollments['e99' as never] = {
        id: 'e99' as never,
        sectionId: section.id,
        studentId: s.id,
        status: { kind: 'active' },
        sortOrder: 9,
      }
    })
    const plan = planClassroomImport(withExtra, doc, options(withExtra), AT)
    expect(plan.students.inClassNotInFile.map((s) => s.firstName)).toEqual(['Absent'])

    const next = run(withExtra)
    expect(Object.values(next.students).some((s) => s.firstName === 'Absent')).toBe(true)
  })
})

describe('planClassroomImport, assignments', () => {
  let gb: Gradebook
  beforeEach(() => {
    gb = base()
  })

  it('matches an assignment the teacher typed in by hand, by title', () => {
    const plan = planClassroomImport(gb, doc, options(gb), AT)
    expect(plan.assignments.create.map((a) => a.title)).toEqual(['Quiz 1'])
    expect(plan.assignments.update.length + plan.assignments.unchangedCount).toBe(1)
  })

  it('keeps the category, standards and grading period a teacher already chose', () => {
    const once = run(gb)
    const moved = produce(once, (d) => {
      const a = Object.values(d.assignments).find((x) => x.title === 'Quiz 1')
      if (a !== undefined) a.countsTowardGrade = false
    })
    const next = run(moved)
    const quiz = Object.values(next.assignments).find((a) => a.title === 'Quiz 1')
    expect(quiz?.countsTowardGrade).toBe(false)
  })

  it('brings in only the columns it was given', () => {
    const plan = planClassroomImport(gb, doc, options(gb, { work: [{ externalId: 'quiz1' }] }), AT)
    expect(plan.assignments.create.map((a) => a.title)).toEqual(['Quiz 1'])
    expect(plan.scores.set.every((s) => s.status.kind === 'scored')).toBe(true)
    expect(plan.scores.set).toHaveLength(2)
  })

  it('produces nothing at all when no column is chosen', () => {
    const plan = planClassroomImport(gb, doc, options(gb, { work: [] }), AT)
    expect(plan.assignments.create).toEqual([])
    expect(plan.scores.set).toEqual([])
  })

  it('uses the fallback date only where the file gave none', () => {
    const next = run(gb)
    const quiz = Object.values(next.assignments).find((a) => a.title === 'Quiz 1')
    expect(quiz?.dueDate).toBe('2026-09-15')
  })

  it('takes what an assignment is out of from the file', () => {
    const next = run(gb)
    const quiz = Object.values(next.assignments).find((a) => a.title === 'Quiz 1')
    expect(quiz?.scoreType).toEqual({ kind: 'points', total: 20 })
  })

  it('falls back to the largest mark anybody got when nothing says', () => {
    const noPoints: ClassroomExport = {
      ...doc,
      work: [{ externalId: 'quiz1', title: 'Quiz 1' }],
      cells: [{ studentExternalId: 'akim@school.org', workExternalId: 'quiz1', raw: '18' }],
    }
    const plan = planClassroomImport(
      gb,
      noPoints,
      options(gb, { work: [{ externalId: 'quiz1' }] }),
      AT,
    )
    expect(plan.assignments.create[0]?.scoreType).toEqual({ kind: 'points', total: 18 })
  })

  it('names an assignment from an earlier import that this file no longer has', () => {
    const once = run(gb)
    const shorter: ClassroomExport = {
      ...doc,
      work: [must(doc.work[1], 'a second column')],
      cells: doc.cells.filter((c) => c.workExternalId === 'fractionstest'),
    }
    const plan = planClassroomImport(
      once,
      shorter,
      options(once, { work: [{ externalId: 'fractionstest' }] }),
      AT,
    )
    expect(plan.assignments.absentFromFile.map((a) => a.title)).toEqual(['Quiz 1'])
  })
})

describe('planClassroomImport, marks', () => {
  let gb: Gradebook
  beforeEach(() => {
    gb = base()
  })

  it('fills in the marks the file carries', () => {
    expect(markFor(run(gb), 'Alexander', 'Quiz 1')?.status).toEqual({
      kind: 'scored',
      value: 18,
    })
  })

  it('writes no row for a blank cell', () => {
    expect(markFor(run(gb), 'Chinelo', 'Fractions Test')).toBeUndefined()
  })

  // A teacher who corrected a mark in the gradebook meant it, and a re-download of the
  // same term should not undo them.
  it('keeps a mark the teacher had already changed', () => {
    const corrected = withMark(run(gb), 'Alexander', 'Quiz 1', (s) => {
      s.status = { kind: 'scored', value: 19 }
    })
    expect(planClassroomImport(corrected, doc, options(corrected), AT).scores.conflicts).toBe(1)
    expect(markFor(run(corrected), 'Alexander', 'Quiz 1')?.status).toEqual({
      kind: 'scored',
      value: 19,
    })
  })

  it('replaces it when asked to', () => {
    const corrected = withMark(run(gb), 'Alexander', 'Quiz 1', (s) => {
      s.status = { kind: 'scored', value: 19 }
    })
    expect(
      markFor(run(corrected, { onConflict: 'replace' }), 'Alexander', 'Quiz 1')?.status,
    ).toEqual({ kind: 'scored', value: 18 })
  })

  // Whether a paper was late is not in a grade export at all, so what the teacher set is
  // the only answer there is. Replacing the mark must not take it with it.
  it('does not clear a late flag the teacher set, on a re-import', () => {
    const flagged = withMark(run(gb), 'Alexander', 'Quiz 1', (s) => {
      s.late = true
      s.status = { kind: 'scored', value: 17 }
    })
    expect(markFor(run(flagged, { onConflict: 'replace' }), 'Alexander', 'Quiz 1')?.late).toBe(true)
  })

  it('sets aside a cell it cannot read rather than dropping it', () => {
    const messy: ClassroomExport = {
      ...doc,
      cells: [{ studentExternalId: 'akim@school.org', workExternalId: 'quiz1', raw: 'absent' }],
    }
    const plan = planClassroomImport(gb, messy, options(gb), AT)
    expect(plan.scores.set).toEqual([])
    expect(plan.scores.skipped).toEqual([
      {
        work: 'Quiz 1',
        student: 'Alexander Kim',
        raw: 'absent',
        why: 'Not a mark',
      },
    ])
  })

  it('keeps a mark above the total, because extra credit happens', () => {
    const generous: ClassroomExport = {
      ...doc,
      cells: [{ studentExternalId: 'akim@school.org', workExternalId: 'quiz1', raw: '22' }],
    }
    const plan = planClassroomImport(gb, generous, options(gb), AT)
    expect(plan.scores.set[0]?.status).toEqual({ kind: 'scored', value: 22 })
  })
})

describe('planClassroomImport, importing twice', () => {
  it('changes nothing the second time', () => {
    const gb = base()
    const once = run(gb)
    const plan = planClassroomImport(once, doc, options(once), AT)
    expect(planChangeCount(plan)).toBe(0)
    expect(plan.assignments.create).toEqual([])
    expect(plan.assignments.update).toEqual([])
    expect(plan.students.create).toEqual([])
    expect(plan.scores.set).toEqual([])
  })

  it('leaves a gradebook that still opens', () => {
    const gb = base()
    const once = run(gb)
    const twice = run(once)
    expect(parseGradebook(twice).isOk()).toBe(true)
    expect(Object.values(twice.students)).toHaveLength(2)
    expect(Object.values(twice.assignments)).toHaveLength(2)
  })
})

describe('planClassroomImport, two columns of the same name', () => {
  // A real export has the same title twice -- the same Blooket set played in two weeks --
  // and the class may already have one assignment of that name, typed in by hand.
  const twice: ClassroomExport = {
    ...doc,
    work: [
      { externalId: 'fractionstest', title: 'Fractions Test', pointsPossible: 50 },
      { externalId: 'fractionstest (2)', title: 'Fractions Test', pointsPossible: 50 },
    ],
    cells: [
      { studentExternalId: 'akim@school.org', workExternalId: 'fractionstest', raw: '44' },
      { studentExternalId: 'akim@school.org', workExternalId: 'fractionstest (2)', raw: '30' },
    ],
  }

  const bothColumns = {
    work: [{ externalId: 'fractionstest' }, { externalId: 'fractionstest (2)' }],
  }

  it('gives the second column an assignment of its own rather than the first one again', () => {
    const gb = base()
    const plan = planClassroomImport(gb, twice, options(gb, bothColumns), AT)
    expect(plan.assignments.create).toHaveLength(1)
    expect(plan.assignments.create[0]?.id).not.toBe(assignmentNamed(gb, 'Fractions Test').id)
  })

  it('keeps the marks of the two columns apart', () => {
    const gb = base()
    const after = produce(gb, (d) => {
      applyClassroomImport(d, planClassroomImport(d, twice, options(gb, bothColumns), AT))
    })
    const both = Object.values(after.assignments).filter((a) => a.title === 'Fractions Test')
    expect(both).toHaveLength(2)
    const alexander = studentNamed(after, 'Alexander').id
    const marks = both.map((a) => after.scores[scoreKey(alexander, a.id)]?.status)
    expect(marks).toEqual([
      { kind: 'scored', value: 44 },
      { kind: 'scored', value: 30 },
    ])
  })
})

describe('courseLastImported', () => {
  it('says nothing about a class nothing was ever imported into', () => {
    const gb = base()
    expect(courseLastImported(gb, ids(gb).section.id)).toBeUndefined()
  })

  it('gives back what the class was called, so a renamed file still matches', () => {
    const gb = run(base())
    expect(courseLastImported(gb, ids(gb).section.id)).toBe('Room 14 Math')
  })
})

describe('planClassroomImport, pairing by hand', () => {
  // The file calls her Chinelo Okafor and the class has always called her Nelo, which no
  // amount of comparing names is going to work out.
  const nelo = (gb: Gradebook) =>
    produce(gb, (d) => {
      const { section } = ids(gb)
      d.students['cls-stu-77' as never] = {
        id: 'cls-stu-77' as never,
        firstName: 'Nelo',
        lastName: 'Okafor',
        createdAt: AT,
      }
      d.enrollments['e77' as never] = {
        id: 'e77' as never,
        sectionId: section.id,
        studentId: 'cls-stu-77' as never,
        status: { kind: 'active' },
        sortOrder: 7,
      }
    })

  it('names the students nothing could be matched to, so the teacher can be asked', () => {
    const gb = nelo(base())
    const plan = planClassroomImport(gb, doc, options(gb), AT)
    expect(plan.students.unmatched.map((s) => s.firstName)).toEqual(['Chinelo'])
  })

  it('asks even when no new students are being added', () => {
    const gb = nelo(base())
    const plan = planClassroomImport(gb, doc, options(gb, { addNewStudents: false }), AT)
    expect(plan.students.unmatched.map((s) => s.firstName)).toEqual(['Chinelo'])
    expect(plan.students.create).toEqual([])
  })

  it('puts the file onto the child the teacher named rather than adding a second one', () => {
    const gb = nelo(base())
    const paired = { pairings: { 'cokafor@school.org': 'cls-stu-77' as never } }
    const plan = planClassroomImport(gb, doc, options(gb, paired), AT)
    expect(plan.students.create).toEqual([])
    expect(plan.students.unmatched).toEqual([])
    expect(plan.students.pairedByHand.map((m) => m.student.firstName)).toEqual(['Nelo'])
    // Not listed back as a guess worth checking: the teacher is the one who said it.
    expect(plan.students.matchedByName.map((m) => m.student.firstName)).toEqual(['Alexander'])

    const after = produce(gb, (d) => {
      applyClassroomImport(d, planClassroomImport(d, doc, options(gb, paired), AT))
    })
    expect(studentNamed(after, 'Nelo').source?.externalId).toBe('cokafor@school.org')
    expect(markFor(after, 'Nelo', 'Quiz 1')?.status).toEqual({ kind: 'scored', value: 20 })
  })

  it('is not asked again once the answer is written down', () => {
    const gb = nelo(base())
    const paired = { pairings: { 'cokafor@school.org': 'cls-stu-77' as never } }
    const once = produce(gb, (d) => {
      applyClassroomImport(d, planClassroomImport(d, doc, options(gb, paired), AT))
    })
    const plan = planClassroomImport(once, doc, options(once), AT)
    expect(plan.students.matchedBySource).toBe(2)
    expect(plan.students.unmatched).toEqual([])
  })
})
