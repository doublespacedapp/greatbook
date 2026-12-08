import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { notesAfter } from '@/domain/removals'
import { ENTITY_MAPS, type EntityMapName, type Gradebook, removalKey } from '@/domain/schema'
import { bringOverWhatIsOnlyThere, howManyAreOnlyThere } from '@/domain/what-is-only-there'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

const at = instant('2026-10-16T12:00:00.000Z')

const rowsOf = (gb: Gradebook, map: EntityMapName): Record<string, unknown> => gb[map]

// One row taken out, the way the app takes one out: through the notes, so the document
// ends up in the state a teacher's own deletion would leave it in.
function removedFrom(gb: Gradebook, map: EntityMapName): { next: Gradebook; id: string } {
  const rows = rowsOf(gb, map)
  const id = Object.keys(rows)[0]
  if (id === undefined) throw new Error(`the gradebook has nothing in ${map}`)
  const kept = Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id))
  const without = { ...gb, [map]: kept } as Gradebook
  return { next: { ...without, removals: notesAfter(gb, without, at) }, id }
}

describe('keeping this computer without throwing away the other one', () => {
  it('brings over a row the other copy has and this one never had', () => {
    // The case that cost a teacher a class set of benchmark scores. Nobody disagreed
    // about these rows: they simply were not entered on this computer.
    const shared = aGradebookWithSomethingEverywhere()
    const { next: here, id } = removedFrom(shared, 'benchmarkResults')
    // Here it was never entered rather than removed, so there is nothing on record.
    const neverHadIt: Gradebook = { ...here, removals: {} }

    const came = bringOverWhatIsOnlyThere(neverHadIt, shared)

    expect(came.kind).toBe('together')
    if (came.kind !== 'together') return
    expect(rowsOf(came.gradebook, 'benchmarkResults')[id]).toEqual(
      rowsOf(shared, 'benchmarkResults')[id],
    )
    expect(came.broughtOver).toBe(1)
  })

  it('leaves out a row this computer is on record as having removed', () => {
    // The other half, and the reason the notes had to exist before this could be written.
    // Without them these two cases are the same two documents.
    const shared = aGradebookWithSomethingEverywhere()
    const { next: here, id } = removedFrom(shared, 'behaviorRecords')
    expect(here.removals[removalKey('behaviorRecords', id)]).toBeDefined()

    const came = bringOverWhatIsOnlyThere(here, shared)

    expect(came.kind).toBe('together')
    if (came.kind !== 'together') return
    expect(rowsOf(came.gradebook, 'behaviorRecords')[id]).toBeUndefined()
    expect(came.broughtOver).toBe(0)
  })

  it('brings over what is only there in every map a gradebook has', () => {
    // Built from the gradebook with something in every map rather than a fixture, which
    // leaves a dozen of them empty: a sweep over one of those proves the rule for the few
    // somebody filled in and nothing about the rest.
    const shared = aGradebookWithSomethingEverywhere()
    for (const map of ENTITY_MAPS) {
      const { next, id } = removedFrom(shared, map)
      const neverHadIt: Gradebook = { ...next, removals: {} }

      const came = bringOverWhatIsOnlyThere(neverHadIt, shared)

      expect(came.kind, map).toBe('together')
      if (came.kind !== 'together') continue
      expect(rowsOf(came.gradebook, map)[id], map).toBeDefined()
    }
  })

  it('keeps this computer’s value where both copies hold the same row', () => {
    // It settles nothing, and says so: the teacher pressed keep what is here.
    const shared = aGradebookWithSomethingEverywhere()
    const id = Object.keys(shared.students)[0]
    if (id === undefined) throw new Error('no students')
    const mine = { ...shared.students[id], firstName: 'Ours' }
    const theirs = { ...shared.students[id], firstName: 'Theirs' }
    const here = { ...shared, students: { ...shared.students, [id]: mine } } as Gradebook
    const there = { ...shared, students: { ...shared.students, [id]: theirs } } as Gradebook

    const came = bringOverWhatIsOnlyThere(here, there)

    expect(came.kind).toBe('together')
    if (came.kind !== 'together') return
    expect(came.gradebook.students[id]?.firstName).toBe('Ours')
  })

  it('never removes anything from this computer', () => {
    // The promise bring-together.ts makes, holding here for the same reason. What the
    // other copy removed is on record, and this still does not act on it.
    const shared = aGradebookWithSomethingEverywhere()
    const { next: there, id } = removedFrom(shared, 'scores')

    const came = bringOverWhatIsOnlyThere(shared, there)

    expect(came.kind).toBe('together')
    if (came.kind !== 'together') return
    expect(rowsOf(came.gradebook, 'scores')[id]).toBeDefined()
    // And the other computer's note is carried, so the next comparison can still use it.
    expect(came.gradebook.removals[removalKey('scores', id)]).toBeDefined()
  })

  it('counts what would come over, and counts the same rows it brings', () => {
    const shared = aGradebookWithSomethingEverywhere()
    const first = removedFrom(shared, 'contactRecords')
    const second = removedFrom(first.next, 'behaviorRecords')
    const neverHadThem: Gradebook = { ...second.next, removals: {} }

    const came = bringOverWhatIsOnlyThere(neverHadThem, shared)

    expect(howManyAreOnlyThere(neverHadThem, shared)).toBe(2)
    expect(came.kind === 'together' ? came.broughtOver : -1).toBe(2)
  })

  it('does not count a row this computer removed on purpose', () => {
    const shared = aGradebookWithSomethingEverywhere()
    const { next: here } = removedFrom(shared, 'contactRecords')

    expect(howManyAreOnlyThere(here, shared)).toBe(0)
  })

  it('refuses rather than guessing when the two would not open', () => {
    // The backstop, and what makes this safe to attempt: the caller is left with exactly
    // the choice it had before.
    const shared = aGradebookWithSomethingEverywhere()
    const enrollmentId = Object.keys(shared.enrollments)[0]
    if (enrollmentId === undefined) throw new Error('no enrollments')
    const enrollment = shared.enrollments[enrollmentId]
    if (enrollment === undefined) throw new Error('no enrollment')
    const there = {
      ...shared,
      enrollments: {
        ...shared.enrollments,
        orphan: { ...enrollment, id: 'orphan', studentId: 'nobody' },
      },
    } as unknown as Gradebook
    const here: Gradebook = { ...shared, removals: {} }

    const came = bringOverWhatIsOnlyThere(here, there)

    expect(came.kind).toBe('cannotBeDone')
  })

  // A key that can come back, which is six of the maps: a score is the student and the
  // assignment, a benchmark result the student and the window, a list entry the column and
  // the student, a lesson the block and the date, a day the class and the date, a
  // requirement the activity and the child. Entering that cell again is exactly how a
  // teacher produces the same key a note was written about.
  //
  // The last three had no field to date them by that moved when a teacher wrote in them: a
  // day had no time on it at all, and a lesson and a requirement carried only the createdAt
  // they were made with. Each now carries updatedAt, stamped by the writers.
  const comeBack: readonly { map: EntityMapName; wrote: string }[] = [
    { map: 'benchmarkResults', wrote: 'updatedAt' },
    { map: 'scores', wrote: 'updatedAt' },
    { map: 'listEntries', wrote: 'setAt' },
    { map: 'lessons', wrote: 'updatedAt' },
    { map: 'dayPlans', wrote: 'updatedAt' },
    { map: 'serviceMinutes', wrote: 'updatedAt' },
  ]

  for (const { map, wrote } of comeBack) {
    it(`brings over a ${map} row entered again since the note was written`, () => {
      // The shape of the loss this closes. She deletes the cell on the desktop, re-sits
      // the child on the laptop, and the two meet with no record of what they last agreed
      // on. The note matches the key the new mark happens to have, so before this the row
      // was skipped -- and the count she was shown was zero, so nothing said it had.
      const shared = aGradebookWithSomethingEverywhere()
      const { next: here, id } = removedFrom(shared, map)
      expect(here.removals[removalKey(map, id)]).toBeDefined()

      const was = rowsOf(shared, map)[id]
      if (typeof was !== 'object' || was === null) throw new Error(`no ${map} row`)
      // The same key, written after the note rather than before it.
      const later = instant('2026-10-17T12:00:00.000Z')
      const there: Gradebook = {
        ...shared,
        [map]: { ...rowsOf(shared, map), [id]: { ...was, [wrote]: later } },
      }

      expect(howManyAreOnlyThere(here, there)).toBe(1)
      const came = bringOverWhatIsOnlyThere(here, there)

      expect(came.kind).toBe('together')
      if (came.kind !== 'together') return
      expect(rowsOf(came.gradebook, map)[id]).toBeDefined()
      expect(came.broughtOver).toBe(1)
    })
  }

  it('still leaves out a row whose note was written after the row', () => {
    // The other side of the same comparison, so that the fix above cannot be read as
    // "bring everything over". A note written after the row is a note about that row.
    const shared = aGradebookWithSomethingEverywhere()
    const { next: here, id } = removedFrom(shared, 'benchmarkResults')

    // The note is at `at`; the row the other copy still holds predates it.
    const was = rowsOf(shared, 'benchmarkResults')[id]
    if (typeof was !== 'object' || was === null) throw new Error('no benchmark result')
    const there = {
      ...shared,
      benchmarkResults: {
        ...rowsOf(shared, 'benchmarkResults'),
        [id]: { ...was, updatedAt: instant('2026-10-15T12:00:00.000Z') },
      },
    } as Gradebook

    expect(howManyAreOnlyThere(here, there)).toBe(0)
    const came = bringOverWhatIsOnlyThere(here, there)

    expect(came.kind).toBe('together')
    if (came.kind !== 'together') return
    expect(rowsOf(came.gradebook, 'benchmarkResults')[id]).toBeUndefined()
  })
})
