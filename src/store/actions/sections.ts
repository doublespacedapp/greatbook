import { type Instant, isWithin } from '@/domain/dates'
import { pruneLoneGroups } from '@/domain/copies'
import { nextSortOrder, nextSortOrderIn } from '@/domain/order'
import {
  defaultCategories,
  defaultContactMethodNames,
  defaultTerms,
  defaultGradingPolicy,
  defaultLetterScale,
  defaultMasteryScale,
} from '@/domain/defaults'
import {
  type ClassBundle,
  type ClassParts,
  type InsertOptions,
  extractClass,
  insertClass,
} from '@/domain/transfer'
import { type SectionId, type SubjectId, type TermId, newId } from '@/domain/ids'
import type {
  GradingPolicy,
  HideableTab,
  Section,
  Subject,
  TabBar,
  TabKey,
  Term,
} from '@/domain/schema'
import { applyTabOrder, defaultTabBar, isTabOn, tabBarFor, withTabShown } from '@/domain/tabs'
import { removeBehaviorsForSection } from './behaviors'
import { removeListsForSection } from './lists'
import { removeContactsForSection, seedContactMethods } from './contacts'
import { removeBenchmark, removeBenchmarksForSection } from './benchmarks'
import { removeBlocksForSubject, removeScheduleForSection } from './schedule'
import { removeStudentFromSection } from './students'
import { forgetPlannedWork, untagPlans } from './plan'
import { type Draft, touch } from './shared'

// Classes, the grading periods each one keeps, and the subjects they teach.

export type NewSection = {
  name: string
  gradeLevel?: Section['gradeLevel']
  gradingPolicy?: Partial<GradingPolicy>
  // The class's bar. Absent means the bar a new class starts with, which is what the
  // wizard sends when a teacher leaves it alone.
  tabs?: TabBar
}

export function addSection(gb: Draft, input: NewSection, at: Instant): SectionId {
  const id = newId.section()
  const letter = defaultLetterScale(id)
  const mastery = defaultMasteryScale(id)
  gb.scales[letter.id] = letter
  gb.scales[mastery.id] = mastery
  for (const category of defaultCategories(id)) gb.categories[category.id] = category
  // Grading periods arrive with the class, the same as its categories and scales, because
  // they belong to it. A class with none would have nowhere to put an assignment.
  //
  // Copied from whichever class already has some rather than starting from the calendar
  // again, so a teacher who set their quarters up once in August does not set them up
  // again for every class they add afterwards. Nothing joins the two sets: cutting the
  // second class to two semesters leaves the first with its four.
  for (const term of startingTerms(gb, id, at)) gb.terms[term.id] = term
  const section: Section = {
    id,
    name: input.name,
    ...(input.gradeLevel === undefined ? {} : { gradeLevel: input.gradeLevel }),
    gradingPolicy: {
      ...defaultGradingPolicy(letter.id, mastery.id),
      ...(input.gradingPolicy ?? {}),
      letterScaleId: letter.id,
      masteryScaleId: mastery.id,
    },
    tabs: input.tabs ?? defaultTabBar(),
    sortOrder: nextSortOrder(gb.sections),
    createdAt: at,
  }
  gb.sections[id] = section
  touch(gb, at)
  return id
}

export function updateSection(
  gb: Draft,
  sectionId: SectionId,
  patch: Partial<Omit<Section, 'id' | 'createdAt'>>,
  at: Instant,
): void {
  const section = gb.sections[sectionId]
  if (section === undefined) return
  Object.assign(section, patch)
  touch(gb, at)
}

// Sets a class's grade level, or takes it away when there is none. A patch through
// updateSection cannot remove a field, so clearing one is its own action.
export function setGradeLevel(
  gb: Draft,
  sectionId: SectionId,
  gradeLevel: Section['gradeLevel'],
  at: Instant,
): void {
  const section = gb.sections[sectionId]
  if (section === undefined) return
  if (gradeLevel === undefined) delete section.gradeLevel
  else section.gradeLevel = gradeLevel
  touch(gb, at)
}

export function updateGradingPolicy(
  gb: Draft,
  sectionId: SectionId,
  patch: Partial<GradingPolicy>,
  at: Instant,
): void {
  const section = gb.sections[sectionId]
  if (section === undefined) return
  Object.assign(section.gradingPolicy, patch)
  touch(gb, at)
}

