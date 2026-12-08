import { imports } from '@/copy'

import type { CalendarDate, Instant } from '../dates'
import {
  type AssignmentId,
  type CategoryId,
  type SectionId,
  type StudentId,
  type SubjectId,
  newId,
  scoreKey,
} from '../ids'
import { nextSortOrder } from '../order'
import type { Assignment, Enrollment, Gradebook, Score, ScoreType, Student } from '../schema'
import { sourceKey } from '../schema'
import type { ClassroomExport, ClassroomStudent, ClassroomWork } from './sheet'

// Turning a downloaded grade sheet into students, assignments and scores.
//
// Split the way the standards import next door is split, and for the same reason: plan
// works out everything that would change and touches nothing, so the dialog can show a
// teacher what is about to happen, and apply writes a plan into a draft. Nothing here
// reaches the store or the network, so all of it is testable with a plain object.
//
// The rule the whole thing is built around: an import adds and updates, and never
// removes. A student in the class who is not in the file is left alone, a blank cell
// changes nothing, and a column the teacher did not tick may as well not exist. A
// teacher who finds names or marks gone after pressing a button in a gradebook has no
// reason ever to trust it again.

export type WorkChoice = {
  externalId: string
  // What the assignment is out of, as the dialog settled it: from the file where the file
  // said, from the largest mark seen where it did not, or typed by the teacher.
  pointsPossible?: number | undefined
}

export type ClassroomImportOptions = {
  sectionId: SectionId
  subjectId: SubjectId
  categoryId: CategoryId
  // Only these columns are brought in, in this order. Empty means none, which is a
  // perfectly good answer and produces an empty plan.
  work: WorkChoice[]
  // Whether students in the file who are not in this class are added.
  addNewStudents: boolean
  // The teacher's own answer to who a row in the file is, keyed by the row's email
  // address: the file says Isabella and the class has always called her Bella, and no
  // amount of comparing names is going to work that out. Beats a name match, because it
  // is not a guess, and once it is applied the email is written onto that student and the
  // question is never asked again.
  pairings?: Readonly<Record<string, StudentId>> | undefined
  // A mark already in the gradebook that differs from the file. Keeping is the default
  // everywhere, because a teacher's own correction should outlast a re-download.
  onConflict: 'keep' | 'replace'
  // Used for any assignment the file gave no date for. Not the grading period's last
  // day: assignments are ordered by due date, so a batch that all shared one date would
  // fall back to the order they happened to be created in and the grid's columns would
  // stop matching the order the teacher knows from Classroom.
  fallbackDueDate: CalendarDate
  // What the class was called, for telling two courses' assignments apart. The file's own
  // answer is preferred; this is what the teacher typed when it had none.
  course?: string | undefined
}

export type StudentMatch = {
  student: Student
  externalId: string
}

export type ClassroomImportPlan = {
  course?: string | undefined
  students: {
    create: Student[]
    enroll: Enrollment[]
    // Matched on the export they came from. A count is enough: nothing can have gone
    // wrong, because the link was written by an earlier import of this same course.
    matchedBySource: number
    // Matched on a name instead. Named, not counted, and shown to the teacher: this is
    // the one step that could put two children's marks in one row, and it is worth a
    // glance before it happens rather than an apology after.
    matchedByName: StudentMatch[]
    // Paired by the teacher. Not shown back to them as something to check: they are the
    // ones who said it.
    pairedByHand: StudentMatch[]
    // Rows in the file that matched nothing and nobody paired. These are what the teacher
    // is asked about, and they are listed whether or not new students are being added, so
    // that unticking that box does not hide the question.
    unmatched: ClassroomStudent[]
    // In the class, absent from the file. Reported, never touched.
    inClassNotInFile: Student[]
  }
  assignments: {
    create: Assignment[]
    update: Assignment[]
    unchangedCount: number
    // Brought in by an earlier import of this course and missing from this file. Most
    // likely renamed in Classroom, in which case the incoming column that matches
    // nothing is the same work under a new name. Nothing is done about it; the teacher
    // is asked, and their answer is written into source so it is never asked again.
    absentFromFile: Assignment[]
  }
  scores: {
    set: Score[]
    unchangedCount: number
    // Already here, and the file disagrees. Governed by onConflict.
    conflicts: number
    // Cells that could not be read as a mark, kept with their text so the dialog can say
    // how many rather than dropping them in silence.
    skipped: { work: string; student: string; raw: string; why: string }[]
  }
}

