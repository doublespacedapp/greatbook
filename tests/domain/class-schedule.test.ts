import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { calendarDate, instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import { createEmptyGradebook } from '@/domain/defaults'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook, Section, Student, Subject } from '@/domain/schema'
import type { ClassBundle } from '@/domain/transfer'
import {
  ALL_PARTS,
  countParts,
  deserializeClass,
  extractClass,
  insertClass,
  serializeClass,
} from '@/domain/transfer'

// The week travels with a class and the days that differ do not.
//
// Both halves have a silent failure. A duplicate that quietly dropped the schedule would
// look like a class a teacher had simply not set up yet; a template that carried the
// closures would arrive in another teacher's gradebook asserting another district's
// holidays. Neither says anything when it goes wrong, which is what earns them a test of
// their own rather than a line in the bundle's.
const at = instant('2026-10-01T00:00:00.000Z')

function setup(): { gb: Gradebook; section: Section; math: Subject; ada: Student } {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { calendar: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const ada = b.student('Ada', 'Lovelace')
  const ben = b.student('Ben', 'Carver')
  b.enroll(section, [ada, ben])
  const math = b.subject('Math', '#2a78d6', '➗')
  const speech = b.pullout(section, 'Speech', { minutesPerWeek: 60 })

  const mondays = { kind: 'weekdays' as const, days: [1], every: 1, unit: 'weeks' as const }
  b.block(section, mondays, '09:00', '10:00', { subjectId: math.id })
  b.block(section, mondays, '10:00', '10:20', { label: 'Recess' }, { place: 'away' })
  b.block(
    section,
    mondays,
    '09:10',
    '09:40',
    { pulloutId: speech.id },
    {
      students: [ada],
      place: 'away',
    },
  )

  // The two kinds of day that must not travel.
  b.day(section, '2026-09-07', { kind: 'closed' }, { note: 'Labor Day' })
  // A one-off block on one date, which is what a rearranged day is made of now. It does
  // travel with the class, unlike the day plans, because it is an ordinary block.
  b.day(section, '2026-09-25', { kind: 'asUsual' }, { note: 'Field trip' })
  b.block(
    section,
    { kind: 'once' },
    '09:00',
    '14:00',
    { label: 'Aquarium' },
    {
      place: 'away',
      from: '2026-09-25',
    },
  )

  return { gb: b.build(), section, math, ada }
}

const valid = (gb: Gradebook): Gradebook => {
  const parsed = parseGradebook(gb)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return gb
}

// A template written before a feature existed, which is a file somebody already has.
//
// deserializeClass defaults every missing array to empty, and that defaulting is the whole
// reason an old template opens and simply brings none of what it predates. The list of
// fields it does that for used to be kept by hand, so a field added to the bundle and
// forgotten there arrived as undefined -- and landing it walked that undefined rather than
// reporting an empty week.
describe('a template written before these features existed', () => {
  const asOlder = (...gone: string[]) => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    const written = JSON.parse(serializeClass(bundle)) as Record<string, unknown>
    // Left out rather than emptied, which is the whole point: a key holding [] is not what
    // an older app wrote, and it is the one thing that would hide a reader which never
    // defaulted the field at all.
    const older = Object.fromEntries(
      Object.entries({ ...written, formatVersion: 1 }).filter(([key]) => !gone.includes(key)),
    )
    return deserializeClass(JSON.stringify(older))
  }

  const landedInto = (bundle: ClassBundle) =>
    produce(
      createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' }),
      (d) => {
        insertClass(d, bundle, { name: 'Landed', parts: ALL_PARTS }, at)
      },
    )

  it('opens one with no schedule fields, and brings no week', () => {
    const reread = asOlder('rotations', 'timeBlocks', 'pullouts')
    expect(reread.isOk()).toBe(true)
    const bundle = reread._unsafeUnwrap()
    expect(bundle.timeBlocks).toEqual([])
    expect(bundle.pullouts).toEqual([])
    expect(bundle.rotations).toEqual([])

    const next = landedInto(bundle)
    expect(Object.keys(next.timeBlocks)).toHaveLength(0)
    valid(next)
  })

  it('opens one with no lists fields, and brings no columns', () => {
    const reread = asOlder('lists', 'listOptions')
    expect(reread.isOk()).toBe(true)
    const bundle = reread._unsafeUnwrap()
    expect(bundle.lists).toEqual([])
    expect(bundle.listOptions).toEqual([])

    const next = landedInto(bundle)
    expect(Object.keys(next.lists)).toHaveLength(0)
    valid(next)
  })
})

