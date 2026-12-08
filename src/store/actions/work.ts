import { type ScoreInput, convertScoreValue, sameScoreType } from '@/domain/compute'
import {
  type AssignmentParts,
  assignmentGroup,
  assignmentPartsFor,
  nextCopyName,
  pruneLoneGroups,
} from '@/domain/copies'
import type { Instant } from '@/domain/dates'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import {
  type AssignmentId,
  type CategoryId,
  type SectionId,
  type StudentId,
  newId,
  scoreKey,
} from '@/domain/ids'
import type { Assignment, ScoreType } from '@/domain/schema'
import { findOrCreateCategory } from './curriculum'
import { forgetPlannedWork } from './plan'
import { type Draft, copyOf, touch } from './shared'

// Assignments and the scores on them.

export type NewAssignment = Omit<Assignment, 'id' | 'sortOrder' | 'createdAt' | 'copyGroupId'>

export function addAssignment(gb: Draft, input: NewAssignment, at: Instant): AssignmentId {
  const assignment: Assignment = {
    ...input,
    id: newId.assignment(),
    // Within the class, not across the gradebook. The grid draws its columns in this
    // order now, so a count over every class at once would have put each new piece of
    // work somewhere arbitrary among the ones already there.
    //
    // At the end of its own class, wherever it is due. That is the cost of the order
    // being the teacher's: the grid cannot both keep where they put things and slot new
    // work in by date, and a column that moved itself would be the worse surprise.
    sortOrder: nextSortOrderIn(gb.assignments, input.sectionId),
    createdAt: at,
  }
  gb.assignments[assignment.id] = assignment
  touch(gb, at)
  return assignment.id
}

// The same assignment again in the same class, as a second piece of work.
//
// For the quiz given every Friday and the essay set again next term: what it is scored
// out of, where it is filed and what it is tagged with are the parts worth not retyping.
// With the scores it is a second copy of what the class did, for a teacher who wants to
// regrade one a different way and keep the first.
//
// It belongs to no group of copies, whatever the original belongs to. A group is the same
// work kept in several classes, where editing one edits them all, and two members in one
// class would be two rows a single save writes over each other. It is not the piece of
// work Google Classroom sent either, so it does not carry that mark: one class holding
// two rows from the same Classroom assignment is something the gradebook refuses to open.
// And it is in no lesson plan, since planning the original was not planning this.
export function duplicateAssignment(
  gb: Draft,
  assignmentId: AssignmentId,
  opts: { withScores: boolean },
  at: Instant,
): AssignmentId | undefined {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return undefined
  const copyId = newId.assignment()
  const copy: Assignment = {
    ...copyOf(assignment),
    id: copyId,
    title: nextCopyName(
      assignment.title,
      Object.values(gb.assignments)
        .filter((a) => a.sectionId === assignment.sectionId)
        .map((a) => a.title),
    ),
    sortOrder: nextSortOrderIn(gb.assignments, assignment.sectionId),
    createdAt: at,
  }
  delete copy.copyGroupId
  delete copy.source
  gb.assignments[copyId] = copy

  if (opts.withScores) {
    for (const score of Object.values(gb.scores)) {
      if (score.assignmentId !== assignmentId) continue
      // Under the key the copy's own scores go by, and written now: a score is found by
      // whose it is and what for, and when it was written is what says it is newer than
      // any note that a score once at this key was removed.
      const key = scoreKey(score.studentId, copyId)
      gb.scores[key] = { ...copyOf(score), key, assignmentId: copyId, updatedAt: at }
    }
  }

  touch(gb, at)
  return copyId
}

// The order the teacher dragged the columns into. Scoped to the class, the way a list's
// columns are: two classes arrange their own work.
export function reorderAssignments(
  gb: Draft,
  sectionId: SectionId,
  orderedIds: AssignmentId[],
  at: Instant,
): void {
  const own = Object.fromEntries(
    Object.entries(gb.assignments).filter(([, a]) => a.sectionId === sectionId),
  )
  applyOrder(own, orderedIds)
  touch(gb, at)
}

export function updateAssignment(
  gb: Draft,
  assignmentId: AssignmentId,
  patch: Partial<Omit<Assignment, 'id' | 'createdAt'>>,
  at: Instant,
): void {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return
  Object.assign(assignment, patch)
  touch(gb, at)
}

