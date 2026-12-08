import type { Instant } from '@/domain/dates'
import { antecedentUseCount, behaviorUseCount, consequenceUseCount } from '@/domain/compute'
import {
  type AntecedentId,
  type BehaviorId,
  type BehaviorRecordId,
  type ConsequenceId,
  type SectionId,
  type StudentId,
  newId,
} from '@/domain/ids'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import type {
  Antecedent,
  Behavior,
  BehaviorKind,
  BehaviorRecord,
  Consequence,
} from '@/domain/schema'
import { type Draft, touch } from './shared'

// Behaviors: the names a class watches for, the antecedents beside them, and the record of
// what happened. Nothing here touches gb.scores, gb.assignments, or anything a grade is
// worked out from, and nothing in work.ts or benchmarks.ts touches these. The sets of
// functions not reaching into each other is what holds a behavior out of every grade.

// Names are matched on the trimmed text ignoring case, everywhere a name is looked for.
// A teacher typing "calling out" in a hurry means the "Calling out" already in the list.
function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

export type NewBehavior = Omit<Behavior, 'id' | 'sortOrder' | 'createdAt'>

export function addBehavior(gb: Draft, input: NewBehavior, at: Instant): BehaviorId {
  const behavior: Behavior = {
    ...input,
    name: input.name.trim(),
    id: newId.behavior(),
    sortOrder: nextSortOrderIn(gb.behaviors, input.sectionId),
    createdAt: at,
  }
  gb.behaviors[behavior.id] = behavior
  touch(gb, at)
  return behavior.id
}

// "Add new or choose from existing", as one function, because the picker cannot tell which
// the teacher meant until it has looked.
//
// An existing name keeps the kind it already has. Whether calling out is interfering is
// settled in the class's list, not in a box someone is filling in at the end of a lesson.
export function findOrCreateBehavior(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  kind: BehaviorKind,
  at: Instant,
): BehaviorId {
  const existing = Object.values(gb.behaviors).find(
    (b) => b.sectionId === sectionId && sameName(b.name, name),
  )
  if (existing !== undefined) return existing.id
  return addBehavior(gb, { sectionId, name, kind }, at)
}

// Renaming is the whole reason a name is an entity: one field changes and every record
// already written reads the new word.
//
// A rename onto a name the class already has is refused rather than merging the two.
// Merging is not something a teacher should discover by accident, and undo is one step
// that a reload ends. Returns false so the caller can say why nothing happened.
export function renameBehavior(
  gb: Draft,
  behaviorId: BehaviorId,
  name: string,
  at: Instant,
): boolean {
  const behavior = gb.behaviors[behaviorId]
  if (behavior === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.behaviors).some(
    (b) => b.id !== behaviorId && b.sectionId === behavior.sectionId && sameName(b.name, trimmed),
  )
  if (clash) return false
  behavior.name = trimmed
  touch(gb, at)
  return true
}

export function setBehaviorKind(
  gb: Draft,
  behaviorId: BehaviorId,
  kind: BehaviorKind,
  at: Instant,
): void {
  const behavior = gb.behaviors[behaviorId]
  if (behavior === undefined) return
  behavior.kind = kind
  touch(gb, at)
}

// Refused while anything still holds the name, rather than taking the records with it.
//
// This is removeTerm's rule rather than removeBenchmark's cascade, and it is the one place
// in this feature where the app's undo-instead-of-confirm habit gives way. A name used all
// year stands for a term of what a teacher watched happen, and an undo toast is a single
// step that a reload ends. Setup shows the count and offers a way to those records
// instead, so a refusal is not a dead end.
export function removeBehavior(gb: Draft, behaviorId: BehaviorId, at: Instant): boolean {
  if (behaviorUseCount(gb, behaviorId) > 0) return false
  if (gb.behaviors[behaviorId] === undefined) return false
  delete gb.behaviors[behaviorId]
  touch(gb, at)
  return true
}

export function reorderBehaviors(gb: Draft, orderedIds: readonly BehaviorId[], at: Instant): void {
  applyOrder(gb.behaviors, orderedIds)
  touch(gb, at)
}

