import type { Instant } from '@/domain/dates'
import { nextCopyName, sameName } from '@/domain/copies'
import {
  type ListCategoryId,
  type ListId,
  type ListOptionId,
  type SectionId,
  type StudentId,
  listEntryKey,
  newId,
} from '@/domain/ids'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import {
  type List,
  type ListCategory,
  type ListEntry,
  type ListInput,
  type ListOption,
  type ListValue,
  answerFits,
} from '@/domain/schema'
import { type Draft, touch } from './shared'

// The columns a class keeps for itself, the choices in them, and the answers.
//
// Two rules run through the whole file. An answer is only ever written through
// setListAnswer, which refuses one that does not fit its column -- so the shape the
// gradebook's integrity check enforces is also the shape nothing can get past on the way
// in, and the two read the same function to decide. And anything that removes a row does
// here exactly what references.ts says a merge does when it honors the same removal, because
// a teacher settling a difference between two copies has to get the same outcome they would
// have got doing both things on one computer.

// What is left over in one list, for the next choice added to it.
function nextOptionOrder(gb: Draft, listId: ListId): number {
  return Object.values(gb.listOptions).reduce(
    (max, o) => (o.listId === listId ? Math.max(max, o.sortOrder + 1) : max),
    0,
  )
}

// What a class files its columns under.
//
// Refused onto a name the class already has, the way a column's is, and matched with the
// same sameName the rest of this file uses so that "Seating chart" and "Seating charts"
// are one category rather than two a teacher cannot tell apart.
export function addListCategory(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): ListCategoryId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  const clash = Object.values(gb.listCategories).some(
    (c) => c.sectionId === sectionId && sameName(c.name, trimmed),
  )
  if (clash) return undefined
  const category: ListCategory = {
    id: newId.listCategory(),
    sectionId,
    name: trimmed,
    sortOrder: nextSortOrderIn(gb.listCategories, sectionId),
  }
  gb.listCategories[category.id] = category
  touch(gb, at)
  return category.id
}

// A category by name, or a new one, for the picker in the column editor. findOrCreateList's
// shape and for its reason: a teacher filing a column from inside the editor should not end
// up with a second "Seating charts" beside the one they already have.
export function findOrCreateListCategory(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): ListCategoryId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  const existing = Object.values(gb.listCategories).find(
    (c) => c.sectionId === sectionId && sameName(c.name, trimmed),
  )
  if (existing !== undefined) return existing.id
  return addListCategory(gb, sectionId, trimmed, at)
}

export function renameListCategory(
  gb: Draft,
  categoryId: ListCategoryId,
  name: string,
  at: Instant,
): boolean {
  const category = gb.listCategories[categoryId]
  if (category === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.listCategories).some(
    (c) => c.id !== categoryId && c.sectionId === category.sectionId && sameName(c.name, trimmed),
  )
  if (clash) return false
  category.name = trimmed
  touch(gb, at)
  return true
}

// How many of the class's columns are filed under it, which the panel shows on the row and
// which is also what decides whether it can go.
export function listCategoryUseCount(gb: Draft, categoryId: ListCategoryId): number {
  return Object.values(gb.lists).filter((l) => l.categoryId === categoryId).length
}

// Refused while any column is filed under it -- removeContactMethod's rule, kept
// deliberately the same, and the one references.ts says a merge honors.
export function removeListCategory(gb: Draft, categoryId: ListCategoryId, at: Instant): boolean {
  if (gb.listCategories[categoryId] === undefined) return false
  if (listCategoryUseCount(gb, categoryId) > 0) return false
  delete gb.listCategories[categoryId]
  touch(gb, at)
  return true
}

export function reorderListCategories(
  gb: Draft,
  sectionId: SectionId,
  orderedIds: ListCategoryId[],
  at: Instant,
): void {
  const own = Object.fromEntries(
    Object.entries(gb.listCategories).filter(([, c]) => c.sectionId === sectionId),
  )
  applyOrder(own, orderedIds)
  touch(gb, at)
}

// Where a column is filed, or nowhere.
//
// Cleared by emptying rather than by a second action, the way updateList clears a note. A
// category from another class is ignored rather than refused: the picker only ever offers
// this class's, so arriving here with one is a bug in the caller, not a teacher's choice to
// report back on.
export function setListCategory(
  gb: Draft,
  listId: ListId,
  categoryId: ListCategoryId | undefined,
  at: Instant,
): void {
  const list = gb.lists[listId]
  if (list === undefined) return
  if (categoryId === undefined) {
    delete list.categoryId
    touch(gb, at)
    return
  }
  // Both misses at once: a category that is not there has no section, so it fails this the
  // same way one belonging to another class does.
  if (gb.listCategories[categoryId]?.sectionId !== list.sectionId) return
  list.categoryId = categoryId
  touch(gb, at)
}

