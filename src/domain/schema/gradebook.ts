import { z } from 'zod'

import { integrity } from '@/copy'

import { standardShort } from '../standard-text'

import { Instant } from '../dates'
import { DocumentId } from '../ids'
import { NonEmptyString } from './common'
import { Antecedent, Behavior, BehaviorRecord, Consequence } from './behavior'
import { Benchmark, BenchmarkResult, BenchmarkWindow } from './benchmark'
import { ContactMethod, ContactRecord } from './contact'
import { Category, Framework, Scale, Standard, Subject } from './curriculum'
import { Enrollment, Student } from './people'
import { sourceKey } from './source'
import { CommentTemplate, Report, ReportCard } from './report-card'
import { Removal } from './removals'
import { List, ListCategory, ListEntry, ListOption, answerFits } from './lists'
import { Lesson } from './plan'
import { Adult, DayPlan, Pullout, Rotation, ServiceMinutes, TimeBlock } from './schedule'
import { Section, Term } from './section'
import { Assignment, Score } from './work'

export const SCHEMA_VERSION = 26

// Which shape the teacher chose at first run. Drives defaults and which fields the
// interface shows; never a constraint.
export const TeachingShape = z.enum(['oneClassManySubjects', 'manyClassesOneSubject'])
export type TeachingShape = z.infer<typeof TeachingShape>

const entityMap = <T extends z.ZodType>(schema: T) => z.record(z.string(), schema)

const GradebookShape = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  schoolYear: NonEmptyString,
  teachingShape: TeachingShape,
  sections: entityMap(Section),
  enrollments: entityMap(Enrollment),
  terms: entityMap(Term),
  students: entityMap(Student),
  subjects: entityMap(Subject),
  standards: entityMap(Standard),
  frameworks: entityMap(Framework),
  categories: entityMap(Category),
  scales: entityMap(Scale),
  assignments: entityMap(Assignment),
  scores: entityMap(Score),
  benchmarks: entityMap(Benchmark),
  benchmarkWindows: entityMap(BenchmarkWindow),
  benchmarkResults: entityMap(BenchmarkResult),
  behaviors: entityMap(Behavior),
  antecedents: entityMap(Antecedent),
  consequences: entityMap(Consequence),
  behaviorRecords: entityMap(BehaviorRecord),
  contactMethods: entityMap(ContactMethod),
  contactRecords: entityMap(ContactRecord),
  rotations: entityMap(Rotation),
  timeBlocks: entityMap(TimeBlock),
  pullouts: entityMap(Pullout),
  adults: entityMap(Adult),
  serviceMinutes: entityMap(ServiceMinutes),
  dayPlans: entityMap(DayPlan),
  listCategories: entityMap(ListCategory),
  lists: entityMap(List),
  listOptions: entityMap(ListOption),
  listEntries: entityMap(ListEntry),
  lessons: entityMap(Lesson),
  reports: entityMap(Report),
  reportCards: entityMap(ReportCard),
  commentTemplates: entityMap(CommentTemplate),
  // Rows the teacher deliberately took out, so that their absence can be told from a row
  // the other computer added. See Removal for why the document has to carry this itself,
  // and why it is not one of the maps above.
  removals: z.record(z.string(), Removal),
  meta: z.object({
    // Names this gradebook, so that two copies of it can be told from two different
    // gradebooks. See DocumentId: bringing copies back into agreement without asking the
    // teacher anything is only safe once the app can be certain they are the same one.
    documentId: DocumentId,
    // What the teacher calls this gradebook, and what every copy of it is named after.
    //
    // Optional because a gradebook nobody has named is the ordinary case; what it falls
    // back to is a name made from the school year, so there is always something to show.
    //
    // A plain string rather than NonEmptyString. A blank name is refused before it
    // reaches the document, and the document is asserted valid on every change, so a
    // stricter type here would turn a teacher emptying the box into a crash rather than
    // into nothing happening.
    name: z.string().optional(),
    createdAt: Instant,
    updatedAt: Instant,
    lastBackupAt: Instant.optional(),
  }),
})

// The maps a gradebook's rows live in, by name.
//
// Worked out from the document's own type rather than listed by hand: a map is one whose
// rows carry their own id (or, for scores and benchmark results, their own compound key).
// meta is not one of these, and neither are the three plain values beside it.
export type EntityMapName = {
  [K in keyof z.infer<typeof GradebookShape>]: z.infer<typeof GradebookShape>[K] extends Record<
    string,
    { id: string } | { key: string }
  >
    ? K
    : never
}[keyof z.infer<typeof GradebookShape>]

