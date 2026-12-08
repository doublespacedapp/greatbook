import type { Instant } from './dates'
import { ENTITY_MAPS, type Gradebook, type Removal, removalKey } from './schema'

// Noting which rows a change took out of the gradebook.
//
// Every change the app makes goes through one function -- commit, in the gradebook store
// -- and this is called from there and nowhere else. That is the whole design. There are
// seventy-seven places in the app that delete a row, none of them are touched by this, and
// none of them can forget to do it. A map added to the schema is covered the day it is
// added, because what is walked is ENTITY_MAPS rather than a list kept here.
//
// Immer is what makes it cheap. A change to one score leaves every other map the same
// object it already was, so the comparison below skips a map entirely unless something in
// it actually moved, and an ordinary keystroke compares nothing at all.
//
// See Removal for why a gradebook needs these written down.

// How long a note is worth keeping.
//
// Longer than a school year, so that two computers which have not met since last term
// still tell a removal from an addition when they finally do. There is no shorter answer
// that is obviously right, and being wrong costs work: a note dropped too early puts the
// app back to guessing, which is what these exist to stop.
export const KEEP_NOTES_FOR_DAYS = 400

// And a ceiling regardless, because a year of deletions must not become a megabyte the
// teacher carries to Drive on every save. Far above what a real gradebook reaches --
// deleting a whole class is a few hundred rows, and a document holds a few tens of
// thousands all told -- so in practice this never bites, and it bounds the worst case.
export const KEEP_AT_MOST_NOTES = 20_000

// What the notes should be after a change, or the same object when nothing moved.
//
// Returned rather than mutated so this stays pure and can be read and tested on two plain
// documents. The identity of the result is meaningful: the store hands it straight back
// when nothing was removed, so an ordinary edit does not build a new map for nothing.
export function notesAfter(
  before: Gradebook,
  after: Gradebook,
  at: Instant,
): Gradebook['removals'] {
  let noted: Record<string, Removal> | undefined

  for (const map of ENTITY_MAPS) {
    const was = before[map] as Record<string, unknown>
    const is = after[map] as Record<string, unknown>
    // The same object, so nothing in it moved. This is the line that makes noting
    // removals cost nothing on a change that removed nothing, and it is why this is worth
    // running on every keystroke rather than only where somebody remembered to.
    if (was === is) continue
    for (const id of Object.keys(was)) {
      if (id in is) continue
      noted ??= { ...after.removals }
      noted[removalKey(map, id)] = { map, entity: id, at }
    }
  }

  // A row that is back is not a row that was removed. Letting go of the note matters as
  // much as writing one: left behind, it would tell the other computer that a row it can
  // see right here was deliberately taken out, and the next merge would take it out again.
  //
  // Walked over the notes rather than over the rows, because there are almost always no
  // notes and there are almost always thousands of rows. The other way round, every
  // keystroke in a column of marks searched the whole map for a row nobody had removed.
  const standing = Object.entries(noted ?? after.removals).filter(([, note]) => {
    const rows = (after as unknown as Record<string, Record<string, unknown> | undefined>)[note.map]
    return rows === undefined || !(note.entity in rows)
  })

  if (noted === undefined && standing.length === Object.keys(after.removals).length) {
    return after.removals
  }
  return kept(Object.fromEntries(standing), at)
}

// The notes worth carrying on, oldest dropped first.
//
// Both limits are applied every time a note is written rather than on a schedule, because
// a schedule is another thing to run and to get wrong, and this is already the one moment
// the set is being rebuilt.
function kept(noted: Record<string, Removal>, at: Instant): Record<string, Removal> {
  const cutoff = Date.parse(at) - KEEP_NOTES_FOR_DAYS * 24 * 60 * 60 * 1000
  const living = Object.entries(noted).filter(([, note]) => {
    const when = Date.parse(note.at)
    // A note with an instant nothing can read is kept. It is not evidence of age, and
    // throwing away what cannot be dated would quietly lose the newest notes on a machine
    // whose clock is wrong.
    return Number.isNaN(when) || when >= cutoff
  })
  if (living.length <= KEEP_AT_MOST_NOTES) return Object.fromEntries(living)
  return Object.fromEntries(
    living
      .sort(([, a], [, b]) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, KEEP_AT_MOST_NOTES),
  )
}

// Whether this gradebook knows that a row was deliberately taken out of it.
//
// The question the whole thing exists to answer. Asked of one document about one row, so
// that a row present in the other copy and absent here can be read as a removal rather
// than guessed at, with no record of what the two last agreed on and nothing to compare.
export function wasRemoved(gradebook: Gradebook, map: string, entity: string): boolean {
  return removalKey(map, entity) in gradebook.removals
}

// When a row last said something about itself.
//
// Three fields, because rows answer this differently: most carry updatedAt, a list entry
// carries setAt, and the rest carry only the createdAt they were made with. Read in that
// order, most specific first, so a row that has both is dated by the later one. A row that
// answers none of them returns undefined and is treated as undateable by the caller.
//
// Every content-keyed map now carries updatedAt, which is the case this has to answer well;
// createdAt is left in the list for the id-keyed rows, where a key cannot come back and the
// answer decides nothing.
function whenTheRowWasWritten(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null) return undefined
  for (const field of ['updatedAt', 'setAt', 'createdAt']) {
    const value = (row as Record<string, unknown>)[field]
    if (typeof value === 'string') return value
  }
  return undefined
}

// Whether a note about a removal still speaks for the row now offered under that key.
//
// wasRemoved answers "was this key taken out", which is the right question only while a
// key cannot come back. Six maps key a row by its content rather than by a minted id -- a
// score is the student and the assignment, a benchmark result the student and the window,
// a list entry the column and the student, a lesson the block and the date, a day plan the
// class and the date, a service requirement the activity and the child -- so the same key
// is exactly what a teacher produces by entering that cell again.
//
// This said four for as long as there were six. The three latest of them carried nothing
// that moved when a teacher wrote in them, so every one of their rows was undateable and
// fell to the rule below: a day marked closed again after the other computer had unmarked
// it was dropped without a word. They each carry updatedAt now, and the list above is what
// the key checks in schema/gradebook.ts enforce, so a seventh would be added there first.
//
// Without the comparison below, re-sitting a child on a test whose earlier result had been
// deleted on the other computer left the new mark silently unbringable: the note matched
// the key, the row was skipped, and the count the teacher was shown was zero, so nothing
// even said it had happened. The note stood for KEEP_NOTES_FOR_DAYS, so the cell stayed
// that way for the rest of the year.
//
// A row written after the note is a row that came back, and the note no longer describes
// it. A row written before the note is the one the note is about. An undateable row keeps
// the old behaviour, which errs towards honouring the teacher's deletion.
export function stillRemoved(
  gradebook: Gradebook,
  map: string,
  entity: string,
  row: unknown,
): boolean {
  const note = gradebook.removals[removalKey(map, entity)]
  if (note === undefined) return false
  const written = whenTheRowWasWritten(row)
  if (written === undefined) return true
  return Date.parse(written) <= Date.parse(note.at)
}