export function addList(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  input: ListInput,
  at: Instant,
): ListId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  const list: List = {
    id: newId.list(),
    sectionId,
    name: trimmed,
    input,
    sortOrder: nextSortOrderIn(gb.lists, sectionId),
    createdAt: at,
  }
  gb.lists[list.id] = list
  touch(gb, at)
  return list.id
}

// A column by name, or a new one, for the tab's own create action.
//
// findOrCreateBehavior's shape and for its reason: a teacher naming a column from inside the
// tab should not end up with a second "Table group" beside the one they already have, and a
// trip to Setup to find out is a trip in the way.
export function findOrCreateList(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  input: ListInput,
  at: Instant,
): ListId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  const existing = Object.values(gb.lists).find(
    (l) => l.sectionId === sectionId && sameName(l.name, trimmed),
  )
  if (existing !== undefined) return existing.id
  return addList(gb, sectionId, trimmed, input, at)
}

// Refused onto a name the class already has, the way a behavior's rename is: two columns a
// teacher cannot tell apart is worse than an edit that did not take.
export function renameList(gb: Draft, listId: ListId, name: string, at: Instant): boolean {
  const list = gb.lists[listId]
  if (list === undefined) return false
  const trimmed = name.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.lists).some(
    (l) => l.id !== listId && l.sectionId === list.sectionId && sameName(l.name, trimmed),
  )
  if (clash) return false
  list.name = trimmed
  touch(gb, at)
  return true
}

// The parts of a column that carry no rules: what it looks like and what it is for.
export function updateList(
  gb: Draft,
  listId: ListId,
  patch: { color?: string | undefined; symbol?: string | undefined; note?: string | undefined },
  at: Instant,
): void {
  const list = gb.lists[listId]
  if (list === undefined) return
  // Each one cleared by being emptied rather than by a second action, the way a teacher
  // emptying a box expects: an optional field and a blank field are the same thing.
  if ('color' in patch) {
    if (patch.color === undefined || patch.color === '') delete list.color
    else list.color = patch.color
  }
  if ('symbol' in patch) {
    if (patch.symbol === undefined || patch.symbol === '') delete list.symbol
    else list.symbol = patch.symbol
  }
  if ('note' in patch) {
    if (patch.note === undefined || patch.note.trim() === '') delete list.note
    else list.note = patch.note
  }
  touch(gb, at)
}

// How many answers a change of kind would clear, so the editor can say the number before it
// does it rather than afterwards.
export function answersOnList(gb: Draft, listId: ListId): number {
  return Object.values(gb.listEntries).filter((e) => e.listId === listId).length
}

// Changing what kind of answer a column takes, which clears every answer in it.
//
// Nothing is converted, and that is a decision rather than a shortcut: "Group 2" is not the
// number 2, a yes is not the text "yes", and a guess here would be a guess written into a
// teacher's record of their class. So the count is said in the editor first -- see
// answersOnList -- and the whole change is one commit, so one undo puts the answers back.
//
// The choices are kept rather than deleted, because a teacher who switches a column to a
// number and back has not said they want their six groups gone. They are unreachable while
// the column takes something else and mean what they always did if it returns.
export function setListInput(gb: Draft, listId: ListId, input: ListInput, at: Instant): void {
  const list = gb.lists[listId]
  if (list === undefined) return
  const wasKind = list.input.kind
  list.input = input
  // Only when the kind itself changes. Turning pickMany or multiline on and off is a fact
  // about the column rather than a shape of the answer, which is the whole reason those are
  // flags -- so nothing is cleared, and a column that allowed several keeps every answer
  // when it is narrowed to one.
  if (input.kind !== wasKind) {
    for (const [key, entry] of Object.entries(gb.listEntries))
      if (entry.listId === listId) delete gb.listEntries[key]
  }
  touch(gb, at)
}

// A column, its choices and its answers, which cannot outlive it.
export function removeList(gb: Draft, listId: ListId, at: Instant): void {
  if (gb.lists[listId] === undefined) return
  delete gb.lists[listId]
  for (const [id, option] of Object.entries(gb.listOptions))
    if (option.listId === listId) delete gb.listOptions[id]
  for (const [key, entry] of Object.entries(gb.listEntries))
    if (entry.listId === listId) delete gb.listEntries[key]
  touch(gb, at)
}