export function planClassroomImport(
  gb: Gradebook,
  doc: ClassroomExport,
  opts: ClassroomImportOptions,
  at: Instant,
): ClassroomImportPlan {
  const course = doc.courseName ?? opts.course
  const sourceFor = (externalId: string) => ({
    system: 'googleClassroom' as const,
    ...(course === undefined || course === '' ? {} : { course }),
    externalId,
  })

  // ---- students ----------------------------------------------------------------

  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === opts.sectionId)
    .map((e) => gb.students[e.studentId])
    .filter((s): s is Student => s !== undefined)

  // Everything already linked to a Classroom export, gradebook-wide rather than just
  // this class: a child taught for two subjects is one student record, and the second
  // class importing them must find the first one.
  const bySource = new Map<string, Student>()
  for (const s of Object.values(gb.students)) {
    if (s.source !== undefined && !bySource.has(sourceKey(s.source)))
      bySource.set(sourceKey(s.source), s)
  }
  const byName = new Map<string, Student>()
  for (const s of roster) {
    const key = nameKey(s.firstName, s.lastName)
    if (!byName.has(key)) byName.set(key, s)
  }
  const enrolled = new Set(roster.map((s) => s.id))

  const create: Student[] = []
  const enroll: Enrollment[] = []
  const matchedByName: StudentMatch[] = []
  const pairedByHand: StudentMatch[] = []
  const unmatched: ClassroomStudent[] = []
  let matchedBySource = 0
  const studentIdFor = new Map<string, StudentId>()
  const matchedIds = new Set<StudentId>()
  let enrollOrder = nextSortOrderIn(gb.enrollments, opts.sectionId)

  for (const incoming of doc.students) {
    const wanted = sourceFor(incoming.externalId)
    const existing = bySource.get(sourceKey(wanted))
    let id: StudentId
    if (existing !== undefined) {
      matchedBySource += 1
      id = existing.id
    } else {
      const pairedId = opts.pairings?.[incoming.externalId]
      const paired = pairedId === undefined ? undefined : gb.students[pairedId]
      const named = paired ?? byName.get(nameKey(incoming.firstName, incoming.lastName))
      if (named !== undefined) {
        const match = { student: named, externalId: incoming.externalId }
        if (paired === undefined) matchedByName.push(match)
        else pairedByHand.push(match)
        id = named.id
      } else {
        unmatched.push(incoming)
        if (!opts.addNewStudents) continue
        const student: Student = {
          id: newId.student(),
          firstName: incoming.firstName === '' ? incoming.lastName : incoming.firstName,
          lastName: incoming.firstName === '' ? '' : incoming.lastName,
          source: wanted,
          createdAt: at,
          ...(incoming.middleName === undefined ? {} : { middleName: incoming.middleName }),
        }
        create.push(student)
        id = student.id
      }
    }
    // One source per student, held here rather than on the gradebook. Two rows in one
    // file cannot both be the same child, and a schema that refused it would turn an
    // honest duplicate elsewhere into a gradebook that will not open.
    if (matchedIds.has(id)) continue
    matchedIds.add(id)
    studentIdFor.set(incoming.externalId, id)
    if (!enrolled.has(id)) {
      enroll.push({
        id: newId.enrollment(),
        sectionId: opts.sectionId,
        studentId: id,
        status: { kind: 'active' },
        sortOrder: enrollOrder,
      })
      enrollOrder += 1
    }
  }

  const inFile = new Set(studentIdFor.values())
  const inClassNotInFile = roster.filter((s) => !inFile.has(s.id))

  // ---- assignments -------------------------------------------------------------

  const workByExternalId = new Map(doc.work.map((w) => [w.externalId, w]))
  const sectionAssignments = Object.values(gb.assignments).filter(
    (a) => a.sectionId === opts.sectionId,
  )
  const assignmentBySource = new Map<string, Assignment>()
  const assignmentByTitle = new Map<string, Assignment>()
  for (const a of sectionAssignments) {
    if (a.source !== undefined) assignmentBySource.set(sourceKey(a.source), a)
    const key = a.title.trim().toLowerCase()
    if (!assignmentByTitle.has(key)) assignmentByTitle.set(key, a)
  }

  const assignmentCreate: Assignment[] = []
  const assignmentUpdate: Assignment[] = []
  let assignmentUnchanged = 0
  const assignmentIdFor = new Map<string, AssignmentId>()
  const claimed = new Set<AssignmentId>()
  const scoreTypeFor = new Map<string, ScoreType>()
  let sortOrder = nextSortOrder(gb.assignments)

  for (const choice of opts.work) {
    const w = workByExternalId.get(choice.externalId)
    if (w === undefined) continue
    const wanted = sourceFor(w.externalId)
    // The recorded link first, then the title -- the same two steps, in the same order,
    // that the standards import uses for a code. The title fallback is what lets a
    // teacher who typed an assignment in by hand before importing avoid ending up with
    // two of it.
    // One column, one assignment. Two columns can share a title -- a real export has the
    // same Blooket twice -- and without this they would both match the one assignment of
    // that name, write over each other, and put the second column's marks on top of the
    // first's. A title already claimed is passed over and the column becomes new work,
    // which is what it is.
    const matched =
      assignmentBySource.get(sourceKey(wanted)) ??
      assignmentByTitle.get(w.title.trim().toLowerCase())
    const existing = matched === undefined || claimed.has(matched.id) ? undefined : matched
    if (existing !== undefined) claimed.add(existing.id)

    const scoreType = scoreTypeOf(choice, w, doc)
    scoreTypeFor.set(w.externalId, scoreType)
    const id = existing?.id ?? newId.assignment()
    assignmentIdFor.set(w.externalId, id)

    const next: Assignment = {
      id,
      sectionId: opts.sectionId,
      subjectId: existing?.subjectId ?? opts.subjectId,
      title: w.title,
      dueDate: w.dueDate ?? existing?.dueDate ?? opts.fallbackDueDate,
      scoreType,
      categoryId: existing?.categoryId ?? opts.categoryId,
      standardIds: existing?.standardIds ?? [],
      countsTowardGrade: existing?.countsTowardGrade ?? true,
      extraCredit: existing?.extraCredit ?? false,
      source: wanted,
      sortOrder: existing?.sortOrder ?? sortOrder++,
      createdAt: existing?.createdAt ?? at,
      ...(existing?.description === undefined ? {} : { description: existing.description }),
      ...(existing?.assignedDate === undefined ? {} : { assignedDate: existing.assignedDate }),
      ...(existing?.copyGroupId === undefined ? {} : { copyGroupId: existing.copyGroupId }),
    }
    if (existing === undefined) assignmentCreate.push(next)
    else if (sameAssignment(existing, next)) assignmentUnchanged += 1
    else assignmentUpdate.push(next)
  }

  const chosen = new Set(opts.work.map((c) => c.externalId))
  // Brought in by an earlier import of this same course, and not in the file this time.
  // Only this course's: an assignment imported from another one is not missing, it was
  // never in this download to begin with.
  const absentFromFile = sectionAssignments.filter((a) => {
    const s = a.source
    if (s === undefined) return false
    return (
      (s.course ?? '') === (course ?? '') &&
      !workByExternalId.has(s.externalId) &&
      !chosen.has(s.externalId)
    )
  })

  // ---- scores ------------------------------------------------------------------

  const set: Score[] = []
  let scoreUnchanged = 0
  let conflicts = 0
  const skipped: ClassroomImportPlan['scores']['skipped'] = []
  const titleOf = (externalId: string) => workByExternalId.get(externalId)?.title ?? externalId
  const nameOf = (externalId: string) => {
    const s = doc.students.find((x) => x.externalId === externalId)
    return s === undefined ? externalId : `${s.firstName} ${s.lastName}`.trim()
  }

  for (const cell of doc.cells) {
    const assignmentId = assignmentIdFor.get(cell.workExternalId)
    const studentId = studentIdFor.get(cell.studentExternalId)
    if (assignmentId === undefined || studentId === undefined) continue
    const scoreType = scoreTypeFor.get(cell.workExternalId)
    if (scoreType === undefined) continue

    const value = readMark(cell.raw, scoreType)
    if (value === undefined) {
      skipped.push({
        work: titleOf(cell.workExternalId),
        student: nameOf(cell.studentExternalId),
        raw: cell.raw,
        why: imports.classroom.notAMark,
      })
      continue
    }

    const key = scoreKey(studentId, assignmentId)
    const already = gb.scores[key]
    if (already !== undefined) {
      // A mark already here that was given a total of its own counts as a change even when
      // the number matches: an exported grade is out of what the column is out of, so 4
      // against a cell reading 4/5 is a different score, not the same one.
      if (
        already.status.kind === 'scored' &&
        already.status.value === value &&
        already.status.outOf === undefined
      ) {
        scoreUnchanged += 1
        continue
      }
      conflicts += 1
      if (opts.onConflict === 'keep') continue
    }
    set.push({
      key,
      studentId,
      assignmentId,
      status: { kind: 'scored', value },
      // Whether a paper was late is not in a grade export, so an existing answer is the
      // only answer there is and a re-import must not quietly clear it.
      late: already?.late ?? false,
      ...(already?.comment === undefined ? {} : { comment: already.comment }),
      updatedAt: at,
    })
  }

  return {
    ...(course === undefined ? {} : { course }),
    students: {
      create,
      enroll,
      matchedBySource,
      matchedByName,
      pairedByHand,
      unmatched,
      inClassNotInFile,
    },
    assignments: {
      create: assignmentCreate,
      update: assignmentUpdate,
      unchangedCount: assignmentUnchanged,
      absentFromFile,
    },
    scores: { set, unchangedCount: scoreUnchanged, conflicts, skipped },
  }
}