describe('a class template', () => {
  it('carries the blocks and the pullouts', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    // No rotation on this class, which is what an ordinary week is.
    expect(bundle?.rotations).toEqual([])
    expect(bundle?.pullouts.map((s) => s.name)).toEqual(['Speech'])
    // The week's three blocks, and not the field trip's.
    expect(bundle?.timeBlocks).toHaveLength(4)
  })

  it('leaves the days that differ behind, and the blocks belonging to one', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, ALL_PARTS, at)
    expect(bundle?.timeBlocks.every((b) => b.sectionId === section.id)).toBe(true)
    // There is no field on the bundle for them at all, which is the point: a part that
    // could be switched on is a part somebody eventually switches on.
    expect('dayPlans' in (bundle ?? {})).toBe(false)
  })

  it('carries nothing when the teacher did not ask for the schedule', () => {
    const { gb, section } = setup()
    const bundle = extractClass(gb, section.id, { ...ALL_PARTS, schedule: false }, at)
    expect(bundle?.rotations).toEqual([])
    expect(bundle?.pullouts).toEqual([])
    expect(bundle?.timeBlocks).toEqual([])
  })

  it('counts the blocks, which is what a teacher would call the size of a week', () => {
    const { gb, section } = setup()
    expect(countParts(gb, section.id).schedule).toBe(4)
  })
})

describe('a class landing', () => {
  const duplicate = (gb: Gradebook, section: Section, parts = ALL_PARTS): Gradebook => {
    const bundle = extractClass(gb, section.id, parts, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    return valid(
      produce(gb, (d) => {
        insertClass(d, bundle, { name: 'Room 2', parts }, at)
      }),
    )
  }

  const newClassIn = (gb: Gradebook) => {
    const section = Object.values(gb.sections).find((s) => s.name === 'Room 2')
    if (section === undefined) throw new Error('no copy')
    return section
  }

  it('arrives with a week of its own', () => {
    const { gb, section } = setup()
    const after = duplicate(gb, section)
    const copy = newClassIn(after)
    const blocks = Object.values(after.timeBlocks).filter((b) => b.sectionId === copy.id)
    expect(blocks).toHaveLength(4)
    // And no schedule row to carry them, because a block says its own days.
    expect(Object.values(after.rotations).filter((r) => r.sectionId === copy.id)).toHaveLength(0)
  })

  it('points its blocks at its own subject rather than the original one', () => {
    const { gb, section, math } = setup()
    const after = duplicate(gb, section)
    const copy = newClassIn(after)
    const block = Object.values(after.timeBlocks).find(
      (b) => b.sectionId === copy.id && b.topic.subjectId !== undefined,
    )
    if (block?.topic.subjectId === undefined) throw new Error('no subject block')
    expect(block.topic.subjectId).not.toBe(math.id)
    expect(after.subjects[block.topic.subjectId]?.sectionId).toBe(copy.id)
  })

  it('points a pull-out at its own pullout and its own students', () => {
    const { gb, section, ada } = setup()
    const after = duplicate(gb, section)
    const copy = newClassIn(after)
    const block = Object.values(after.timeBlocks).find(
      (b) => b.sectionId === copy.id && b.topic.pulloutId !== undefined,
    )
    if (block?.topic.pulloutId === undefined) throw new Error('no pullout block')
    expect(after.pullouts[block.topic.pulloutId]?.sectionId).toBe(copy.id)
    // The same child, because the roster came too and a student is shared by the whole
    // gradebook. What must not happen is the id being left as it was while the enrollment
    // was re-made.
    if (block.audience.kind !== 'theseStudents') throw new Error('lost its students')
    expect(block.audience.studentIds).toEqual([ada.id])
  })

  it('drops a pull-out when the roster did not come, rather than naming another class of students', () => {
    const { gb, section } = setup()
    const after = duplicate(gb, section, { ...ALL_PARTS, students: false })
    const copy = newClassIn(after)
    const blocks = Object.values(after.timeBlocks).filter((b) => b.sectionId === copy.id)
    expect(blocks.every((b) => b.audience.kind === 'wholeClass')).toBe(true)
    expect(blocks).toHaveLength(3)
  })

  it('is in no copy group, because a duplicate is a copy rather than a shared one', () => {
    // A group means "these classes keep the same one, and editing it edits all of them",
    // which is something a teacher asks for with the class picker afterwards.
    const { gb, section } = setup()
    const after = duplicate(gb, section)
    const copy = newClassIn(after)
    expect(
      Object.values(after.rotations)
        .filter((r) => r.sectionId === copy.id)
        .every((r) => r.copyGroupId === undefined),
    ).toBe(true)
    expect(
      Object.values(after.pullouts)
        .filter((s) => s.sectionId === copy.id)
        .every((s) => s.copyGroupId === undefined),
    ).toBe(true)
  })

  it('has none of the days that belonged to the original', () => {
    const { gb, section } = setup()
    const after = duplicate(gb, section)
    const copy = newClassIn(after)
    expect(Object.values(after.dayPlans).filter((d) => d.sectionId === copy.id)).toEqual([])
    // And the original still has both of its own.
    expect(Object.values(after.dayPlans).filter((d) => d.sectionId === section.id)).toHaveLength(2)
  })

  it('leaves the original class untouched', () => {
    const { gb, section } = setup()
    const after = duplicate(gb, section)
    expect(Object.values(after.timeBlocks).filter((b) => b.sectionId === section.id)).toHaveLength(
      4,
    )
    expect(
      Object.values(after.dayPlans).filter(
        (d) => d.sectionId === section.id && d.date === calendarDate('2026-09-07'),
      ),
    ).toHaveLength(1)
  })
})
