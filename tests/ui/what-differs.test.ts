import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { type BroughtTogether, bringTogether } from '@/domain/bring-together'
import { type Instant, instant } from '@/domain/dates'
import { buildSecondaryGradebook } from '@/domain/fixtures'
import { notesAfter } from '@/domain/removals'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'
import { differenceShown } from '@/ui/lib/what-differs'

// Turning a difference between two copies into something a teacher can answer.
//
// Every one of these runs the real merge over two real copies and then asks what the panel
// would show, because the thing being tested is the join: a sentence that names a row the
// question does not carry, or a comparison over rows that all read the same, is a panel
// asking a teacher to choose between two things it has not shown them.

const laptop = instant('2026-10-01T09:00:00.000Z')
const desktop = instant('2026-10-01T15:00:00.000Z')

// An edit as the app makes it, notes and all: the store writes a removal note for every
// row a change takes out, and the merge reads those notes rather than inferring a removal
// from absence. Without them a cascade arrives as a document the app never produces --
// every deletion in it unexplained -- and the merge rightly asks about each one.
const edited = (
  gb: Gradebook,
  edit: (draft: Gradebook) => void,
  at: Instant = laptop,
): Gradebook => {
  const changed = produce(gb, edit)
  const notes = notesAfter(gb, changed, at)
  return notes === changed.removals
    ? changed
    : produce(changed, (draft) => {
        draft.removals = notes
      })
}

function asked(outcome: BroughtTogether) {
  if (outcome.kind !== 'needsTheTeacher') throw new Error(`expected questions, got ${outcome.kind}`)
  return outcome.questions
}

function aClassWithARoster() {
  const base = buildSecondaryGradebook()
  const section = Object.values(base.sections)[0]
  if (section === undefined) throw new Error('the fixture has no class')
  const roster = Object.values(base.enrollments)
    .filter((one) => one.sectionId === section.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (roster.length < 3) throw new Error('the fixture roster is too short')
  return { base, section, roster }
}

describe('an order', () => {
  it('shows each copy in its own order, rather than nothing at all', () => {
    // The question names a whole scope and carries no rows, so comparing row by row found
    // every one of them identical -- sortOrder is not compared -- and the panel offered a
    // choice between two orders with an empty table under it.
    const { base, section, roster } = aClassWithARoster()
    const ids = roster.map((one) => one.studentId)
    const ours = edited(base, (d) => {
      actions.reorderRoster(d, section.id, [...ids].reverse(), laptop)
    })
    const theirs = edited(base, (d) => {
      const swapped = [ids[1], ids[0], ...ids.slice(2)].filter((id) => id !== undefined)
      actions.reorderRoster(d, section.id, swapped, desktop)
    })

    const question = asked(bringTogether(base, ours, theirs))[0]
    if (question === undefined) throw new Error('nothing was asked')
    const shown = differenceShown(question, ours, theirs)

    expect(shown.sentence).toContain(section.name)
    expect(shown.rows).toHaveLength(1)
    const first = Object.values(ours.students).find((s) => s.id === ids[ids.length - 1])
    expect(shown.rows[0]?.here).toContain(first?.firstName ?? '')
    expect(shown.rows[0]?.here).not.toEqual(shown.rows[0]?.there)
  })

  it('does not repeat the class on every child in the list', () => {
    // The sentence has already said which roster this is, so saying it again beside every
    // name turned a comparison of two orders into a wall of one class name.
    const { base, section, roster } = aClassWithARoster()
    const ids = roster.map((one) => one.studentId)
    const ours = edited(base, (d) => {
      actions.reorderRoster(d, section.id, [...ids].reverse(), laptop)
    })
    const theirs = edited(base, (d) => {
      const swapped = [ids[1], ids[0], ...ids.slice(2)].filter((id) => id !== undefined)
      actions.reorderRoster(d, section.id, swapped, desktop)
    })

    const question = asked(bringTogether(base, ours, theirs))[0]
    if (question === undefined) throw new Error('nothing was asked')
    const shown = differenceShown(question, ours, theirs)

    expect(shown.rows[0]?.here).not.toContain(section.name)
  })
})

describe('a value the gradebook keeps about itself', () => {
  it('shows both names, which are in no row for the panel to read', () => {
    const base = buildSecondaryGradebook()
    const ours = produce(base, (d) => {
      d.meta.name = 'Room 12'
    })
    const theirs = produce(base, (d) => {
      d.meta.name = 'Grade 4 Blue'
    })

    const question = asked(bringTogether(base, ours, theirs))[0]
    if (question === undefined) throw new Error('nothing was asked')
    const shown = differenceShown(question, ours, theirs)

    expect(shown.rows).toHaveLength(1)
    expect(shown.rows[0]?.here).toBe('Room 12')
    expect(shown.rows[0]?.there).toBe('Grade 4 Blue')
  })
})

describe('something removed that the other computer leaned on', () => {
  it('lists what is at stake rather than the whole cascade', () => {
    // Taking a child off a roster removes her, her place on it and every mark she had, so
    // the question governs seven rows that all read "not there" -- six of which are the
    // removal doing what it is meant to. What a teacher is deciding about is the work
    // entered here since.
    const { base, section, roster } = aClassWithARoster()
    const child = roster[0]
    const assignment = Object.values(base.assignments).find((one) => one.sectionId === section.id)
    if (child === undefined || assignment === undefined) throw new Error('the fixture changed')

    const ours = edited(base, (d) => {
      actions.applyScoreInput(
        d,
        child.studentId,
        assignment.id,
        { kind: 'set', status: { kind: 'scored', value: 9 } },
        laptop,
      )
    })
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, section.id, child.studentId, desktop)
    })

    const question = asked(bringTogether(base, ours, theirs)).find(
      (one) => one.because.kind === 'removedButLeanedOn',
    )
    if (question === undefined) throw new Error('no removal was asked about')
    const shown = differenceShown(question, ours, theirs)

    // The mark, and not the rest of the cascade.
    expect(shown.rows).toHaveLength(1)
    expect(shown.rows[0]?.here).toBe('9')
    expect(shown.rows[0]?.there).toBeUndefined()
    // And the sentence counts the same thing the table shows.
    expect(shown.sentence).toContain('1 thing here would also be removed')
  })
})
