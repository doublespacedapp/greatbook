import type { Instant } from '@/domain/dates'
import { contactMethodUseCount } from '@/domain/compute'
import {
  type ContactMethodId,
  type ContactRecordId,
  type SectionId,
  type StudentId,
  newId,
} from '@/domain/ids'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import type { ContactMethod, ContactRecord } from '@/domain/schema'
import { type Draft, touch } from './shared'

// Contacts: the ways a class reaches families, and the record of each time one was
// reached. As in behaviors.ts, nothing here touches gb.scores, gb.assignments, or anything
// a grade is worked out from, and nothing in work.ts or benchmarks.ts touches these.

// Names are matched on the trimmed text ignoring case, everywhere a name is looked for,
// which is behaviors.ts's rule and for its reason: a teacher typing "phone call" means the
// "Phone call" already in the list.
function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

export type NewContactMethod = Omit<ContactMethod, 'id' | 'sortOrder' | 'createdAt'>

export function addContactMethod(gb: Draft, input: NewContactMethod, at: Instant): ContactMethodId {
  const method: ContactMethod = {
    ...input,
    name: input.name.trim(),
    id: newId.contactMethod(),
    sortOrder: nextSortOrderIn(gb.contactMethods, input.sectionId),
    createdAt: at,
  }
  gb.contactMethods[method.id] = method
  touch(gb, at)
  return method.id
}

// "Add new or choose from existing", as one function, because the picker cannot tell which
// the teacher meant until it has looked.
export function findOrCreateContactMethod(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): ContactMethodId {
  const existing = Object.values(gb.contactMethods).find(
    (m) => m.sectionId === sectionId && sameName(m.name, name),
  )
  if (existing !== undefined) return existing.id
  return addContactMethod(gb, { sectionId, name }, at)
}

// The names a class starts with when it turns the tab on, added only where the class has
// none. Adding them one at a time through findOrCreate is what makes turning the tab off
// and on again leave the list exactly as the teacher last had it, including the names they
// removed.
export function seedContactMethods(
  gb: Draft,
  sectionId: SectionId,
  names: readonly string[],
  at: Instant,
): void {
  const has = Object.values(gb.contactMethods).some((m) => m.sectionId === sectionId)
  if (has) return
  for (const name of names) addContactMethod(gb, { sectionId, name }, at)
}

// Renaming is the whole reason a name is an entity: one field changes and every contact
// already logged reads the new word.
//
// A rename onto a name the class already has is refused rather than merging the two, which
// is renameBehavior's rule. Returns false so the caller can say why nothing happened.
export function renameContactMethod(
  gb: Draft,
  methodId: ContactMethodId,
  name: string,
  at: Instant,
): boolean {
  const method = gb.contactMethods[methodId]
  if (method === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.contactMethods).some(
    (m) => m.id !== methodId && m.sectionId === method.sectionId && sameName(m.name, trimmed),
  )
  if (clash) return false
  method.name = trimmed
  touch(gb, at)
  return true
}

// Refused while anything still holds the name, rather than taking the records with it.
//
// removeBehavior's rule, kept deliberately the same so a teacher learns one rule rather
// than two. What it protects here is the answer to "when did you last call this family",
// and an undo toast is a single step that a reload ends.
export function removeContactMethod(gb: Draft, methodId: ContactMethodId, at: Instant): boolean {
  if (contactMethodUseCount(gb, methodId) > 0) return false
  if (gb.contactMethods[methodId] === undefined) return false
  delete gb.contactMethods[methodId]
  touch(gb, at)
  return true
}

export function reorderContactMethods(
  gb: Draft,
  orderedIds: readonly ContactMethodId[],
  at: Instant,
): void {
  applyOrder(gb.contactMethods, orderedIds)
  touch(gb, at)
}

export type NewContactRecord = Omit<ContactRecord, 'id' | 'createdAt' | 'updatedAt'>

export function addContactRecord(gb: Draft, input: NewContactRecord, at: Instant): ContactRecordId {
  const record: ContactRecord = {
    ...input,
    id: newId.contactRecord(),
    createdAt: at,
    updatedAt: at,
  }
  gb.contactRecords[record.id] = record
  touch(gb, at)
  return record.id
}

// Absent means "nobody named" and "nothing written", so a field the teacher clears is
// removed rather than left holding undefined -- which would not survive a round trip to a
// file. The same rule updateBehaviorRecord keeps.
//
// The student and the date are fields like the rest. A contact written against the wrong
// child or the wrong day is corrected by changing it, and it stays the same record.
export function updateContactRecord(
  gb: Draft,
  recordId: ContactRecordId,
  patch: Partial<Omit<ContactRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  at: Instant,
): void {
  const record = gb.contactRecords[recordId]
  if (record === undefined) return
  Object.assign(record, patch)
  if ('contacted' in patch && (patch.contacted === undefined || patch.contacted.trim() === ''))
    delete record.contacted
  if ('note' in patch && (patch.note === undefined || patch.note.trim() === '')) delete record.note
  record.updatedAt = at
  touch(gb, at)
}

// One record is undo-toast territory, unlike a name. It is one thing, and losing it is the
// size of losing a cell.
export function removeContactRecord(gb: Draft, recordId: ContactRecordId, at: Instant): void {
  delete gb.contactRecords[recordId]
  touch(gb, at)
}

// Everything contact-shaped that belongs to a class: the methods, and the records under
// them. Called when a class goes, so nothing is left pointing at a class that is not
// there.
export function removeContactsForSection(gb: Draft, sectionId: SectionId): void {
  for (const [id, m] of Object.entries(gb.contactMethods)) {
    if (m.sectionId !== sectionId) continue
    for (const [recordId, r] of Object.entries(gb.contactRecords))
      if (r.methodId === id) delete gb.contactRecords[recordId]
    delete gb.contactMethods[id]
  }
}

// One student's records in one class, for when they leave it. Found through the method to
// its class, the way removeBehaviorRecordsForStudent goes through the behavior, because a
// record names no class of its own.
export function removeContactRecordsForStudent(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
): void {
  for (const [id, r] of Object.entries(gb.contactRecords)) {
    if (r.studentId !== studentId) continue
    if (gb.contactMethods[r.methodId]?.sectionId === sectionId) delete gb.contactRecords[id]
  }
}