// Takes an assignment out of the one class it is in, with the scores on it.
//
// Deliberately one class even when the same work is kept in several. An edit is undone by
// editing again, so it reaches every copy; erased scores are not, so nothing here crosses
// a class boundary. A teacher who wants the work gone everywhere says so a class at a
// time, which is slower and cannot go wrong in a class they were not looking at.
export function removeAssignment(gb: Draft, assignmentId: AssignmentId, at: Instant): void {
  for (const [key, s] of Object.entries(gb.scores))
    if (s.assignmentId === assignmentId) delete gb.scores[key]
  // The plans that recorded setting it keep going without it, the way a standard's tag
  // comes off the work rather than taking the work. A plan left naming deleted work is
  // refused by checkReferences, so this is what stops a delete making a gradebook that
  // saves and then will not open.
  forgetPlannedWork(gb, assignmentId, at)
  delete gb.assignments[assignmentId]
  pruneLoneGroups(gb.assignments)
  touch(gb, at)
}

// The names this assignment is described by, which is how another class's own subject,
// category and scale are found. See src/domain/copies.ts.
function wantedFrom(
  gb: Draft,
  input: NewAssignment,
  options: CopyOptions,
): Parameters<typeof assignmentPartsFor>[2] {
  return {
    newCategory: options.newCategory === true,
    subject: gb.subjects[input.subjectId]?.name ?? '',
    category: gb.categories[input.categoryId]?.name ?? '',
    scale:
      input.scoreType.kind === 'masteryLevel'
        ? gb.scales[input.scoreType.scaleId]?.name
        : undefined,
    standardIds: [...input.standardIds],
  }
}

// What the caller knows about this save that the form's fields do not say.
export type CopyOptions = {
  // The category was added from the panel this is being saved from, moments ago. A ticked
  // class that has no category by that name is given one, with no weight, rather than
  // being left out. See categoryFor in src/domain/copies.ts for why only then.
  newCategory?: boolean | undefined
}

function withParts(
  input: NewAssignment,
  sectionId: SectionId,
  parts: AssignmentParts,
  categoryId: CategoryId,
): NewAssignment {
  return {
    ...input,
    sectionId,
    subjectId: parts.subjectId,
    categoryId,
    standardIds: parts.standardIds,
    scoreType:
      input.scoreType.kind === 'masteryLevel' && parts.scaleId !== undefined
        ? { kind: 'masteryLevel', scaleId: parts.scaleId }
        : input.scoreType,
  }
}

// This assignment as one class would hold it, or undefined when that class has nothing to
// hang it from. The class the form was filled in for needs no resolving: its ids are the
// ones already in the form.
function draftFor(
  gb: Draft,
  input: NewAssignment,
  sectionId: SectionId,
  wanted: Parameters<typeof assignmentPartsFor>[2],
  at: Instant,
): NewAssignment | undefined {
  if (sectionId === input.sectionId) return input
  const parts = assignmentPartsFor(gb, sectionId, wanted)
  if (!parts.ok) return undefined
  // Resolved with no category only where the caller said the category is new, which is
  // the one case a class is given a category it did not have.
  const categoryId =
    parts.value.categoryId ?? findOrCreateCategory(gb, sectionId, wanted.category, at)
  return categoryId === undefined ? undefined : withParts(input, sectionId, parts.value, categoryId)
}

// The same work in several classes at once, each class holding its own copy.
//
// A class that has nothing to hang the work from is left out rather than given another
// class's subject or category. The interface says so before the teacher presses Add, so
// arriving here with such a class is unusual; it is skipped rather than refused, because
// the answer to "one of these five will not take it" is the other four.
export function addAssignmentToClasses(
  gb: Draft,
  input: NewAssignment,
  sectionIds: readonly SectionId[],
  at: Instant,
  options: CopyOptions = {},
): AssignmentId[] {
  const wanted = wantedFrom(gb, input, options)
  const drafts = sectionIds
    .map((sectionId) => draftFor(gb, input, sectionId, wanted, at))
    .filter((draft): draft is NewAssignment => draft !== undefined)
  // Minted only once it is worth having, and only after the classes that could not take
  // the work have dropped out: one copy in one class is not kept in step with anything.
  const group = drafts.length > 1 ? newId.copyGroup() : undefined
  return drafts.map((draft) => {
    const id = addAssignment(gb, draft, at)
    const row = gb.assignments[id]
    if (group !== undefined && row !== undefined) row.copyGroupId = group
    return id
  })
}