// Switching one tab on or off.
//
// The tab is a HideableTab, so switching Setup off is not a call this app can make: a
// class with no Setup tab has nowhere to turn anything back on, and the type is a better
// place to say so than a guard every caller has to remember.
//
// Reconciled before it is written, so a class whose stored bar predates a tab takes the
// write rather than quietly dropping it.
export function setTabShown(
  gb: Draft,
  sectionId: SectionId,
  tab: HideableTab,
  shown: boolean,
  at: Instant,
): void {
  const section = gb.sections[sectionId]
  if (section === undefined) return
  const wasOff = !isTabOn(section, tab)
  section.tabs = withTabShown(tabBarFor(section), tab, shown)
  // Turning the contacts tab on hands the class a starter list of methods, so a teacher
  // arrives at a tab they can use rather than at an empty one and a setup screen. Only on
  // the way on, and only where the class has none: a teacher who turned the tab off and on
  // again finds the list they last had, not a second copy of the defaults on top of it.
  if (tab === 'contacts' && wasOff && shown)
    seedContactMethods(gb, sectionId, defaultContactMethodNames, at)
  touch(gb, at)
}

// The bar rearranged. Takes the whole order, which is what useReorder hands back and
// what reorderLists and the rest of the reordering actions take.
export function reorderTabs(
  gb: Draft,
  sectionId: SectionId,
  order: readonly TabKey[],
  at: Instant,
): void {
  const section = gb.sections[sectionId]
  if (section === undefined) return
  section.tabs = applyTabOrder(tabBarFor(section), order)
  touch(gb, at)
}

export function removeSection(gb: Draft, sectionId: SectionId, at: Instant): void {
  const studentIds = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === sectionId)
    .map((e) => e.studentId)
  for (const studentId of studentIds) removeStudentFromSection(gb, sectionId, studentId, at)
  for (const [id, a] of Object.entries(gb.assignments))
    if (a.sectionId === sectionId) delete gb.assignments[id]
  for (const [id, s] of Object.entries(gb.subjects))
    if (s.sectionId === sectionId) delete gb.subjects[id]
  for (const [id, s] of Object.entries(gb.standards))
    if (s.sectionId === sectionId) delete gb.standards[id]
  for (const [id, c] of Object.entries(gb.categories))
    if (c.sectionId === sectionId) delete gb.categories[id]
  for (const [id, s] of Object.entries(gb.scales))
    if (s.sectionId === sectionId) delete gb.scales[id]
  for (const [id, t] of Object.entries(gb.terms)) if (t.sectionId === sectionId) delete gb.terms[id]
  for (const [id, r] of Object.entries(gb.reports))
    if (r.sectionId === sectionId) delete gb.reports[id]
  removeBenchmarksForSection(gb, sectionId)
  removeBehaviorsForSection(gb, sectionId)
  removeContactsForSection(gb, sectionId)
  removeScheduleForSection(gb, sectionId)
  removeListsForSection(gb, sectionId)
  delete gb.sections[sectionId]
  pruneReportCards(gb)
  // Work this class shared with another is now in one class, and says so by being in no
  // group. Nothing is broken by a group left standing -- a group names no row -- but the
  // interface would report one class as several.
  pruneLoneGroups(gb.assignments)
  pruneLoneGroups(gb.benchmarks)
  pruneLoneGroups(gb.benchmarkWindows)
  touch(gb, at)
}

// Duplicating is a class lifted out and written back in. The same pair of functions
// serves a template saved to a file, so the two can never drift apart.
export function duplicateSection(
  gb: Draft,
  sectionId: SectionId,
  // link asks for the work to be kept in step with the class it came from rather than
  // copied and left alone, per part. The only insert path that can offer it: both classes
  // are here to be edited together.
  choices: { name: string; link?: InsertOptions['link'] } & ClassParts,
  at: Instant,
): SectionId | undefined {
  const { name, link, ...parts } = choices
  const bundle = extractClass(gb, sectionId, parts, at)
  if (bundle === undefined) return undefined
  const created = insertClass(gb, bundle, { name, parts, link }, at)
  touch(gb, at)
  return created
}

// A class from a template file, or from another gradebook.
export function addSectionFromBundle(
  gb: Draft,
  bundle: ClassBundle,
  options: { name: string } & ClassParts,
  at: Instant,
): SectionId {
  const { name, ...parts } = options
  const created = insertClass(gb, bundle, { name, parts }, at)
  touch(gb, at)
  return created
}

export function upsertTerm(
  gb: Draft,
  term: Omit<Term, 'id' | 'sortOrder'> & { id?: TermId },
  at: Instant,
): TermId {
  const id = term.id ?? newId.term()
  const existing = gb.terms[id]
  gb.terms[id] = {
    ...term,
    id,
    sortOrder: existing?.sortOrder ?? nextSortOrderIn(gb.terms, term.sectionId),
  }
  touch(gb, at)
  return id
}

// Removed whatever sits inside its dates, down to the last one.
//
// It used to be refused while an assignment or a report card was in it, back when both
// pointed at it by id. Neither does now: an assignment belongs to whichever period its due
// date falls in, and a report card is a report on a report. So there is no reference to
// break, nothing is lost with the period, and adding one back with the same dates puts
// everything where it was -- which is why a class may now have none at all.
export function removeTerm(gb: Draft, termId: TermId, at: Instant): boolean {
  if (gb.terms[termId] === undefined) return false
  delete gb.terms[termId]
  touch(gb, at)
  return true
}