// The same column again, with its choices under new ids and its answers re-pointed onto
// them.
//
// Here because making a new column each term is what this feature expects a teacher to do:
// seating in Quarter 2 is a second column rather than an overwrite of the first, and
// retyping six groups every nine weeks is the thing that would stop them.
export function duplicateList(
  gb: Draft,
  listId: ListId,
  opts: { withAnswers: boolean },
  at: Instant,
): ListId | undefined {
  const list = gb.lists[listId]
  if (list === undefined) return undefined
  const copyId = newId.list()
  gb.lists[copyId] = {
    ...list,
    id: copyId,
    // The teacher renames it; a name that has to be unique cannot simply be the same one,
    // and a number is what every other duplicate in a class appends.
    name: nextCopyName(
      list.name,
      Object.values(gb.lists)
        .filter((l) => l.sectionId === list.sectionId)
        .map((l) => l.name),
    ),
    sortOrder: nextSortOrderIn(gb.lists, list.sectionId),
    createdAt: at,
  }

  // Each choice under a new id, and a note of which became which, so the answers can follow.
  const became = new Map<ListOptionId, ListOptionId>()
  for (const option of Object.values(gb.listOptions)) {
    if (option.listId !== listId) continue
    const optionCopyId = newId.listOption()
    became.set(option.id, optionCopyId)
    gb.listOptions[optionCopyId] = { ...option, id: optionCopyId, listId: copyId }
  }

  if (opts.withAnswers) {
    for (const entry of Object.values(gb.listEntries)) {
      if (entry.listId !== listId) continue
      const key = listEntryKey(copyId, entry.studentId)
      // A choose answer is re-pointed at the copies of the choices it named. Left out where
      // a choice somehow has no copy, rather than carried across pointing at the original's
      // -- which would be one column's answer naming another column's choice, the thing the
      // gradebook refuses.
      const value: ListValue =
        entry.value.kind === 'choose'
          ? {
              kind: 'choose',
              optionIds: entry.value.optionIds
                .map((id) => became.get(id))
                .filter((id): id is ListOptionId => id !== undefined),
            }
          : entry.value
      gb.listEntries[key] = { key, listId: copyId, studentId: entry.studentId, value, setAt: at }
    }
  }

  touch(gb, at)
  return copyId
}

export function reorderLists(
  gb: Draft,
  sectionId: SectionId,
  orderedIds: ListId[],
  at: Instant,
): void {
  const own = Object.fromEntries(
    Object.entries(gb.lists).filter(([, l]) => l.sectionId === sectionId),
  )
  applyOrder(own, orderedIds)
  touch(gb, at)
}

export function addListOption(
  gb: Draft,
  listId: ListId,
  label: string,
  at: Instant,
  opts: { color?: string; symbol?: string } = {},
): ListOptionId | undefined {
  const list = gb.lists[listId]
  if (list === undefined) return undefined
  const trimmed = label.trim()
  if (trimmed === '') return undefined
  const clash = Object.values(gb.listOptions).some(
    (o) => o.listId === listId && sameName(o.label, trimmed),
  )
  if (clash) return undefined
  const option: ListOption = {
    id: newId.listOption(),
    listId,
    label: trimmed,
    ...(opts.color === undefined ? {} : { color: opts.color }),
    ...(opts.symbol === undefined ? {} : { symbol: opts.symbol }),
    sortOrder: nextOptionOrder(gb, listId),
  }
  gb.listOptions[option.id] = option
  touch(gb, at)
  return option.id
}

export function renameListOption(
  gb: Draft,
  optionId: ListOptionId,
  label: string,
  at: Instant,
): boolean {
  const option = gb.listOptions[optionId]
  if (option === undefined) return false
  const trimmed = label.trim()
  if (trimmed === '') return false
  const clash = Object.values(gb.listOptions).some(
    (o) => o.id !== optionId && o.listId === option.listId && sameName(o.label, trimmed),
  )
  if (clash) return false
  option.label = trimmed
  touch(gb, at)
  return true
}

export function updateListOption(
  gb: Draft,
  optionId: ListOptionId,
  patch: { color?: string | undefined; symbol?: string | undefined },
  at: Instant,
): void {
  const option = gb.listOptions[optionId]
  if (option === undefined) return
  if ('color' in patch) {
    if (patch.color === undefined || patch.color === '') delete option.color
    else option.color = patch.color
  }
  if ('symbol' in patch) {
    if (patch.symbol === undefined || patch.symbol === '') delete option.symbol
    else option.symbol = patch.symbol
  }
  touch(gb, at)
}