// Every one of them, written out once.
//
// A record rather than an array, and this is the whole point of it: the type says every
// name must appear, so adding a map to the shape above stops the app compiling until it
// has been added here too, and the error names the map that was left out.
//
// What that protects is not obvious enough to leave unsaid. Anything that walks the
// document a map at a time -- bringing two copies together is the first -- would silently
// leave out whatever is missing from this list, and a merge that quietly drops a year of
// contact records would pass every test anybody thought to write about marks. A list kept
// by hand and checked by a person is not good enough for that, so it is not kept by hand.
const everyEntityMap: Record<EntityMapName, true> = {
  sections: true,
  enrollments: true,
  terms: true,
  students: true,
  subjects: true,
  standards: true,
  frameworks: true,
  categories: true,
  scales: true,
  assignments: true,
  scores: true,
  benchmarks: true,
  benchmarkWindows: true,
  benchmarkResults: true,
  behaviors: true,
  antecedents: true,
  consequences: true,
  behaviorRecords: true,
  contactMethods: true,
  contactRecords: true,
  rotations: true,
  timeBlocks: true,
  pullouts: true,
  adults: true,
  serviceMinutes: true,
  dayPlans: true,
  listCategories: true,
  lists: true,
  listOptions: true,
  listEntries: true,
  lessons: true,
  reports: true,
  reportCards: true,
  commentTemplates: true,
}

// The same names as a list, for walking. Derived rather than written a second time, which
// is what keeps the checking above from being something two lists have to agree on.
export const ENTITY_MAPS = Object.keys(everyEntityMap) as readonly EntityMapName[]

// Which maps hold marking, in the sense the merge's promise uses the word.
//
// Marking here is not "a number a teacher typed". It is a row that records what a child
// did or what happened, which nobody can reconstruct once it is gone: a score, a screening
// result, an incident, a call home, an answer in a column, a plan written for a meeting,
// the comments on a report card. Everything else is setup -- the classes, the subjects,
// the week, the columns themselves -- and setup can be built again from what the teacher
// knows. That is the whole of the distinction, and it is the reason the merge may drop one
// and may not drop the other.
//
// A record for the reason everyEntityMap is one, and this is the more important of the
// two. The list this replaces was `map === 'scores' || map === 'benchmarkResults'`, written
// out twice in bring-together.ts, and it was already wrong: behavior records and contact
// records are exactly what a teacher lost in the incident that the two-copy work was
// written to answer, and lesson plans and list answers were added to the app long after
// the list was written and never added to it. A hand-kept list of what must not be lost is
// a list that goes stale silently, and the only thing that notices is a teacher.
//
// So: adding a map to the shape above stops the app compiling until this says whether it
// holds marking. Answering `false` is a decision rather than a default, and the error
// names the map that has not made it.
const holdsMarking: Record<EntityMapName, boolean> = {
  // What a child did, and what was said about it. None of this can be got back.
  scores: true,
  benchmarkResults: true,
  behaviorRecords: true,
  contactRecords: true,
  listEntries: true,
  lessons: true,
  reportCards: true,

  // Setup. A teacher can rebuild any of these from what they know, and a merge that could
  // never drop one of them could never settle anything.
  sections: false,
  enrollments: false,
  terms: false,
  students: false,
  subjects: false,
  standards: false,
  frameworks: false,
  categories: false,
  scales: false,
  // The piece of work rather than the marks on it. Removing it takes its scores, and those
  // are guarded above, so the question still cannot be answered in a way that loses them.
  assignments: false,
  benchmarks: false,
  benchmarkWindows: false,
  behaviors: false,
  antecedents: false,
  consequences: false,
  contactMethods: false,
  rotations: false,
  timeBlocks: false,
  pullouts: false,
  adults: false,
  // A commitment about a child rather than a record of one: how many minutes a week they
  // are owed, which is a number the teacher set and can set again.
  serviceMinutes: false,
  // The shape of a day, and a note about it. Calendar rather than marking: the note is
  // about the date and not about a child, and a class's calendar is something a teacher
  // rebuilds. Marked false deliberately rather than by omission -- it is the closest call
  // on this list, because a day's note really is the teacher's own words.
  dayPlans: false,
  listCategories: false,
  lists: false,
  listOptions: false,
  reports: false,
  // The bank a teacher writes comments from, not the comments on any child's card. The
  // cards themselves are above.
  commentTemplates: false,
}

// Whether losing a row from this map would lose marking.
//
// Asked of a map rather than a row, because what the merge has in hand at the moment it
// has to decide is the map a row would be dropped from.
export function holdsMarkingIn(map: EntityMapName): boolean {
  return holdsMarking[map]
}

type Issue = { message: string; path: (string | number)[] }