export type NewAntecedent = Omit<Antecedent, 'id' | 'sortOrder' | 'createdAt'>

export function addAntecedent(gb: Draft, input: NewAntecedent, at: Instant): AntecedentId {
  const antecedent: Antecedent = {
    ...input,
    name: input.name.trim(),
    id: newId.antecedent(),
    sortOrder: nextSortOrderIn(gb.antecedents, input.sectionId),
    createdAt: at,
  }
  gb.antecedents[antecedent.id] = antecedent
  touch(gb, at)
  return antecedent.id
}

export function findOrCreateAntecedent(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): AntecedentId {
  const existing = Object.values(gb.antecedents).find(
    (a) => a.sectionId === sectionId && sameName(a.name, name),
  )
  if (existing !== undefined) return existing.id
  return addAntecedent(gb, { sectionId, name }, at)
}

export function renameAntecedent(
  gb: Draft,
  antecedentId: AntecedentId,
  name: string,
  at: Instant,
): boolean {
  const antecedent = gb.antecedents[antecedentId]
  if (antecedent === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.antecedents).some(
    (a) =>
      a.id !== antecedentId && a.sectionId === antecedent.sectionId && sameName(a.name, trimmed),
  )
  if (clash) return false
  antecedent.name = trimmed
  touch(gb, at)
  return true
}

// The same refusal as a behavior's, so a teacher learns one rule rather than two. Clearing
// the field on every record instead would lose less, but "delete works here and not there"
// is the kind of difference nobody remembers under pressure.
export function removeAntecedent(gb: Draft, antecedentId: AntecedentId, at: Instant): boolean {
  if (antecedentUseCount(gb, antecedentId) > 0) return false
  if (gb.antecedents[antecedentId] === undefined) return false
  delete gb.antecedents[antecedentId]
  touch(gb, at)
  return true
}

export function reorderAntecedents(
  gb: Draft,
  orderedIds: readonly AntecedentId[],
  at: Instant,
): void {
  applyOrder(gb.antecedents, orderedIds)
  touch(gb, at)
}

// The antecedent's five functions again, for the list on the other side of the record.
// Kept as their own set rather than one pair of functions taking which list to work on:
// the two lists are separate entities in the document, and a helper that took a map would
// be a way to write a consequence into the antecedents by passing the wrong one.

export type NewConsequence = Omit<Consequence, 'id' | 'sortOrder' | 'createdAt'>

export function addConsequence(gb: Draft, input: NewConsequence, at: Instant): ConsequenceId {
  const consequence: Consequence = {
    ...input,
    name: input.name.trim(),
    id: newId.consequence(),
    sortOrder: nextSortOrderIn(gb.consequences, input.sectionId),
    createdAt: at,
  }
  gb.consequences[consequence.id] = consequence
  touch(gb, at)
  return consequence.id
}

export function findOrCreateConsequence(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): ConsequenceId {
  const existing = Object.values(gb.consequences).find(
    (c) => c.sectionId === sectionId && sameName(c.name, name),
  )
  if (existing !== undefined) return existing.id
  return addConsequence(gb, { sectionId, name }, at)
}

export function renameConsequence(
  gb: Draft,
  consequenceId: ConsequenceId,
  name: string,
  at: Instant,
): boolean {
  const consequence = gb.consequences[consequenceId]
  if (consequence === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.consequences).some(
    (c) =>
      c.id !== consequenceId && c.sectionId === consequence.sectionId && sameName(c.name, trimmed),
  )
  if (clash) return false
  consequence.name = trimmed
  touch(gb, at)
  return true
}

export function removeConsequence(gb: Draft, consequenceId: ConsequenceId, at: Instant): boolean {
  if (consequenceUseCount(gb, consequenceId) > 0) return false
  if (gb.consequences[consequenceId] === undefined) return false
  delete gb.consequences[consequenceId]
  touch(gb, at)
  return true
}