// How many students hold one choice, which is what stops it being removed and what the
// panel shows as the way through to them.
export function optionUseCount(gb: Draft, optionId: ListOptionId): number {
  return Object.values(gb.listEntries).filter(
    (e) => e.value.kind === 'choose' && e.value.optionIds.includes(optionId),
  ).length
}

// Refused while a student holds it, the way removeBehavior and removeContactMethod are
// refused: taking it out would leave answers naming a choice nothing can draw, and the
// count in the panel is the way to the students who have it.
export function removeListOption(gb: Draft, optionId: ListOptionId, at: Instant): boolean {
  if (gb.listOptions[optionId] === undefined) return false
  if (optionUseCount(gb, optionId) > 0) return false
  delete gb.listOptions[optionId]
  touch(gb, at)
  return true
}

export function reorderListOptions(
  gb: Draft,
  listId: ListId,
  orderedIds: ListOptionId[],
  at: Instant,
): void {
  const own = Object.fromEntries(
    Object.entries(gb.listOptions).filter(([, o]) => o.listId === listId),
  )
  applyOrder(own, orderedIds)
  touch(gb, at)
}

// One student's answer.
//
// Refused where it does not fit the column, through the same answerFits the gradebook's
// integrity check reads. Nothing else writes an answer, so a row of the wrong shape cannot
// reach the document through the app at all -- the check exists for what a merge can build.
export function setListAnswer(
  gb: Draft,
  listId: ListId,
  studentId: StudentId,
  value: ListValue,
  at: Instant,
): boolean {
  const list = gb.lists[listId]
  if (list === undefined) return false
  if (!answerFits(list.input, value)) return false
  const key = listEntryKey(listId, studentId)
  const entry: ListEntry = { key, listId, studentId, value, setAt: at }
  gb.listEntries[key] = entry
  touch(gb, at)
  return true
}

// Emptying a cell, which is not the same as answering it with nothing: the row goes, so the
// column reads as never having been looked at for this student. That difference is the whole
// reason a check stores a real yes or no rather than existing or not.
export function clearListAnswer(
  gb: Draft,
  listId: ListId,
  studentId: StudentId,
  at: Instant,
): void {
  const key = listEntryKey(listId, studentId)
  if (gb.listEntries[key] === undefined) return
  delete gb.listEntries[key]
  touch(gb, at)
}

// A child leaving a class, which reaches this feature twice and differently.
//
// Their own answers go, because an answer with no child is not an answer. But an answer
// that *names* them -- a reading buddy, a partner -- stays, with the name struck out: the
// column still applies to whoever held it, it simply has nobody in it now. That is exactly
// what references.ts says a merge does when it honors the same removal, and the two have to
// agree or a teacher gets one outcome here and another after their copies are levelled.
//
// Without the second half, removing a child would leave answers naming somebody the
// gradebook no longer has, which the integrity check refuses -- a teacher taking a child off
// a roster would be a teacher who cannot open their file.
export function removeStudentFromLists(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
): void {
  for (const [key, entry] of Object.entries(gb.listEntries)) {
    if (gb.lists[entry.listId]?.sectionId !== sectionId) continue
    if (entry.studentId === studentId) {
      delete gb.listEntries[key]
      continue
    }
    if (entry.value.kind !== 'student') continue
    if (!entry.value.studentIds.includes(studentId)) continue
    entry.value.studentIds = entry.value.studentIds.filter((id) => id !== studentId)
  }
}

// Every column a class holds, with its choices and its answers, for a class being removed.
export function removeListsForSection(gb: Draft, sectionId: SectionId): void {
  for (const [id, list] of Object.entries(gb.lists)) {
    if (list.sectionId !== sectionId) continue
    delete gb.lists[id]
    for (const [optionId, option] of Object.entries(gb.listOptions))
      if (option.listId === id) delete gb.listOptions[optionId]
    for (const [key, entry] of Object.entries(gb.listEntries))
      if (entry.listId === id) delete gb.listEntries[key]
  }
  // And what the class filed them under. Safe after the columns rather than before:
  // removeListCategory would refuse each of these while a column still pointed at it, so
  // this goes straight to the map, which is what the class going means.
  for (const [id, category] of Object.entries(gb.listCategories))
    if (category.sectionId === sectionId) delete gb.listCategories[id]
}
