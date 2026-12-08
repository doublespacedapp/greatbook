import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { KEEP_AT_MOST_NOTES, KEEP_NOTES_FOR_DAYS, notesAfter, wasRemoved } from '@/domain/removals'
import {
  ENTITY_MAPS,
  type EntityMapName,
  type Gradebook,
  type Removal,
  removalKey,
} from '@/domain/schema'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

const at = instant('2026-10-16T12:00:00.000Z')
const daysBefore = (days: number) =>
  instant(new Date(Date.parse(at) - days * 24 * 60 * 60 * 1000).toISOString())

// A gradebook is handled as a plain object here for the same reason bring-together.ts
// handles one loosely: the rules below are about rows disappearing from maps, and which
// map it was makes no difference to any of them.
const withoutFirstOf = (gb: Gradebook, map: EntityMapName): { next: Gradebook; id: string } => {
  const rows = gb[map] as Record<string, unknown>
  const id = Object.keys(rows)[0]
  if (id === undefined) throw new Error(`the gradebook has nothing in ${map}`)
  const rest = Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id))
  return { next: { ...gb, [map]: rest }, id }
}

describe('noting what a change took out', () => {
  it('writes nothing when nothing was removed', () => {
    const before = buildElementaryGradebook()
    const after = { ...before, schoolYear: '2027-28' }

    // The same object, not merely an equal one. An ordinary edit must not rebuild this.
    expect(notesAfter(before, after, at)).toBe(after.removals)
  })

  it('notes a row that is gone, saying which map it was in', () => {
    const before = buildElementaryGradebook()
    const { next, id } = withoutFirstOf(before, 'behaviorRecords')

    const notes = notesAfter(before, next, at)

    expect(notes[removalKey('behaviorRecords', id)]).toEqual({
      map: 'behaviorRecords',
      entity: id,
      at,
    })
    expect(wasRemoved({ ...next, removals: notes }, 'behaviorRecords', id)).toBe(true)
  })

  it('notes a removal from every map a gradebook has', () => {
    // Walked over ENTITY_MAPS rather than over a list written here, so that a map added to
    // the schema is covered the day it is added.
    //
    // Built from the gradebook with something in every map, not from a fixture. The
    // fixtures leave a dozen maps empty, and a sweep over one of those would skip them in
    // silence while reporting itself as passing -- proving the rule for the four maps
    // somebody happened to fill in and nothing about the rest.
    const before = aGradebookWithSomethingEverywhere()
    for (const map of ENTITY_MAPS) {
      const { next, id } = withoutFirstOf(before, map)
      expect(notesAfter(before, next, at)[removalKey(map, id)], map).toBeDefined()
    }
  })

  it('drops the note when the row is back', () => {
    // Left behind, the note would tell the other computer that a row it can see right
    // here was deliberately taken out, and the next merge would take it out again.
    const before = buildElementaryGradebook()
    const { next, id } = withoutFirstOf(before, 'students')
    const gone = { ...next, removals: notesAfter(before, next, at) }
    expect(wasRemoved(gone, 'students', id)).toBe(true)

    const backAgain = { ...gone, students: before.students }

    expect(notesAfter(gone, backAgain, at)[removalKey('students', id)]).toBeUndefined()
  })

  it('keeps notes from before this change', () => {
    const before = buildElementaryGradebook()
    const first = withoutFirstOf(before, 'students')
    const afterFirst = { ...first.next, removals: notesAfter(before, first.next, at) }
    const second = withoutFirstOf(afterFirst, 'behaviorRecords')

    const notes = notesAfter(afterFirst, second.next, at)

    expect(notes[removalKey('students', first.id)]).toBeDefined()
    expect(notes[removalKey('behaviorRecords', second.id)]).toBeDefined()
  })

  it('lets go of a note older than a school year', () => {
    const before = buildElementaryGradebook()
    const stale: Removal = {
      map: 'students',
      entity: 'long-gone',
      at: daysBefore(KEEP_NOTES_FOR_DAYS + 1),
    }
    const recent: Removal = { map: 'students', entity: 'lately', at: daysBefore(2) }
    const withNotes: Gradebook = {
      ...before,
      removals: {
        [removalKey('students', 'long-gone')]: stale,
        [removalKey('students', 'lately')]: recent,
      },
    }
    const { next } = withoutFirstOf(withNotes, 'behaviorRecords')

    const notes = notesAfter(withNotes, next, at)

    expect(notes[removalKey('students', 'long-gone')]).toBeUndefined()
    expect(notes[removalKey('students', 'lately')]).toBeDefined()
  })

  it('keeps a note whose instant cannot be read', () => {
    // Not evidence of age. Throwing away what cannot be dated would quietly lose the
    // newest notes on a machine whose clock is wrong.
    const before = buildElementaryGradebook()
    const undated = { map: 'students', entity: 'undated', at: 'not an instant' } as Removal
    const withNotes: Gradebook = {
      ...before,
      removals: { [removalKey('students', 'undated')]: undated },
    }
    const { next } = withoutFirstOf(withNotes, 'behaviorRecords')

    expect(notesAfter(withNotes, next, at)[removalKey('students', 'undated')]).toBeDefined()
  })

  it('stops at a ceiling, oldest first', () => {
    const before = buildElementaryGradebook()
    const many: Record<string, Removal> = {}
    for (let i = 0; i < KEEP_AT_MOST_NOTES + 5; i += 1) {
      // Older the higher the number, so the ones dropped are known by name.
      const entity = `row-${String(i).padStart(6, '0')}`
      many[removalKey('students', entity)] = { map: 'students', entity, at: daysBefore(i / 1000) }
    }
    const withNotes: Gradebook = { ...before, removals: many }
    const { next } = withoutFirstOf(withNotes, 'behaviorRecords')

    const notes = notesAfter(withNotes, next, at)

    expect(Object.keys(notes)).toHaveLength(KEEP_AT_MOST_NOTES)
    expect(notes[removalKey('students', 'row-000000')]).toBeDefined()
    expect(
      notes[removalKey('students', `row-${String(KEEP_AT_MOST_NOTES + 4).padStart(6, '0')}`)],
    ).toBeUndefined()
  })
})