// What this class was called the last time a Classroom export was brought into it.
//
// The course is half of what a student and an assignment are found by on the next import,
// and a file does not always say what the course was -- in which case the dialog falls
// back to the name of the file. That name is not stable: a browser asked to download the
// same export twice calls the second one "Grades (1)". Left alone, the second import
// would recognize nothing it had created itself. So what the class was called before is
// what the dialog offers, and the file name is only the answer the first time.
export function courseLastImported(gb: Gradebook, sectionId: SectionId): string | undefined {
  for (const a of Object.values(gb.assignments)) {
    if (a.sectionId !== sectionId) continue
    const course = a.source?.course
    if (course !== undefined && course !== '') return course
  }
  return undefined
}

// Writes a plan into a draft. Here rather than in the store so both halves of an import
// stay together and can be tested without one.
export function applyClassroomImport(gb: Gradebook, plan: ClassroomImportPlan): void {
  for (const s of plan.students.create) gb.students[s.id] = s
  // A student matched by name gains the link, so the next import finds them by it and
  // never has to guess from a name again.
  for (const m of [...plan.students.matchedByName, ...plan.students.pairedByHand]) {
    const student = gb.students[m.student.id]
    if (student !== undefined && student.source === undefined) {
      student.source = {
        system: 'googleClassroom',
        ...(plan.course === undefined ? {} : { course: plan.course }),
        externalId: m.externalId,
      }
    }
  }
  for (const e of plan.students.enroll) gb.enrollments[e.id] = e
  for (const a of [...plan.assignments.create, ...plan.assignments.update]) gb.assignments[a.id] = a
  for (const s of plan.scores.set) gb.scores[s.key] = s
}

