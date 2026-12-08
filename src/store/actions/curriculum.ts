import type { Instant } from '@/domain/dates'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import { withDescendants } from '@/domain/standards-tree'
import { sameName } from '@/domain/copies'
import {
  type CategoryId,
  type SectionId,
  type StandardId,
  type SubjectId,
  newId,
} from '@/domain/ids'
import type { Category, Scale, Standard } from '@/domain/schema'
import { untagPlans } from './plan'
import { type Draft, touch } from './shared'

// What a class grades against: its standards, categories, and scales.

export function upsertStandard(
  gb: Draft,
  standard: Omit<Standard, 'id' | 'sortOrder'> & { id?: StandardId },
  at: Instant,
): StandardId {
  const id = standard.id ?? newId.standard()
  const existing = gb.standards[id]
  gb.standards[id] = {
    ...standard,
    id,
    sortOrder: existing?.sortOrder ?? nextSortOrderIn(gb.standards, standard.sectionId),
  }
  touch(gb, at)
  return id
}

// Children are re-parented to the removed standard's parent; assignments and benchmarks
// lose the tag. A tag left pointing at a standard that is gone is a reference the schema
// rejects, and the app writes without validating, so it would only surface as a gradebook
// that cannot be opened the next morning.
export function removeStandard(gb: Draft, standardId: StandardId, at: Instant): void {
  const removed = gb.standards[standardId]
  if (removed === undefined) return
  for (const s of Object.values(gb.standards)) {
    if (s.parentStandardId === standardId) {
      if (removed.parentStandardId === undefined) delete s.parentStandardId
      else s.parentStandardId = removed.parentStandardId
    }
  }
  for (const a of Object.values(gb.assignments))
    a.standardIds = a.standardIds.filter((id) => id !== standardId)
  for (const b of Object.values(gb.benchmarks))
    b.standardIds = b.standardIds.filter((id) => id !== standardId)
  untagPlans(gb, standardId, at)
  delete gb.standards[standardId]
  touch(gb, at)
}

// Moves a standard, and everything nested under it, to another subject. Work in other
// subjects loses the tag, since a tag must match the subject of whatever carries it.
// Returns how many assignments were untagged; benchmarks are untagged the same way and
// not counted, because the count is what the dialog warns about and it names assignments.
export function moveStandardToSubject(
  gb: Draft,
  standardId: StandardId,
  subjectId: SubjectId,
  at: Instant,
): number {
  const root = gb.standards[standardId]
  if (root === undefined || root.subjectId === subjectId) return 0
  const moving = withDescendants(gb.standards, standardId)
  for (const id of moving) {
    const s = gb.standards[id]
    if (s !== undefined) s.subjectId = subjectId
  }
  // The root leaves its old group behind; it becomes top level in the new subject.
  delete root.parentStandardId
  let untagged = 0
  for (const a of Object.values(gb.assignments)) {
    if (a.subjectId === subjectId) continue
    const before = a.standardIds.length
    a.standardIds = a.standardIds.filter((id) => !moving.has(id))
    if (a.standardIds.length !== before) untagged += 1
  }
  for (const b of Object.values(gb.benchmarks)) {
    if (b.subjectId === subjectId) continue
    b.standardIds = b.standardIds.filter((id) => !moving.has(id))
  }
  touch(gb, at)
  return untagged
}

// Reordering writes the new position onto every item named, so the order a teacher
// sets is the order every list, dropdown, and column follows.
export function reorderStandards(gb: Draft, orderedIds: StandardId[], at: Instant): void {
  applyOrder(gb.standards, orderedIds)
  touch(gb, at)
}

export function reorderSubjects(gb: Draft, orderedIds: SubjectId[], at: Instant): void {
  applyOrder(gb.subjects, orderedIds)
  touch(gb, at)
}

export function reorderCategories(gb: Draft, orderedIds: CategoryId[], at: Instant): void {
  applyOrder(gb.categories, orderedIds)
  touch(gb, at)
}
export function upsertCategory(
  gb: Draft,
  category: Omit<Category, 'id' | 'sortOrder'> & { id?: CategoryId },
  at: Instant,
): CategoryId {
  const id = category.id ?? newId.category()
  const existing = gb.categories[id]
  gb.categories[id] = {
    ...category,
    id,
    sortOrder: existing?.sortOrder ?? nextSortOrderIn(gb.categories, category.sectionId),
  }
  touch(gb, at)
  return id
}

// A category by name, or a new one with no weight, for the picker on an assignment.
// findOrCreateListCategory's shape and for its reason: a teacher filing work under "Labs"
// while they are setting it should not have to go to Setup to invent the word first, and
// should not end up with "Quizzes" beside the "Quiz" they already have.
//
// No weight, because the panel it is added from has no box for one. What that counts as in
// a class that weights its categories is unweightedShare, in course-grade.ts.
export function findOrCreateCategory(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): CategoryId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  const existing = Object.values(gb.categories).find(
    (c) => c.sectionId === sectionId && sameName(c.name, trimmed),
  )
  if (existing !== undefined) return existing.id
  return upsertCategory(gb, { sectionId, name: trimmed }, at)
}

// Whether work filed under a category counts toward the grade.
//
// Counting is written as nothing at all rather than as true, so a category that counts is
// the same row it was before the field existed. See Category in the schema.
export function setCategoryCounts(
  gb: Draft,
  categoryId: CategoryId,
  counts: boolean,
  at: Instant,
): void {
  const category = gb.categories[categoryId]
  if (category === undefined) return
  if (counts) delete category.countsTowardGrade
  else category.countsTowardGrade = false
  touch(gb, at)
}

export function removeCategory(
  gb: Draft,
  categoryId: CategoryId,
  replacementId: CategoryId,
  at: Instant,
): void {
  if (categoryId === replacementId || gb.categories[replacementId] === undefined) return
  for (const a of Object.values(gb.assignments))
    if (a.categoryId === categoryId) a.categoryId = replacementId
  delete gb.categories[categoryId]
  touch(gb, at)
}

export function updateScale(gb: Draft, scale: Scale, at: Instant): void {
  gb.scales[scale.id] = scale
  touch(gb, at)
}