// Cross-entity invariants. Each check pushes a readable issue naming the entity.
function checkReferences(gb: z.infer<typeof GradebookShape>): Issue[] {
  const issues: Issue[] = []
  const has = (map: Record<string, unknown>, id: string) => Object.hasOwn(map, id)

  for (const [id, entity] of Object.entries(gb.sections)) {
    if (entity.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.section),
        path: ['sections', id],
      })
    const p = entity.gradingPolicy
    if (p.letterScaleId !== undefined) {
      if (gb.scales[p.letterScaleId]?.kind !== 'letter')
        issues.push({
          message: integrity.sectionScaleWrong(entity.name, 'letter'),
          path: ['sections', id, 'gradingPolicy', 'letterScaleId'],
        })
    }
    if (p.masteryScaleId !== undefined) {
      if (gb.scales[p.masteryScaleId]?.kind !== 'mastery')
        issues.push({
          message: integrity.sectionScaleWrong(entity.name, 'mastery'),
          path: ['sections', id, 'gradingPolicy', 'masteryScaleId'],
        })
    }
  }

  const seenEnrollment = new Set<string>()
  for (const [id, e] of Object.entries(gb.enrollments)) {
    if (e.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.enrollment),
        path: ['enrollments', id],
      })
    if (!has(gb.sections, e.sectionId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.enrollment, integrity.part.section),
        path: ['enrollments', id, 'sectionId'],
      })
    if (!has(gb.students, e.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.enrollment, integrity.part.student),
        path: ['enrollments', id, 'studentId'],
      })
    const pair = `${e.sectionId}:${e.studentId}`
    if (seenEnrollment.has(pair))
      issues.push({
        message: integrity.enrolledTwice,
        path: ['enrollments', id],
      })
    seenEnrollment.add(pair)
  }

  for (const [id, s] of Object.entries(gb.standards)) {
    if (s.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.standard),
        path: ['standards', id],
      })
    if (!has(gb.subjects, s.subjectId))
      issues.push({
        message: integrity.codedRefersToUnknown(
          integrity.thing.standard,
          standardShort(s),
          integrity.part.subject,
        ),
        path: ['standards', id, 'subjectId'],
      })
    if (s.parentStandardId !== undefined) {
      const parent = gb.standards[s.parentStandardId]
      if (parent === undefined)
        issues.push({
          message: integrity.codedRefersToUnknown(
            integrity.thing.standard,
            standardShort(s),
            integrity.part.parent,
          ),
          path: ['standards', id, 'parentStandardId'],
        })
      else if (parent.subjectId !== s.subjectId)
        issues.push({
          message: integrity.standardParentSubject(standardShort(s)),
          path: ['standards', id, 'parentStandardId'],
        })
    }
    if (s.source !== undefined && !has(gb.frameworks, s.source.frameworkId))
      issues.push({
        message: integrity.codedRefersToUnknown(
          integrity.thing.standard,
          standardShort(s),
          integrity.part.framework,
        ),
        path: ['standards', id, 'source'],
      })
  }

  // Two assignments in one class may not claim the same Google Classroom work. Without
  // this a second import of one export would sit beside the first rather than updating
  // it, and every import after that would double again.
  const seenAssignmentSource = new Set<string>()
  for (const [id, a] of Object.entries(gb.assignments)) {
    if (a.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.assignment),
        path: ['assignments', id],
      })
    if (!has(gb.sections, a.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.assignment,
          a.title,
          integrity.part.section,
        ),
        path: ['assignments', id, 'sectionId'],
      })
    // Nothing to check about the grading period. An assignment no longer names one: which
    // period work counts toward is read from its due date, so there is no reference here
    // that can point at a period this class does not have, or at another class's.
    if (!has(gb.subjects, a.subjectId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.assignment,
          a.title,
          integrity.part.subject,
        ),
        path: ['assignments', id, 'subjectId'],
      })
    if (!has(gb.categories, a.categoryId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.assignment,
          a.title,
          integrity.part.category,
        ),
        path: ['assignments', id, 'categoryId'],
      })
    for (const standardId of a.standardIds) {
      const std = gb.standards[standardId]
      if (std === undefined)
        issues.push({
          message: integrity.namedRefersToUnknown(
            integrity.thing.assignment,
            a.title,
            integrity.part.standard,
          ),
          path: ['assignments', id, 'standardIds'],
        })
      else if (std.subjectId !== a.subjectId)
        issues.push({
          message: integrity.taggedWrongSubject(
            integrity.thing.assignment,
            a.title,
            standardShort(std),
          ),
          path: ['assignments', id, 'standardIds'],
        })
    }
    if (a.scoreType.kind === 'masteryLevel') {
      if (gb.scales[a.scoreType.scaleId]?.kind !== 'mastery')
        issues.push({
          message: integrity.assignmentScaleWrong(a.title),
          path: ['assignments', id, 'scoreType', 'scaleId'],
        })
    }
    // Nothing to check about being kept in several classes. A copy group is a name no
    // assignment holds, so there is no row it can be left pointing at -- which is the
    // whole reason it replaced the link each copy used to keep to its original.
    if (a.source !== undefined) {
      const key = `${a.sectionId} ${sourceKey(a.source)}`
      if (seenAssignmentSource.has(key))
        issues.push({
          message: integrity.assignmentDuplicateClassroomWork(a.title),
          path: ['assignments', id, 'source'],
        })
      seenAssignmentSource.add(key)
    }
  }

  for (const [key, s] of Object.entries(gb.scores)) {
    if (s.key !== key || key !== `${s.studentId}:${s.assignmentId}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.score, 'student and assignment'),
        path: ['scores', key],
      })
    if (!has(gb.students, s.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.score, integrity.part.student),
        path: ['scores', key, 'studentId'],
      })
    const a = gb.assignments[s.assignmentId]
    if (a === undefined) {
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.score, integrity.part.assignment),
        path: ['scores', key, 'assignmentId'],
      })
      continue
    }
    if (s.status.kind === 'scored') {
      const v = s.status.value
      switch (a.scoreType.kind) {
        case 'points':
          break
        case 'percent':
          if (v > 1)
            issues.push({
              message: integrity.percentRange,
              path: ['scores', key, 'status', 'value'],
            })
          break
        case 'masteryLevel': {
          const scale = gb.scales[a.scoreType.scaleId]
          const count = scale?.levels.length ?? 0
          if (!Number.isInteger(v) || v >= count)
            issues.push({
              message: integrity.levelRange,
              path: ['scores', key, 'status', 'value'],
            })
          break
        }
        case 'completeIncomplete':
          if (v !== 0 && v !== 1)
            issues.push({
              message: integrity.completeRange,
              path: ['scores', key, 'status', 'value'],
            })
          break
        default: {
          const never: never = a.scoreType
          throw new Error(`Unhandled score type ${String(never)}`)
        }
      }
    }
  }

  for (const [id, b] of Object.entries(gb.benchmarks)) {
    if (b.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.benchmark),
        path: ['benchmarks', id],
      })
    if (!has(gb.sections, b.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.benchmark,
          b.name,
          integrity.part.section,
        ),
        path: ['benchmarks', id, 'sectionId'],
      })
    const subject = gb.subjects[b.subjectId]
    if (subject === undefined)
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.benchmark,
          b.name,
          integrity.part.subject,
        ),
        path: ['benchmarks', id, 'subjectId'],
      })
    else if (subject.sectionId !== b.sectionId)
      issues.push({
        message: integrity.namedBelongsElsewhere(
          integrity.thing.benchmark,
          b.name,
          integrity.part.subject,
        ),
        path: ['benchmarks', id, 'subjectId'],
      })
    for (const standardId of b.standardIds) {
      const std = gb.standards[standardId]
      if (std === undefined)
        issues.push({
          message: integrity.namedRefersToUnknown(
            integrity.thing.benchmark,
            b.name,
            integrity.part.standard,
          ),
          path: ['benchmarks', id, 'standardIds'],
        })
      else if (std.subjectId !== b.subjectId)
        issues.push({
          message: integrity.taggedWrongSubject(
            integrity.thing.benchmark,
            b.name,
            standardShort(std),
          ),
          path: ['benchmarks', id, 'standardIds'],
        })
    }
    if (b.max !== undefined) {
      const top = b.bands[b.bands.length - 1]
      if (top !== undefined && top.minScore > b.max)
        issues.push({
          message: integrity.benchmarkTopBand(b.name),
          path: ['benchmarks', id, 'max'],
        })
    }
  }

  for (const [id, w] of Object.entries(gb.benchmarkWindows)) {
    if (w.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.benchmarkWindow),
        path: ['benchmarkWindows', id],
      })
    const benchmark = gb.benchmarks[w.benchmarkId]
    if (benchmark === undefined) {
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.benchmarkWindow,
          w.label,
          integrity.part.benchmark,
        ),
        path: ['benchmarkWindows', id, 'benchmarkId'],
      })
      continue
    }
    // Checked against the test's own ceiling, because a window replaces the ranges
    // but never what the screener is out of.
    if (benchmark.max !== undefined && w.bands !== undefined) {
      const top = w.bands[w.bands.length - 1]
      if (top !== undefined && top.minScore > benchmark.max)
        issues.push({
          message: integrity.windowTopBand(benchmark.name, w.label),
          path: ['benchmarkWindows', id, 'bands'],
        })
    }
  }

  for (const [key, r] of Object.entries(gb.benchmarkResults)) {
    if (r.key !== key || key !== `${r.studentId}:${r.windowId}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.benchmarkResult, 'student and window'),
        path: ['benchmarkResults', key],
      })
    if (!has(gb.students, r.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.benchmarkResult, integrity.part.student),
        path: ['benchmarkResults', key, 'studentId'],
      })
    if (!has(gb.benchmarkWindows, r.windowId))
      issues.push({
        message: integrity.refersToUnknown(
          integrity.thing.benchmarkResult,
          integrity.part.benchmarkWindow,
        ),
        path: ['benchmarkResults', key, 'windowId'],
      })
  }

  for (const [id, b] of Object.entries(gb.behaviors)) {
    if (b.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.behavior),
        path: ['behaviors', id],
      })
    if (!has(gb.sections, b.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.behavior,
          b.name,
          integrity.part.class,
        ),
        path: ['behaviors', id, 'sectionId'],
      })
  }

  for (const [id, a] of Object.entries(gb.antecedents)) {
    if (a.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.antecedent),
        path: ['antecedents', id],
      })
    if (!has(gb.sections, a.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.antecedent,
          a.name,
          integrity.part.class,
        ),
        path: ['antecedents', id, 'sectionId'],
      })
  }

  for (const [id, c] of Object.entries(gb.consequences)) {
    if (c.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.consequence),
        path: ['consequences', id],
      })
    if (!has(gb.sections, c.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.consequence,
          c.name,
          integrity.part.class,
        ),
        path: ['consequences', id, 'sectionId'],
      })
  }

  // Names are deliberately not checked for uniqueness within a class, and a record is
  // deliberately not checked against the roster.
  //
  // Uniqueness is kept on the way in instead: findOrCreateBehavior matches an existing
  // name rather than adding a second, and a rename onto a name the class already has is
  // refused. Enforcing it here would mean a gradebook that saves and then cannot be
  // opened, which is the trade the students-and-source note below already refuses.
  //
  // Enrollment is not checked for the same reason a benchmark result's is not: a student
  // who leaves has their records removed by the cascade that removes their scores, and a
  // rule here would turn any gap in that cascade into an unopenable file rather than a
  // few stale rows.
  for (const [id, r] of Object.entries(gb.behaviorRecords)) {
    if (r.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.behaviorRecord),
        path: ['behaviorRecords', id],
      })
    if (!has(gb.students, r.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.behaviorRecord, integrity.part.student),
        path: ['behaviorRecords', id, 'studentId'],
      })
    // The record's class is the class of the behaviors on it, so they all have to agree
    // about which class that is. The first one answers for the record, and any other one
    // that disagrees is a record with two classes -- which no screen can show, because
    // every list it would be drawn from belongs to one of them.
    const named = r.behaviorIds.map((behaviorId) => gb.behaviors[behaviorId])
    if (named.some((b) => b === undefined)) {
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.behaviorRecord, integrity.part.behavior),
        path: ['behaviorRecords', id, 'behaviorIds'],
      })
    }
    const behavior = named.find((b) => b !== undefined)
    if (behavior === undefined) continue
    if (named.some((b) => b !== undefined && b.sectionId !== behavior.sectionId))
      issues.push({
        message: integrity.behaviorFromAnotherClass,
        path: ['behaviorRecords', id, 'behaviorIds'],
      })
    // Every antecedent and every consequence has to come from the same class's list. A
    // record's class is its behaviors' class, so one borrowed from elsewhere would put a
    // word on the screen that this class's list does not contain and cannot be used to
    // change.
    for (const antecedentId of r.antecedentIds ?? []) {
      const antecedent = gb.antecedents[antecedentId]
      if (antecedent === undefined)
        issues.push({
          message: integrity.refersToUnknown(
            integrity.thing.behaviorRecord,
            integrity.part.antecedent,
          ),
          path: ['behaviorRecords', id, 'antecedentIds'],
        })
      else if (antecedent.sectionId !== behavior.sectionId)
        issues.push({
          message: integrity.antecedentFromAnotherClass,
          path: ['behaviorRecords', id, 'antecedentIds'],
        })
    }
    for (const consequenceId of r.consequenceIds ?? []) {
      const consequence = gb.consequences[consequenceId]
      if (consequence === undefined)
        issues.push({
          message: integrity.refersToUnknown(
            integrity.thing.behaviorRecord,
            integrity.part.consequence,
          ),
          path: ['behaviorRecords', id, 'consequenceIds'],
        })
      else if (consequence.sectionId !== behavior.sectionId)
        issues.push({
          message: integrity.consequenceFromAnotherClass,
          path: ['behaviorRecords', id, 'consequenceIds'],
        })
    }
  }

  for (const [id, m] of Object.entries(gb.contactMethods)) {
    if (m.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.contactMethod),
        path: ['contactMethods', id],
      })
    if (!has(gb.sections, m.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.contactMethod,
          m.name,
          integrity.part.class,
        ),
        path: ['contactMethods', id, 'sectionId'],
      })
  }

  // Names, enrollment and uniqueness are all left unchecked here, for the reasons the
  // behavior records above give. This block is shorter than that one only because a
  // contact record has no second name on it to have come from the wrong class.
  for (const [id, r] of Object.entries(gb.contactRecords)) {
    if (r.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.contactRecord),
        path: ['contactRecords', id],
      })
    if (!has(gb.students, r.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.contactRecord, integrity.part.student),
        path: ['contactRecords', id, 'studentId'],
      })
    if (!has(gb.contactMethods, r.methodId))
      issues.push({
        message: integrity.refersToUnknown(
          integrity.thing.contactRecord,
          integrity.part.contactMethod,
        ),
        path: ['contactRecords', id, 'methodId'],
      })
  }

  for (const [id, t] of Object.entries(gb.terms)) {
    if (t.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.gradingPeriod),
        path: ['terms', id],
      })
    if (!has(gb.sections, t.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.gradingPeriod,
          t.name,
          integrity.part.class,
        ),
        path: ['terms', id, 'sectionId'],
      })
  }

  for (const [id, rc] of Object.entries(gb.reportCards)) {
    if (rc.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.reportCard),
        path: ['reportCards', id],
      })
    if (!has(gb.students, rc.studentId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.reportCard, integrity.part.student),
        path: ['reportCards', id, 'studentId'],
      })
    const report = gb.reports[rc.reportId]
    if (report === undefined)
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.reportCard, integrity.part.report),
        path: ['reportCards', id, 'reportId'],
      })
    // A card's report names its class, so every subject on it has to come from that class.
    // Without this a card could be built from two classes at once and print a grade the
    // teacher never gave.
    for (const subj of rc.subjects) {
      const subject = gb.subjects[subj.subjectId]
      if (subject === undefined)
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.reportCard, integrity.part.subject),
          path: ['reportCards', id, 'subjects'],
        })
      else if (report !== undefined && subject.sectionId !== report.sectionId)
        issues.push({
          message: integrity.reportCardSubjectElsewhere,
          path: ['reportCards', id, 'subjects'],
        })
    }
  }

  for (const [id, report] of Object.entries(gb.reports)) {
    if (report.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.report),
        path: ['reports', id],
      })
    if (!has(gb.sections, report.sectionId))
      issues.push({
        message: integrity.namedRefersToUnknown(
          integrity.thing.report,
          report.name,
          integrity.part.class,
        ),
        path: ['reports', id, 'sectionId'],
      })
  }

  // A schedule, a pullout and a day all name the class they belong to, and none of the
  // three is checked against it -- the same silence subjects, standards, categories and
  // scales are kept in, and for the reason the schema's own notes give: a rule here turns a
  // gradebook that saved into one that cannot be opened, which is worse than a few rows
  // nothing shows. references.ts records them all the same, as `refused: false`, so the
  // merge still honors them.
  //
  // A day is keyed by its class and its date, so the key has to say what the row says. That
  // is a key check rather than a reference, which is why it stays.
  for (const [key, plan] of Object.entries(gb.dayPlans)) {
    if (plan.key !== key || key !== `${plan.sectionId}:${plan.date}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.dayPlan, 'class and date'),
        path: ['dayPlans', key],
      })
  }

  // What one child is owed of one service, keyed by the pair, so the key has to say what the
  // row says. The same check a day gets and for the same reason: two computers that both
  // wrote down a child's minutes have to come back to one row, and a row filed under a key
  // that does not match it is a second row nothing would ever find.
  //
  // That the child and the service still exist is deliberately not checked, which is the
  // shyness above: a requirement pointing at a child who has left is on no screen and in no
  // total, and refusing to open the gradebook over it would be the worse outcome.
  for (const [key, row] of Object.entries(gb.serviceMinutes)) {
    if (row.key !== key || key !== `${row.pulloutId}:${row.studentId}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.serviceMinutes, 'activity and student'),
        path: ['serviceMinutes', key],
      })
  }

  // What one block is doing on one date, keyed by the pair, so the key has to say what the
  // row says. The same check a day and a requirement get, and for the same reason: two
  // computers that both planned one Tuesday's Math have to come back to one row.
  //
  // That the block still exists is not checked here, which is the shyness the checks above
  // are kept in. It is recorded in references.ts instead, where a removed block takes its
  // plans with it -- so the case this would guard against is one the document cannot reach
  // by any ordinary route, and a rule here would only turn a gradebook that saved into one
  // that will not open.
  for (const [key, plan] of Object.entries(gb.lessons)) {
    if (plan.key !== key || key !== `${plan.timeBlockId}:${plan.date}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.lesson, 'block and date'),
        path: ['lessons', key],
      })
    // The block, which is checked where the class above is not, and the difference is what
    // the row is. A plan is one meeting of one block: without the block there is no meeting
    // for it to be about, so it is not a row that shows nowhere -- it is a row that means
    // nothing. Removing a block takes its plans with it, so nothing the app does produces
    // one of these and only a damaged file can.
    if (!has(gb.timeBlocks, plan.timeBlockId))
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.lesson, integrity.part.block),
        path: ['lessons', key, 'timeBlockId'],
      })
    // What the lesson covers, and what it set. Both are lists the removal of a target
    // shortens rather than empties, so a plan naming something the document does not have
    // is likewise a file that has been damaged rather than anything a teacher did.
    //
    // A standard is not checked against a subject here, which is where an assignment's are.
    // A lesson carries no subject of its own -- it is whatever its block is doing, and a
    // block may be an activity with no subject at all -- so there is nothing to hold it
    // against, and inventing one from the block's topic would refuse a plan for a library
    // period that a teacher tagged with a reading standard on purpose.
    for (const standardId of plan.standardIds) {
      if (!has(gb.standards, standardId))
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.lesson, integrity.part.standard),
          path: ['lessons', key, 'standardIds'],
        })
    }
    for (const assignmentId of plan.assignmentIds) {
      if (!has(gb.assignments, assignmentId))
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.lesson, integrity.part.assignment),
          path: ['lessons', key, 'assignmentIds'],
        })
    }
  }

  // A class's own columns, and the answers in them.
  //
  // Neither a column's class nor an answer's column and student are checked for still being
  // there, which is the shyness the four above are kept in and for the stated reason: a
  // rule here turns a gradebook that saved into one that will not open, which is worse than
  // a few rows nothing shows. references.ts records all of them as `refused: false`, so the
  // merge honors them regardless.
  //
  // What is checked is what no deletion can explain away. An answer is keyed by its column
  // and its student, so the key has to say what the row says. And an answer has to fit the
  // column it is filed under -- a date in a column that takes a check is not debris from a
  // removal, it is a row that no cell could draw.
  for (const [id, list] of Object.entries(gb.lists)) {
    if (list.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.list),
        path: ['lists', id],
      })
  }

  for (const [id, option] of Object.entries(gb.listOptions)) {
    if (option.id !== id)
      issues.push({
        message: integrity.keyMismatch(integrity.thing.listOption),
        path: ['listOptions', id],
      })
  }

  for (const [key, entry] of Object.entries(gb.listEntries)) {
    if (entry.key !== key || key !== `${entry.listId}:${entry.studentId}`)
      issues.push({
        message: integrity.keyMismatchOn(integrity.thing.listEntry, 'list and student'),
        path: ['listEntries', key],
      })
    // That the named child still exists, checked whether or not the column is still there,
    // because a name the roster never had is a different thing from a name it has lost --
    // the line a block's audience draws the same way.
    if (
      entry.value.kind === 'student' &&
      entry.value.studentIds.some((sid) => !has(gb.students, sid))
    )
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.listEntry, integrity.part.student),
        path: ['listEntries', key, 'value', 'studentIds'],
      })

    const list = gb.lists[entry.listId]
    if (list === undefined) continue

    // The pairing of the answer against its column, which answerFits owns so that this
    // check and the action that writes an answer cannot come to disagree about it. Reported
    // as two sentences rather than one, because holding two choices where the column allows
    // one is a thing a teacher could be told to fix, and an answer of the wrong kind
    // entirely is not.
    if (entry.value.kind !== list.input.kind)
      issues.push({
        message: integrity.listAnswerWrongKind(list.name),
        path: ['listEntries', key, 'value'],
      })
    else if (!answerFits(list.input, entry.value))
      issues.push({
        message: integrity.listAnswerTooMany(list.name),
        path: ['listEntries', key, 'value'],
      })

    // A choice from another column would put a word on this column that its own set does
    // not contain and that editing it could never change, which is the rule a benchmark and
    // a block already keep about a subject from another class.
    //
    // A choice that has gone altogether is deliberately not reported. Removing one is
    // refused while it is held, so the only way to arrive here is a merge, and the cell
    // declines to draw an answer it cannot resolve rather than the file declining to open.
    if (entry.value.kind === 'choose') {
      const fromElsewhere = entry.value.optionIds.some((optionId) => {
        const option = gb.listOptions[optionId]
        return option !== undefined && option.listId !== entry.listId
      })
      if (fromElsewhere)
        issues.push({
          message: integrity.listOptionElsewhere(list.name),
          path: ['listEntries', key, 'value', 'optionIds'],
        })
    }
  }

  // A block, whose only references now are the things it names.
  //
  // Nothing here refuses it for being orphaned, because it cannot be: a block says which
  // class it belongs to and when it happens, and needs no other row to exist. That check
  // used to be the important one -- a block whose week or whose day had gone was drawn
  // nowhere and reachable from nothing -- and moving recurrence onto the block removed the
  // thing that could go missing.
  for (const [id, blk] of Object.entries(gb.timeBlocks)) {
    // A subject or a pullout from another class would put that class's name on this
    // class's week and its minutes in this class's totals, which is the benchmark rule.
    if (blk.topic.subjectId !== undefined) {
      const subject = gb.subjects[blk.topic.subjectId]
      if (subject === undefined)
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.timeBlock, integrity.part.subject),
          path: ['timeBlocks', id, 'topic', 'subjectId'],
        })
      else if (subject.sectionId !== blk.sectionId)
        issues.push({
          message: integrity.blockSubjectElsewhere,
          path: ['timeBlocks', id, 'topic', 'subjectId'],
        })
    }
    if (blk.topic.pulloutId !== undefined) {
      const svc = gb.pullouts[blk.topic.pulloutId]
      if (svc === undefined)
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.timeBlock, integrity.part.pullout),
          path: ['timeBlocks', id, 'topic', 'pulloutId'],
        })
      else if (svc.sectionId !== blk.sectionId)
        issues.push({
          message: integrity.blockPulloutElsewhere,
          path: ['timeBlocks', id, 'topic', 'pulloutId'],
        })
    }

    // The adults on the block, checked the way its subject and its activity are: an adult
    // from another class would put that class's name on this class's week.
    for (const adultId of blk.adultIds) {
      const adult = gb.adults[adultId]
      if (adult === undefined)
        issues.push({
          message: integrity.refersToUnknown(integrity.thing.timeBlock, integrity.part.adult),
          path: ['timeBlocks', id, 'adultIds'],
        })
      else if (adult.sectionId !== blk.sectionId)
        issues.push({
          message: integrity.blockAdultElsewhere,
          path: ['timeBlocks', id, 'adultIds'],
        })
    }

    // That the students exist, as a behavior record checks the student it names. Not that
    // they are still enrolled in this class: a teacher taking a child off the roster must
    // not be a teacher who can no longer open their gradebook, so the resolver drops an
    // unenrolled name and the editor is where it is put right.
    if (
      blk.audience.kind === 'theseStudents' &&
      blk.audience.studentIds.some((sid) => !has(gb.students, sid))
    )
      issues.push({
        message: integrity.refersToUnknown(integrity.thing.timeBlock, integrity.part.student),
        path: ['timeBlocks', id, 'audience', 'studentIds'],
      })
  }

  // Students get no equivalent check on source, on purpose.
  //
  // Assignments belong to one class, so "the same Classroom work twice in one class" is
  // plainly wrong. Students are shared across the whole gradebook, and two students can
  // end up carrying one source honestly: a class template landing next to an imported
  // roster matches students by name, so one child spelled "Alexander" in one and "Alex"
  // in the other becomes two records. Refusing that here would mean a gradebook that
  // saves and then cannot be opened again, which is far worse than two rows a teacher
  // can merge. planClassroomImport keeps the invariant on the way in instead.
  // Every map's key against the id on the row it holds, for the maps the checks above have
  // not already done it for.
  //
  // Two things were wrong with the version that spread seven maps into one object. The path
  // it reported was the bare id, and that path is read rather than only printed: bringing
  // two copies together resolves a complaint to the row it is about, so an id with no map
  // in front of it is a complaint it cannot place. And which seven they were was written
  // here by hand, so a map added to the schema was a map nothing checked -- the coverage
  // happened to be complete, and nothing was keeping it that way.
  //
  // Driven from the list of maps instead, which is itself checked against the shape, so a
  // new map is checked from the day it exists. A row keyed by what it is about rather than
  // by an id -- a mark, a screener result -- carries no id field and has its own check
  // above.
  //
  // Said once per row. Where a check above has already reported this very row, that one
  // keeps its own wording and this adds nothing; which maps those are is read off the
  // issues rather than from a second list here, because a second list would drift.
  for (const map of ENTITY_MAPS) {
    for (const [id, row] of Object.entries(gb[map] as Record<string, { id?: string }>)) {
      if (row.id === undefined || row.id === id) continue
      if (issues.some((issue) => issue.path[0] === map && issue.path[1] === id)) continue
      issues.push({ message: integrity.keyMismatch(integrity.thing.entity), path: [map, id] })
    }
  }

  return issues
}

export const Gradebook = GradebookShape.superRefine((gb, ctx) => {
  for (const issue of checkReferences(gb)) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path })
  }
})
export type Gradebook = z.infer<typeof Gradebook>
