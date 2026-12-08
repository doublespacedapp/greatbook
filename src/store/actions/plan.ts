import type { CalendarDate, Instant } from '@/domain/dates'
import { lessonKey } from '@/domain/ids'
import type { AssignmentId, LessonKey, SectionId, StandardId, TimeBlockId } from '@/domain/ids'
import type { Lesson } from '@/domain/schema'

import { type Draft, touch } from './shared'

// Writing down what a block is doing on a date.
//
// Every one of these is keyed by the block and the date, so nothing here has to look a row
// up by scanning: the caller already holds both halves of the name. That is the whole
// reason a lesson has no id of its own -- see LessonKey.

// The row for one meeting, made if it is not there yet.
//
// Not exported. A lesson that exists but says nothing is a row the document is better
// without, so every caller goes through one of the writers below and every writer ends by
// asking dropIfItSaysNothing whether what it just made was worth keeping.
function lessonFor(
  gb: Draft,
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  at: Instant,
): Lesson {
  const key = lessonKey(timeBlockId, date)
  const already = gb.lessons[key]
  if (already !== undefined) {
    // Stamped on the way out, the way dayFor stamps a day: every caller is about to write
    // to the row it gets back, and createdAt alone would go on saying the morning the plan
    // was first opened. See Lesson.updatedAt.
    already.updatedAt = at
    return already
  }
  const lesson: Lesson = {
    key,
    sectionId,
    timeBlockId,
    date,
    standardIds: [],
    assignmentIds: [],
    createdAt: at,
    updatedAt: at,
  }
  gb.lessons[key] = lesson
  return lesson
}

// A plan that holds nothing worth keeping is taken away again.
//
// The call a day plan already makes, and for the reason it gives: a row saying "this
// Tuesday's Math has no objective, no activities, no standards and set no
// work" is a row that says nothing, and every screen would draw the same thing with it
// gone. Cleared here so that typing a sentence and deleting it again leaves the document
// as it was rather than littering it with a row per block a teacher happened to open.
function dropIfItSaysNothing(gb: Draft, key: LessonKey): void {
  const lesson = gb.lessons[key]
  if (lesson === undefined) return
  if (said(lesson.objective) || said(lesson.activities)) return
  if (lesson.standardIds.length > 0) return
  if (lesson.assignmentIds.length > 0) return
  delete gb.lessons[key]
}

function said(text: string | undefined): boolean {
  return text !== undefined && text.trim() !== ''
}

// The cleanups a removal elsewhere owes the plans.
//
// The reference table in schema/references.ts says what a dangling plan should become, and
// the merge reads it -- but a teacher deleting something in front of them never goes
// through the merge, so the delete actions have to do it themselves. That is the
// arrangement every other cascade in this app already has: removeAssignment deletes its own
// marks, removeStandard untags its own work.
//
// It matters more here than it would for a row nothing checks. A plan naming a block, a
// standard or an assignment the document does not have is refused by checkReferences, so a
// missed cleanup is not an untidy document -- it is a gradebook that saves and then will
// not open.

// Every plan for a block, for when the block goes. A plan is one meeting of one block:
// without the block there is no meeting for it to be about.
export function dropPlansForBlock(gb: Draft, timeBlockId: TimeBlockId): void {
  for (const [key, lesson] of Object.entries(gb.lessons))
    if (lesson.timeBlockId === timeBlockId) delete gb.lessons[key]
}

// Every plan a class holds, for when the class goes.
export function dropPlansForSection(gb: Draft, sectionId: SectionId): void {
  for (const [key, lesson] of Object.entries(gb.lessons))
    if (lesson.sectionId === sectionId) delete gb.lessons[key]
}

