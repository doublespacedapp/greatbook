import type { SectionId } from './ids'

// Lists a teacher can reorder carry a sortOrder, and a new item goes after the last
// one. Both counters live here so the store and the class transfer agree.

export function nextSortOrder(items: Record<string, { sortOrder: number }>): number {
  return Object.values(items).reduce((max, i) => Math.max(max, i.sortOrder + 1), 0)
}

// The same, among the things one class owns, so a new category in a quiet class does
// not inherit a number from a busy one.
export function nextSortOrderIn<T extends { sortOrder: number; sectionId: SectionId }>(
  items: Record<string, T>,
  sectionId: SectionId,
): number {
  return Object.values(items).reduce(
    (max, i) => (i.sectionId === sectionId ? Math.max(max, i.sortOrder + 1) : max),
    0,
  )
}

// The whole order after some of it was rearranged on a screen that showed only part of it.
//
// The ones on screen go back into the places they held, in the order they now have, and
// every hidden one keeps its own place. Handing applyOrder only the ones on screen would
// number them from zero, and a hidden one could then share a position with a shown one.
export function reorderWithin<T extends string>(
  allIds: readonly T[],
  shownInNewOrder: readonly T[],
): T[] {
  const shown = new Set<T>(shownInNewOrder)
  let at = 0
  return allIds.map((id) => {
    if (!shown.has(id)) return id
    const moved = shownInNewOrder[at] ?? id
    at += 1
    return moved
  })
}

// Writes a new position onto every item named, in the order given. Anything not
// named keeps the position it had.
export function applyOrder(
  items: Record<string, { sortOrder: number }>,
  orderedIds: readonly string[],
): void {
  orderedIds.forEach((id, i) => {
    const item = items[id]
    if (item !== undefined) item.sortOrder = i
  })
}