// How much sits in a grading period, for a list that says what a teacher is about to
// leave outside every period. It no longer decides whether the period may go.
//
// Work only: a report card is about a report now, not about a period, so deleting a period
// takes no card with it.
export function termUseCount(gb: Draft, termId: TermId): number {
  const term = gb.terms[termId]
  if (term === undefined) return 0
  return Object.values(gb.assignments).filter(
    (a) => a.sectionId === term.sectionId && isWithin(a.dueDate, term.startDate, term.endDate),
  ).length
}

export function upsertSubject(
  gb: Draft,
  subject: Omit<Subject, 'id' | 'sortOrder'> & { id?: SubjectId },
  at: Instant,
): SubjectId {
  const id = subject.id ?? newId.subject()
  const existing = gb.subjects[id]
  gb.subjects[id] = {
    ...subject,
    id,
    sortOrder: existing?.sortOrder ?? nextSortOrderIn(gb.subjects, subject.sectionId),
  }
  touch(gb, at)
  return id
}

export function removeSubject(gb: Draft, subjectId: SubjectId, at: Instant): void {
  delete gb.subjects[subjectId]
  // Work tagged with the subject goes with it, so nothing is left pointing at a
  // subject that is gone. Undo puts all of it back.
  // A plan keeps its own cleanup here, as it does wherever a standard or a piece of work
  // is deleted. The plan picker offers the whole class's work rather than one subject's,
  // so a lesson on a Math block may name a Reading assignment: removeBlocksForSubject
  // below only reaches plans on this subject's own blocks, and what it does not reach
  // would be a plan naming work the document no longer has, which checkReferences refuses.
  for (const standard of Object.values(gb.standards)) {
    if (standard.subjectId !== subjectId) continue
    untagPlans(gb, standard.id, at)
    delete gb.standards[standard.id]
  }
  for (const assignment of Object.values(gb.assignments)) {
    if (assignment.subjectId !== subjectId) continue
    for (const [key, score] of Object.entries(gb.scores))
      if (score.assignmentId === assignment.id) delete gb.scores[key]
    forgetPlannedWork(gb, assignment.id, at)
    delete gb.assignments[assignment.id]
  }
  // The blocks that taught it go too, for the reason the work does: a block whose subject
  // is gone has nothing left to be. See removeBlocksForSubject.
  removeBlocksForSubject(gb, subjectId)
  // A benchmark belongs to one subject, so it goes with it, and the standards it tagged
  // went too. Its sittings and results go with the test.
  for (const benchmark of Object.values(gb.benchmarks)) {
    if (benchmark.subjectId !== subjectId) continue
    removeBenchmark(gb, benchmark.id, at)
  }
  pruneReportCards(gb)
  touch(gb, at)
}

// Drops report card entries whose subject is gone, and cards left with nothing.
function pruneReportCards(gb: Draft): void {
  for (const [id, card] of Object.entries(gb.reportCards)) {
    // A card whose report has gone with the class is a document about nothing.
    if (gb.reports[card.reportId] === undefined) {
      delete gb.reportCards[id]
      continue
    }
    card.subjects = card.subjects.filter((s) => gb.subjects[s.subjectId] !== undefined)
    if (card.subjects.length === 0 && card.overallComment === undefined) delete gb.reportCards[id]
  }
}

// The grading periods a brand new class starts with.
//
// Whatever the gradebook's other classes already use, if any: a teacher who set their
// quarters up in August should not set them up again in September. The dates carry over,
// the ids do not, so the two classes can drift apart afterwards.
//
// Falling back to the default four when this is the first class means the year has to be
// worked out from somewhere, and the school year label is the only thing that knows it.
function startingTerms(gb: Draft, sectionId: SectionId, at: Instant): Term[] {
  const existing = Object.values(gb.terms).sort((a, b) => a.sortOrder - b.sortOrder)
  const model = existing.filter((t) => t.sectionId === existing[0]?.sectionId)
  if (model.length > 0) {
    return model.map((t, i) => ({
      ...t,
      id: newId.term(),
      sectionId,
      sortOrder: i,
    }))
  }
  return defaultTerms(sectionId, startYearOf(gb, at))
}

// The calendar year the school year starts in, read off the label the gradebook carries
// ("2026-27"). Falls back to the year the class is being added in, which is right in
// August and wrong in May -- and a teacher adding their first class in May is going to
// set the dates themselves anyway.
function startYearOf(gb: Draft, at: Instant): number {
  const first = Number(gb.schoolYear.slice(0, 4))
  return Number.isInteger(first) ? first : new Date(at).getFullYear()
}