// The tag goes and the plan stays, which is what an assignment's standards already do: a
// framework re-imported under new codes must not delete a term of planning.
export function untagPlans(gb: Draft, standardId: StandardId, at: Instant): void {
  for (const lesson of Object.values(gb.lessons)) {
    if (!lesson.standardIds.includes(standardId)) continue
    lesson.standardIds = lesson.standardIds.filter((id) => id !== standardId)
    // Only the rows this actually changed, and each of them stamped. A lesson is keyed by
    // its content, so an untouched row must keep the time it had -- restamping the whole
    // map would tell a removal note that every plan in the book is newer than it is.
    lesson.updatedAt = at
  }
}

// The mention goes and the plan stays, for the reason the tag does: deleting a piece of
// work is an ordinary thing to do and must not take the lesson it was set at.
export function forgetPlannedWork(gb: Draft, assignmentId: AssignmentId, at: Instant): void {
  for (const lesson of Object.values(gb.lessons)) {
    if (!lesson.assignmentIds.includes(assignmentId)) continue
    lesson.assignmentIds = lesson.assignmentIds.filter((id) => id !== assignmentId)
    lesson.updatedAt = at
  }
}

// Carries plans from one block onto another, for the splits the schedule makes.
//
// Three edits split a repeating block in two: moving this occurrence and the rest on a
// week, changing this one and the rest, and changing just this one. Each ends the old row
// the day before and puts a new row in its place, and the plans stayed on the old block --
// which no longer reaches those dates, so a teacher who slid a term on a week found every
// lesson they had written silently gone from the planbook. The rows were still in the
// document and could never be drawn again.
//
// Positional rather than by date, because the dates need not match: "move the rest on a
// week" shifts them, and what a teacher means by it is that the lesson planned for the
// first meeting now happens at the first meeting of the moved block. The caller works out
// the two lists and pairs them up; this only moves the rows.
export function carryPlans(
  gb: Draft,
  fromBlockId: TimeBlockId,
  toBlockId: TimeBlockId,
  pairs: readonly (readonly [CalendarDate, CalendarDate])[],
  at: Instant,
): void {
  // Read and lift every row before writing any of them. The source and the target can be
  // the same block at shifted dates, so a row written early would be read again as a
  // source and dragged along a second time.
  const lifted = pairs
    .map(([was, now]) => ({ now, row: gb.lessons[lessonKey(fromBlockId, was)] }))
    .filter((m): m is { now: CalendarDate; row: Lesson } => m.row !== undefined)
  for (const m of lifted) delete gb.lessons[m.row.key]
  for (const m of lifted) {
    const key = lessonKey(toBlockId, m.now)
    // Dated now, not when the plan was first written. The row lands under a key it has
    // never had before, and a note about a removal at that key would otherwise be younger
    // than the plan arriving under it and swallow it. See Lesson.updatedAt.
    gb.lessons[key] = { ...m.row, key, timeBlockId: toBlockId, date: m.now, updatedAt: at }
  }
}

// Which of the two boxes is being written.
//
// One action taking the field rather than two nearly identical ones, because the two differ
// in nothing but the name: each is a plain string a teacher types, each empties to nothing,
// and each leaves the row droppable when the other is empty too.
export type LessonField = 'objective' | 'activities'

export function setLessonText(
  gb: Draft,
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  field: LessonField,
  text: string,
  at: Instant,
): void {
  const lesson = lessonFor(gb, sectionId, timeBlockId, date, at)
  if (text.trim() === '') delete lesson[field]
  else lesson[field] = text
  dropIfItSaysNothing(gb, lesson.key)
  touch(gb, at)
}

export function setLessonStandards(
  gb: Draft,
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  standardIds: readonly StandardId[],
  at: Instant,
): void {
  const lesson = lessonFor(gb, sectionId, timeBlockId, date, at)
  lesson.standardIds = [...standardIds]
  dropIfItSaysNothing(gb, lesson.key)
  touch(gb, at)
}