// The save behind the class picker: which classes hold this work, and what it now says.
//
// One function rather than three, because a teacher pressing Save has done all three
// things at once -- edited the work, ticked a class, unticked another -- and the group has
// to be settled after all of them rather than part way through.
export function setAssignmentClasses(
  gb: Draft,
  assignmentId: AssignmentId,
  input: NewAssignment,
  sectionIds: readonly SectionId[],
  at: Instant,
  options: CopyOptions = {},
): void {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return
  const wanted = wantedFrom(gb, input, options)
  const members = assignmentGroup(gb, assignment)
  const previous = assignment.copyGroupId
  // What holds this work once the save is done, which is what decides whether there is a
  // group at all. Collected as it goes rather than looked up afterwards, so nothing else
  // in the ticked classes can be mistaken for a copy of this.
  const holding: AssignmentId[] = []

  for (const member of members) {
    if (!sectionIds.includes(member.sectionId)) {
      removeAssignment(gb, member.id, at)
      continue
    }
    // Resolved against its own class every save, so that a copy never ends up naming the
    // class the teacher happened to be looking at while typing. A class that has stopped
    // being able to hold the work keeps what it had rather than losing it to an edit.
    // The draft already names this member's own class, so patching with it whole cannot
    // move a copy from the class that holds it.
    const draft = draftFor(gb, input, member.sectionId, wanted, at)
    if (draft !== undefined) {
      rescore(gb, member, draft.scoreType, at)
      updateAssignment(gb, member.id, draft, at)
    }
    holding.push(member.id)
  }

  const already = new Set(members.map((m) => m.sectionId))
  for (const sectionId of sectionIds) {
    if (already.has(sectionId)) continue
    const draft = draftFor(gb, input, sectionId, wanted, at)
    if (draft !== undefined) holding.push(addAssignment(gb, draft, at))
  }

  const group = holding.length > 1 ? (previous ?? newId.copyGroup()) : undefined
  for (const id of holding) {
    const row = gb.assignments[id]
    if (row === undefined) continue
    if (group === undefined) delete row.copyGroupId
    else row.copyGroupId = group
  }
  touch(gb, at)
}

// The marks already on one copy of an assignment, reread under the scoring it is about to
// be given.
//
// Before the patch and not after: updateAssignment is a blind assign, so once it has run
// the scoring that said what these numbers meant is gone and there is nothing to convert
// from. Per copy rather than once for the group, because every class resolves its own
// level scale and the same index is not the same level on two of them.
//
// A mark the new scoring cannot hold is cleared rather than left sitting there meaning
// something else. Only done / not done does this, and the panel asks first.
function rescore(gb: Draft, assignment: Assignment, to: ScoreType, at: Instant): void {
  if (sameScoreType(assignment.scoreType, to)) return
  for (const [key, score] of Object.entries(gb.scores)) {
    if (score.assignmentId !== assignment.id) continue
    // Missing and excused carry no number, so there is nothing to reread.
    if (score.status.kind !== 'scored') continue
    const converted = convertScoreValue(score.status, assignment.scoreType, to, gb.scales)
    if (converted === undefined) {
      delete gb.scores[key]
      continue
    }
    score.status = {
      kind: 'scored',
      value: converted.value,
      ...(converted.outOf === undefined ? {} : { outOf: converted.outOf }),
    }
    score.updatedAt = at
  }
}

export function applyScoreInput(
  gb: Draft,
  studentId: StudentId,
  assignmentId: AssignmentId,
  input: ScoreInput,
  at: Instant,
): void {
  const key = scoreKey(studentId, assignmentId)
  if (input.kind === 'clear') {
    delete gb.scores[key]
    touch(gb, at)
    return
  }
  const existing = gb.scores[key]
  gb.scores[key] = {
    key,
    studentId,
    assignmentId,
    status: input.status,
    late: input.late ?? existing?.late ?? false,
    updatedAt: at,
    ...(existing?.comment === undefined ? {} : { comment: existing.comment }),
  }
  touch(gb, at)
}

export function setLate(
  gb: Draft,
  studentId: StudentId,
  assignmentId: AssignmentId,
  late: boolean,
  at: Instant,
): void {
  const key = scoreKey(studentId, assignmentId)
  const existing = gb.scores[key]
  if (existing === undefined) {
    if (!late) return
    gb.scores[key] = {
      key,
      studentId,
      assignmentId,
      status: { kind: 'missing' },
      late: true,
      updatedAt: at,
    }
  } else {
    existing.late = late
    existing.updatedAt = at
  }
  touch(gb, at)
}

export function setScoreComment(
  gb: Draft,
  studentId: StudentId,
  assignmentId: AssignmentId,
  comment: string,
  at: Instant,
): void {
  const score = gb.scores[scoreKey(studentId, assignmentId)]
  if (score === undefined) return
  if (comment.trim() === '') delete score.comment
  else score.comment = comment
  score.updatedAt = at
  touch(gb, at)
}
