import { describe, expect, it } from 'vitest'

import { type MissedTopic, missedWithClass } from '@/domain/compute'
import { type CalendarDate, calendarDate } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import type { PulloutId, SubjectId } from '@/domain/ids'
import type { BlockRepeat } from '@/domain/schema'

// What a child misses of what the class does, when they are on a block of their own.
//
// Built by hand rather than read off the sample class, because the cases are about how two
// blocks meet -- a block that names a subject and an activity, a group that stays in the
// room, two blocks at once -- and each needs a day arranged to hold exactly one of them.

const everyDay: BlockRepeat = { kind: 'weekdays', days: [1, 2, 3, 4, 5], every: 1, unit: 'weeks' }
// One Monday, so every figure below is one day's minutes.
const monday: CalendarDate[] = [calendarDate('2026-09-14')]

// The row for one subject and activity together, or undefined where nothing was missed of it.
const rowOf = (
  rows: readonly MissedTopic[] | undefined,
  subjectId: SubjectId | undefined,
  pulloutId?: PulloutId,
): MissedTopic | undefined =>
  rows?.find((r) => r.subjectId === subjectId && r.pulloutId === pulloutId)

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { calendar: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-30')
  const math = b.subject('Math', '#2a78d6')
  const reading = b.subject('Reading', '#eb6834')
  const ada = b.student('Ada', 'Lovelace')
  const bo = b.student('Bo', 'Diddley')
  b.enroll(section, [ada, bo])
  const speech = b.pullout(section, 'Speech')
  const resource = b.pullout(section, 'Resource room')
  const centers = b.pullout(section, 'Centers')
  const assembly = b.pullout(section, 'Assembly')
  // The class's morning: a block with only words, one with a subject, one with a subject
  // and an activity, and one with only an activity.
  b.block(section, everyDay, '08:40', '09:00', { label: 'Homeroom' })
  b.block(section, everyDay, '09:00', '10:00', { subjectId: math.id })
  b.block(section, everyDay, '10:00', '11:00', { subjectId: reading.id, pulloutId: centers.id })
  b.block(section, everyDay, '11:00', '11:30', { pulloutId: assembly.id })
  return { b, section, math, reading, ada, bo, speech, resource, centers, assembly }
}

describe('what a student misses when not with the class', () => {
  it('cuts what was missed by subject and activity together', () => {
    const { b, section, math, reading, ada, speech, centers } = setup()
    // Out at speech from half past nine to quarter past ten: the last half hour of Math and
    // the first quarter hour of Reading during Centers.
    b.block(
      section,
      everyDay,
      '09:30',
      '10:15',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    const rows = missedWithClass(b.build(), section.id, monday).get(ada.id)
    expect(rowOf(rows, math.id)?.minutes).toBe(30)
    expect(rowOf(rows, reading.id, centers.id)?.minutes).toBe(15)
    // And not Reading on its own as well: the block was the pair.
    expect(rowOf(rows, reading.id)).toBeUndefined()
    expect(rows).toHaveLength(2)
  })

  it('counts a class block that names only an activity, and one that names neither', () => {
    const { b, section, ada, speech, assembly } = setup()
    b.block(
      section,
      everyDay,
      '08:50',
      '09:00',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    b.block(
      section,
      everyDay,
      '11:10',
      '11:30',
      { label: 'Early dismissal' },
      { students: [ada], place: 'away' },
    )
    const rows = missedWithClass(b.build(), section.id, monday).get(ada.id)
    expect(rowOf(rows, undefined, assembly.id)?.minutes).toBe(20)
    // Homeroom names no subject and no activity, and is the "everything else" row.
    expect(rowOf(rows, undefined)?.minutes).toBe(10)
  })

  it('says what had them, and the causes add up to the row', () => {
    const { b, section, math, ada, speech, resource } = setup()
    b.block(
      section,
      everyDay,
      '09:00',
      '09:20',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    b.block(
      section,
      everyDay,
      '09:40',
      '09:50',
      { pulloutId: resource.id },
      { students: [ada], place: 'away' },
    )
    const row = rowOf(missedWithClass(b.build(), section.id, monday).get(ada.id), math.id)
    expect(row?.minutes).toBe(30)
    expect(row?.causes.map((c) => [c.title, c.minutes])).toEqual([
      ['Speech', 20],
      ['Resource room', 10],
    ])
  })

  it('counts a group that stays in the room', () => {
    const { b, section, math, bo } = setup()
    b.block(
      section,
      everyDay,
      '09:10',
      '09:35',
      { label: 'Rug group' },
      { students: [bo], place: 'here' },
    )
    const row = rowOf(missedWithClass(b.build(), section.id, monday).get(bo.id), math.id)
    expect(row?.minutes).toBe(25)
    expect(row?.causes.map((c) => c.title)).toEqual(['Rug group'])
  })

  it('does not count a group in the room on the subject the class is on', () => {
    const { b, section, math, bo } = setup()
    // A Math group during Math is that child's Math.
    b.block(
      section,
      everyDay,
      '09:10',
      '09:35',
      { subjectId: math.id, label: 'Math group' },
      { students: [bo], place: 'here' },
    )
    expect(missedWithClass(b.build(), section.id, monday).get(bo.id)).toBeUndefined()
  })

  it('counts a block out of the room whatever subject it names', () => {
    const { b, section, math, bo } = setup()
    // Math somewhere else is still not the Math the class had.
    b.block(
      section,
      everyDay,
      '09:10',
      '09:35',
      { subjectId: math.id, label: 'Math support' },
      { students: [bo], place: 'away' },
    )
    const rows = missedWithClass(b.build(), section.id, monday).get(bo.id)
    expect(rowOf(rows, math.id)?.minutes).toBe(25)
  })

  it('counts a minute once for a child on two blocks at the same time', () => {
    const { b, section, math, ada, speech, resource } = setup()
    // Resource room from quarter past nine, speech from half past: fifteen minutes on both.
    // Forty-five minutes of Math gone, not sixty, and the block that starts first is given
    // the minutes they share.
    b.block(
      section,
      everyDay,
      '09:15',
      '09:45',
      { pulloutId: resource.id },
      { students: [ada], place: 'away' },
    )
    b.block(
      section,
      everyDay,
      '09:30',
      '10:00',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    const row = rowOf(missedWithClass(b.build(), section.id, monday).get(ada.id), math.id)
    expect(row?.minutes).toBe(45)
    expect(row?.causes.map((c) => [c.title, c.minutes])).toEqual([
      ['Resource room', 30],
      ['Speech', 15],
    ])
  })

  it('counts nothing for a child on no block of their own, or against a block held away', () => {
    const { b, section, reading, ada, bo, speech } = setup()
    // The class walks to the library for the hour after Assembly; Ada is at speech for it.
    b.block(section, everyDay, '11:30', '12:30', { subjectId: reading.id }, { place: 'away' })
    b.block(
      section,
      everyDay,
      '11:30',
      '12:00',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    const missed = missedWithClass(b.build(), section.id, monday)
    expect(missed.get(ada.id)).toBeUndefined()
    expect(missed.get(bo.id)).toBeUndefined()
  })
})