// Records that a piece of work was set at this meeting.
//
// Additive and idempotent, because it is called from the moment an assignment is saved
// from the panel: saving the same one twice must not name it twice, and nothing else in
// the app is in a position to notice that it had.
export function noteWorkSetHere(
  gb: Draft,
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  assignmentId: AssignmentId,
  at: Instant,
): void {
  const lesson = lessonFor(gb, sectionId, timeBlockId, date, at)
  if (!lesson.assignmentIds.includes(assignmentId)) lesson.assignmentIds.push(assignmentId)
  touch(gb, at)
}

export function forgetWorkSetHere(
  gb: Draft,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  assignmentId: AssignmentId,
  at: Instant,
): void {
  const key = lessonKey(timeBlockId, date)
  const lesson = gb.lessons[key]
  if (lesson === undefined) return
  lesson.assignmentIds = lesson.assignmentIds.filter((id) => id !== assignmentId)
  // Stamped, because the row is keyed by its content: the key a teacher reaches by
  // planning this block on this date again is the key a removal note may already have
  // been written about, and the stamp is what says the row is the newer of the two. A
  // change that left the old time on it would leave the row still looking older than the
  // note, and the note would take it.
  lesson.updatedAt = at
  dropIfItSaysNothing(gb, key)
  touch(gb, at)
}

export function clearLesson(gb: Draft, timeBlockId: TimeBlockId, date: CalendarDate, at: Instant) {
  delete gb.lessons[lessonKey(timeBlockId, date)]
  touch(gb, at)
}

// One meeting, named by the block and the date. What a drag carries.
export type Meeting = { timeBlockId: TimeBlockId; date: CalendarDate }

// Moves a plan onto another meeting, replacing whatever was written there.
//
// This is a drag: a teacher picks a card up and puts it on the meeting they mean, so the
// destination is chosen rather than worked out. It replaced a button that slid a lesson to
// the block's next meeting and pushed the run of plans after it along -- which was a rule
// nobody could see the consequence of before pressing it, and which decided for the teacher
// where the lesson was going.
//
// Replaces rather than merges. Two plans cannot share a meeting, and a merge would have to
// invent an order for two objectives; dropping onto a written card is a teacher saying
// "this lesson happens then instead", and the undo toast is the way back.
//
// What moves is the writing and the standards. What stays is the work: an assignment set at
// a meeting really was set then, and its due date is a date a teacher chose, so carrying it
// along would rewrite history to match a plan that changed.
//
// Returns whether anything moved, so the caller can stay quiet when nothing did -- a card
// dropped on itself, or dragged from a meeting with nothing written in it.
export function movePlanTo(
  gb: Draft,
  sectionId: SectionId,
  from: Meeting,
  to: Meeting,
  at: Instant,
): boolean {
  if (from.timeBlockId === to.timeBlockId && from.date === to.date) return false
  const moving = gb.lessons[lessonKey(from.timeBlockId, from.date)]
  if (moving === undefined) return false

  // Read off before anything is written, because the source and the target can be the same
  // row's neighbours and a half-written draft is not what should land.
  const carried = {
    objective: moving.objective,
    activities: moving.activities,
    standardIds: [...moving.standardIds],
  }

  const target = lessonFor(gb, sectionId, to.timeBlockId, to.date, at)
  target.standardIds = carried.standardIds
  for (const field of ['objective', 'activities'] as const) {
    const text = carried[field]
    if (text === undefined) delete target[field]
    else target[field] = text
  }
  dropIfItSaysNothing(gb, target.key)

  // The meeting it came off keeps whatever the date owns -- the work it set -- and loses
  // the writing.
  const emptied = gb.lessons[lessonKey(from.timeBlockId, from.date)]
  if (emptied !== undefined) {
    delete emptied.objective
    delete emptied.activities
    emptied.standardIds = []
    // Stamped for the reason forgetWorkSetHere is: the row is keyed by its content, and
    // emptying it is a write like any other.
    emptied.updatedAt = at
    dropIfItSaysNothing(gb, emptied.key)
  }

  touch(gb, at)
  return true
}
