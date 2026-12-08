import type { StandardId } from './ids'
import type { Standard } from './schema'

// Standards nest: any standard can hold standards of its own, to any depth. Every walk of
// that nesting goes through here, so moving a standard, filtering by one, working out its
// level and drawing the tree all agree on what sits under what.

// Only the two fields the shape of the tree depends on, so callers can pass a whole
// gradebook's standards or a draft of them.
type Tree = Record<string, Pick<Standard, 'id' | 'parentStandardId'>>

// A parent cannot be its own ancestor, but a damaged document could say otherwise;
// the walks below visit each standard once, so a cycle cannot spin them.

// Everything nested under the given standard, at any depth, excluding itself.
export function descendantsOf(all: Tree, id: StandardId | string): StandardId[] {
  const found = withDescendants(all, id)
  found.delete(id as StandardId)
  return [...found]
}

// The given standard and everything nested under it. Walks the subtree once, rather
// than re-reading every standard until nothing new turns up: an imported framework
// brings thousands, and this runs while a filter list is being drawn.
export function withDescendants(all: Tree, id: StandardId | string): Set<StandardId> {
  const children = childrenByParent(all)
  const out = new Set<StandardId>([id as StandardId])
  const queue: StandardId[] = [id as StandardId]
  while (queue.length > 0) {
    const next = queue.pop()
    if (next === undefined) continue
    for (const child of children.get(next) ?? []) {
      if (out.has(child)) continue
      out.add(child)
      queue.push(child)
    }
  }
  return out
}

// One pass over the standards, cached against the collection it was built from, so a
// list of standards drawn one row at a time builds it once.
const childCache = new WeakMap<Tree, Map<StandardId, StandardId[]>>()

function childrenByParent(all: Tree): Map<StandardId, StandardId[]> {
  const hit = childCache.get(all)
  if (hit !== undefined) return hit
  const map = new Map<StandardId, StandardId[]>()
  for (const s of Object.values(all)) {
    const parent = s.parentStandardId
    if (parent === undefined) continue
    map.set(parent, [...(map.get(parent) ?? []), s.id])
  }
  childCache.set(all, map)
  return map
}

// How deep a standard sits, counting from zero at the top level. Bounded so a damaged
// parent chain cannot loop.
export function depthOf(all: Tree, id: StandardId | string): number {
  let depth = 0
  let cur = all[id]?.parentStandardId
  while (cur !== undefined && depth < 8) {
    depth += 1
    cur = all[cur]?.parentStandardId
  }
  return depth
}

// Everything a standard sits under, nearest first. Bounded like depthOf, and stops at
// anything already seen, so a damaged parent chain cannot loop.
export function ancestorsOf(all: Tree, id: StandardId | string): StandardId[] {
  const out: StandardId[] = []
  let cur = all[id]?.parentStandardId
  while (cur !== undefined && out.length < 8 && !out.includes(cur) && cur !== id) {
    out.push(cur)
    cur = all[cur]?.parentStandardId
  }
  return out
}

// The given standards as a teacher reads them: each one followed by what sits under it,
// siblings in the order the teacher arranged. A standard whose parent is not among the
// rows is drawn at the top level, which is what a list narrowed to part of the tree needs.
//
// sortOrder alone is not this order. It is only tree order after a drag: a standard added
// later, or imported, is numbered after everything else whichever parent it went under.
export function inTreeOrder<T extends Pick<Standard, 'id' | 'parentStandardId' | 'sortOrder'>>(
  rows: readonly T[],
): { standard: T; depth: number }[] {
  const present = new Set(rows.map((r) => r.id))
  const top: T[] = []
  const under = new Map<StandardId, T[]>()
  for (const row of [...rows].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const parent = row.parentStandardId
    if (parent === undefined || !present.has(parent) || parent === row.id) top.push(row)
    else under.set(parent, [...(under.get(parent) ?? []), row])
  }
  const out: { standard: T; depth: number }[] = []
  const seen = new Set<StandardId>()
  const walk = (level: readonly T[], depth: number): void => {
    for (const row of level) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      out.push({ standard: row, depth })
      walk(under.get(row.id) ?? [], depth + 1)
    }
  }
  walk(top, 0)
  // Rows that only point at each other have no way in from the top. They are still the
  // teacher's standards, so they are listed rather than lost.
  for (const row of rows) if (!seen.has(row.id)) walk([row], 0)
  return out
}