// How many of a plan's changes a teacher would actually notice, for deciding whether
// there is anything to press Import for.
export function planChangeCount(plan: ClassroomImportPlan): number {
  return (
    plan.students.create.length +
    plan.students.enroll.length +
    plan.assignments.create.length +
    plan.assignments.update.length +
    plan.scores.set.length
  )
}

function nameKey(firstName: string, lastName: string): string {
  return `${firstName.trim().toLowerCase()}|${lastName.trim().toLowerCase()}`
}

function nextSortOrderIn(enrollments: Gradebook['enrollments'], sectionId: SectionId): number {
  return Object.values(enrollments).reduce(
    (max, e) => (e.sectionId === sectionId ? Math.max(max, e.sortOrder + 1) : max),
    0,
  )
}

// What an assignment is out of, and therefore how its marks are read.
//
// The file's own answer, then the teacher's, then the largest mark anybody got -- which
// is a guess, and is why the dialog shows it as a number the teacher can correct before
// pressing Import. Where there is nothing to go on at all it becomes complete or
// incomplete, because points out of nothing is not a thing the gradebook can hold: the
// schema requires a total above zero. Note that only 0 and 1 may then be written, which
// readMark enforces.
function scoreTypeOf(choice: WorkChoice, w: ClassroomWork, doc: ClassroomExport): ScoreType {
  const total = choice.pointsPossible ?? w.pointsPossible ?? largestMark(w.externalId, doc)
  return total === undefined || total <= 0
    ? { kind: 'completeIncomplete' }
    : { kind: 'points', total }
}

