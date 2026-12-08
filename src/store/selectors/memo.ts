import type { Gradebook } from '@/domain/schema'

// The gradebook is immutable: a new object on every commit, the same object between
// commits. That makes it a perfect cache key. Each selector keeps one Map per
// gradebook version, and old versions fall out with the WeakMap.
//
// The WeakMap is not enough on its own, though: undo history holds two hundred past
// documents, and every one of them would otherwise keep every answer ever computed
// against it. So each version's map is capped. A grid asks for one answer per visible
// row and one per column, which is what the ceiling is sized for; going over it drops
// the oldest answers, which are the ones scrolled past.
const ENTRIES_PER_VERSION = 512

export function memoizeByGradebook<Args extends unknown[], R>(
  fn: (gb: Gradebook, ...args: Args) => R,
  keyOf: (...args: Args) => string = (...args) => JSON.stringify(args),
): (gb: Gradebook, ...args: Args) => R {
  const cache = new WeakMap<Gradebook, Map<string, R>>()
  return (gb, ...args) => {
    let byArgs = cache.get(gb)
    if (byArgs === undefined) {
      byArgs = new Map()
      cache.set(gb, byArgs)
    }
    const key = keyOf(...args)
    if (byArgs.has(key)) return byArgs.get(key) as R
    const value = fn(gb, ...args)
    // A Map keeps insertion order, so the first key is the least recently added.
    if (byArgs.size >= ENTRIES_PER_VERSION) {
      const oldest = byArgs.keys().next()
      if (!oldest.done) byArgs.delete(oldest.value)
    }
    byArgs.set(key, value)
    return value
  }
}
