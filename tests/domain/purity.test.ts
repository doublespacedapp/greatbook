import { describe, expect, it } from 'vitest'

import { bringTogether } from '@/domain/bring-together'
import { canonicalJson } from '@/domain/canonical'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { actions } from '@/store'

// Bringing two copies together must not touch either of them.
//
// Not a matter of taste. Every row it decides to keep is still the very object one of the
// two documents holds, and one of those documents is the gradebook on screen -- so a rule
// that changed a row rather than choosing between two would reach back into what the
// teacher is looking at. The store's documents come from immer, which freezes them, so it
// would not even fail quietly: it would throw, in the middle of a sync nobody asked for.
//
// Frozen on purpose here, because that is how the app hands them over, and because a test
// that only compared the documents afterwards would pass for a mutation that happened to
// write the same value back.

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const inner of Object.values(value)) deepFreeze(inner)
    Object.freeze(value)
  }
  return value
}

const laptop = '2026-10-01T09:00:00.000Z'

describe('bringing two copies together', () => {
  function twoAfternoons() {
    const base = buildElementaryGradebook()
    const ours = structuredClone(base)
    const theirs = structuredClone(base)
    const mine = Object.values(ours.students)[0]
    const yours = Object.values(theirs.students)[1]
    if (mine === undefined || yours === undefined) throw new Error('the fixture has changed')
    mine.firstName = 'Ada'
    yours.firstName = 'Bo'
    return { base, ours, theirs }
  }

  it('leaves the two documents it was given exactly as they were', () => {
    const { base, ours, theirs } = twoAfternoons()
    const asTheyWere = [base, ours, theirs].map(canonicalJson)

    const outcome = bringTogether(deepFreeze(base), deepFreeze(ours), deepFreeze(theirs))

    expect(outcome.kind).toBe('together')
    expect([base, ours, theirs].map(canonicalJson)).toEqual(asTheyWere)
  })

  it('tidies a copy group without reaching into the gradebook on screen', () => {
    // The one rule that changes a row rather than choosing between two: a group with a
    // single member left in it is not a group. It used to do that to the row itself, which
    // threw the moment either document was frozen -- which is to say, in the app.
    const { base, ours, theirs } = twoAfternoons()
    const withAGroup = structuredClone(ours)
    const assignment = Object.values(withAGroup.assignments)[0]
    if (assignment === undefined) throw new Error('the fixture has no work in it')
    assignment.copyGroupId = 'gggggggggggg' as never

    const outcome = bringTogether(deepFreeze(base), deepFreeze(withAGroup), deepFreeze(theirs))

    expect(outcome.kind).toBe('together')
    // The group of one is gone from the result, and still there in what it was given.
    expect(
      outcome.kind === 'together'
        ? Object.values(outcome.gradebook.assignments).some((a) => a.copyGroupId !== undefined)
        : true,
    ).toBe(false)
    expect(withAGroup.assignments[assignment.id]?.copyGroupId).toBe('gggggggggggg')
  })

  it('puts a list in order without renumbering the rows it was given', () => {
    // The other rule that writes to a row rather than picking one.
    const base = buildElementaryGradebook()
    const first = Object.values(base.sections)[0]
    if (first === undefined) throw new Error('the fixture has no class in it')
    const roster = Object.values(base.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)

    const ours = structuredClone(base)
    actions.reorderRoster(ours, first.id, [...roster].reverse(), laptop as never)
    const theirs = structuredClone(base)
    const yours = Object.values(theirs.students)[1]
    if (yours === undefined) throw new Error('the fixture has changed')
    yours.firstName = 'Bo'
    const asTheyWere = canonicalJson(ours)
    const outcome = bringTogether(deepFreeze(base), deepFreeze(ours), deepFreeze(theirs))

    expect(outcome.kind).toBe('together')
    expect(canonicalJson(ours)).toBe(asTheyWere)
  })
})