export function reorderConsequences(
  gb: Draft,
  orderedIds: readonly ConsequenceId[],
  at: Instant,
): void {
  applyOrder(gb.consequences, orderedIds)
  touch(gb, at)
}

export type NewBehaviorRecord = Omit<BehaviorRecord, 'id' | 'createdAt' | 'updatedAt'>

export function addBehaviorRecord(
  gb: Draft,
  input: NewBehaviorRecord,
  at: Instant,
): BehaviorRecordId {
  const record: BehaviorRecord = {
    ...input,
    id: newId.behaviorRecord(),
    createdAt: at,
    updatedAt: at,
  }
  gb.behaviorRecords[record.id] = record
  touch(gb, at)
  return record.id
}

// Absent means "not timed", "no time noted", "nothing recorded before it", and "nothing
// written about it", so a field the teacher clears is removed rather than left holding
// undefined -- which would not survive a round trip to a file. The same rule
// updateBenchmark keeps for max and unit.
//
// The student and the date are fields like the rest. A record written against the wrong
// child or the wrong day is corrected by changing it, and it stays the same record.
export function updateBehaviorRecord(
  gb: Draft,
  recordId: BehaviorRecordId,
  patch: Partial<Omit<BehaviorRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  at: Instant,
): void {
  const record = gb.behaviorRecords[recordId]
  if (record === undefined) return
  // A record has to name a behavior. An empty list is a caller with nothing to say rather
  // than a teacher clearing a field, and applying it would leave a record of nothing that
  // the document would then refuse to reopen.
  if (patch.behaviorIds?.length === 0) return
  Object.assign(record, patch)
  if ('timeOfDay' in patch && patch.timeOfDay === undefined) delete record.timeOfDay
  if ('minutes' in patch && patch.minutes === undefined) delete record.minutes
  // An empty list is cleared rather than stored, so "none chosen" is one thing on a record
  // instead of two that a reader would have to know are the same.
  if ('antecedentIds' in patch && (patch.antecedentIds?.length ?? 0) === 0)
    delete record.antecedentIds
  if ('consequenceIds' in patch && (patch.consequenceIds?.length ?? 0) === 0)
    delete record.consequenceIds
  if ('note' in patch && (patch.note === undefined || patch.note.trim() === '')) delete record.note
  record.updatedAt = at
  touch(gb, at)
}

// One record is undo-toast territory, unlike a name. It is one thing, and losing it is the
// size of losing a cell.
export function removeBehaviorRecord(gb: Draft, recordId: BehaviorRecordId, at: Instant): void {
  delete gb.behaviorRecords[recordId]
  touch(gb, at)
}

// Everything behavior-shaped that belongs to a class: the names, the two lists beside
// them, and the records under them. Called when a class goes, so nothing is left pointing at a class
// that is not there.
export function removeBehaviorsForSection(gb: Draft, sectionId: SectionId): void {
  for (const [id, b] of Object.entries(gb.behaviors)) {
    if (b.sectionId !== sectionId) continue
    // Whole records, not just the name off them. Every behavior on a record comes from one
    // class, so a record naming this one names nothing outside the class being removed.
    for (const [recordId, r] of Object.entries(gb.behaviorRecords))
      if (r.behaviorIds.includes(b.id)) delete gb.behaviorRecords[recordId]
    delete gb.behaviors[id]
  }
  for (const [id, a] of Object.entries(gb.antecedents))
    if (a.sectionId === sectionId) delete gb.antecedents[id]
  for (const [id, c] of Object.entries(gb.consequences))
    if (c.sectionId === sectionId) delete gb.consequences[id]
}

// One student's records in one class, for when they leave it. Found through the behaviors
// to their class, the way removeBenchmarkResultsForStudent goes through the window to its
// test, because a record names no class of its own.
export function removeBehaviorRecordsForStudent(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
): void {
  for (const [id, r] of Object.entries(gb.behaviorRecords)) {
    if (r.studentId !== studentId) continue
    if (r.behaviorIds.some((b) => gb.behaviors[b]?.sectionId === sectionId))
      delete gb.behaviorRecords[id]
  }
}
