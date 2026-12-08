import { type ParseIssue, parseGradebook } from './parse'
import { stillRemoved } from './removals'
import { ENTITY_MAPS, type Gradebook } from './schema'

// Keeping this computer's gradebook without throwing away the other computer's rows.
//
// This is the answer to one button. When two copies both moved on, the app brings them
// together against the copy they last agreed on, and asks the teacher only about what
// genuinely differs. When there is no such record it cannot do that, and what was offered
// instead was a choice between two whole documents: keep this one, or use that one, with
// everything on the losing side gone. A teacher pressed it one evening in September and a
// class set of benchmark scores, four behavior records and three parent conversations
// stopped existing.
//
// Nothing about that press should have removed anything. Marking the whole class on one
// computer and entering a parent call on the other is not a disagreement -- they are
// different rows -- and the only reason the app could not say so was that it could not
// tell a row the other computer added from a row this one deleted.
//
// Now it can, because the document says which rows were deliberately taken out. So this
// keeps every value on this computer, brings over every row the other copy has that this
// one never had, and leaves out exactly the rows this computer is on record as having
// removed. Nothing here is ever removed from this side: the promise bring-together.ts
// makes holds, and it holds here for the same reason.
//
// Not a merge and deliberately not pretending to be one. It settles nothing and asks
// nothing: where both copies hold the same row with different values, this computer's
// value stands, because that is what the teacher pressed. What it will not do is lose a
// row nobody disagreed about.

export type WhatCameOver =
  | { kind: 'together'; gradebook: Gradebook; broughtOver: number }
  // The two add up to a document that would not open. The same backstop the merge has,
  // and the reason this is safe to attempt at all: whatever it cannot work out, it
  // refuses to guess at, and the caller is left with the choice it had before.
  | { kind: 'cannotBeDone'; issues: readonly ParseIssue[] }

// How many rows the other copy has that this one has never had, not counting the ones
// this computer is on record as having removed.
//
// Worked out here rather than at the call site so that the number the teacher is shown
// and the rows they actually get come from one walk of the document and cannot disagree.
export function howManyAreOnlyThere(here: Gradebook, there: Gradebook): number {
  let count = 0
  for (const map of ENTITY_MAPS) {
    const theirs = there[map] as Record<string, unknown>
    const mine = here[map] as Record<string, unknown>
    for (const [id, row] of Object.entries(theirs)) {
      if (id in mine) continue
      if (stillRemoved(here, map, id, row)) continue
      count += 1
    }
  }
  return count
}

export function bringOverWhatIsOnlyThere(here: Gradebook, there: Gradebook): WhatCameOver {
  const working: Record<string, unknown> = { ...here }
  let broughtOver = 0

  for (const map of ENTITY_MAPS) {
    const theirs = there[map] as Record<string, unknown>
    const mine = here[map] as Record<string, unknown>
    let added: Record<string, unknown> | undefined
    for (const [id, row] of Object.entries(theirs)) {
      if (id in mine) continue
      // On record as taken out here, so its absence is an answer rather than a gap. This
      // one line is the whole difference between bringing the other computer's work over
      // and undoing the teacher's own deletions.
      //
      // The row is handed over with the key because four maps key a row by its content, so
      // the same key can name a row written since the note. See stillRemoved.
      if (stillRemoved(here, map, id, row)) continue
      added ??= { ...mine }
      added[id] = row
      broughtOver += 1
    }
    if (added !== undefined) working[map] = added
  }

  // Both sides' notes, so that what the other computer removed is still on record after
  // this. The rows themselves are not removed from here -- nothing this does removes
  // anything -- but a note thrown away now is one the next comparison cannot use.
  working['removals'] = { ...there.removals, ...here.removals }

  // Validated on the way out, for the reason bring-together.ts gives: a union of rows
  // from two documents can break a rule that no row is individually wrong about, so the
  // result cannot be assumed to open however carefully it was built.
  const opened = parseGradebook(working)
  if (opened.isErr()) return { kind: 'cannotBeDone', issues: opened.error.issues }
  return { kind: 'together', gradebook: opened.value, broughtOver }
}
