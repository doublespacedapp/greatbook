import type { Instant } from '@/domain/dates'
import type { Gradebook } from '@/domain/schema'

// Every change to a gradebook is one of these functions: take the document (an immer
// draft), change it, return nothing. The store wraps each in undo history and
// autosave, so nothing here knows about either. The modules beside this one are
// grouped by what they change, and all of them are re-exported from index.ts.

export type Draft = Gradebook

export function touch(gb: Draft, at: Instant): void {
  gb.meta.updatedAt = at
}

// A row's own copy, sharing nothing with the row it was taken from: for writing a second
// row from a first. Through JSON because the rows here are immer drafts, which
// structuredClone cannot copy, and every row in the document is plain data that survives
// the trip by definition -- it is how the document is saved.
export function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