function largestMark(workExternalId: string, doc: ClassroomExport): number | undefined {
  let max: number | undefined
  for (const c of doc.cells) {
    if (c.workExternalId !== workExternalId) continue
    const n = Number(c.raw)
    if (!Number.isFinite(n) || n <= 0) continue
    max = max === undefined ? n : Math.max(max, n)
  }
  return max
}

// One cell, as a number the gradebook can hold, or undefined when it is not a mark.
//
// Marks above the total are kept: the gradebook checks nothing there on purpose, because
// extra credit happens and a teacher who gave 11 out of 10 meant it.
function readMark(raw: string, scoreType: ScoreType): number | undefined {
  const t = raw.trim()
  if (t === '') return undefined
  const n = Number(t.replace(/%$/, ''))
  if (!Number.isFinite(n) || n < 0) return undefined
  switch (scoreType.kind) {
    case 'points':
      return n
    case 'percent':
      return n > 1 ? n / 100 : n
    case 'completeIncomplete':
      // Anything else would make the gradebook refuse to open.
      return n === 0 || n === 1 ? n : undefined
    case 'masteryLevel':
      return Number.isInteger(n) ? n : undefined
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

// Everything an import would set. Deliberately not the fields a teacher owns -- a
// category they moved it to, standards they tagged, a description they wrote -- because
// re-importing must not undo their work.
function sameAssignment(a: Assignment, b: Assignment): boolean {
  return (
    a.title === b.title &&
    a.dueDate === b.dueDate &&
    a.sectionId === b.sectionId &&
    JSON.stringify(a.scoreType) === JSON.stringify(b.scoreType) &&
    a.source?.system === b.source?.system &&
    (a.source?.course ?? '') === (b.source?.course ?? '') &&
    a.source?.externalId === b.source?.externalId
  )
}
