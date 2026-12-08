import { describe, expect, it } from 'vitest'

import { type BehaviorMinutes, teachingMissedToBehaviors } from '@/domain/compute'
import { type DateRange, calendarDate } from '@/domain/dates'
import { GradebookBuilder, buildElementaryGradebook } from '@/domain/fixtures'
import type { SectionId, StudentId } from '@/domain/ids'
import type { PulloutId, SubjectId } from '@/domain/ids'
import type { BlockRepeat, Subject } from '@/domain/schema'

// The minutes one child lost of one subject and activity together, or undefined where they
// lost none. No activity unless one is named, which is the block that is only a subject.
//
// Of what the class was doing, that is: a row for a block of the child's own is read with
// lostOfOwn below.
const lost = (
  rows: readonly BehaviorMinutes[] | undefined,
  subjectId: SubjectId | undefined,
  pulloutId?: PulloutId,
): number | undefined =>
  rows?.find((r) => r.own === undefined && r.subjectId === subjectId && r.pulloutId === pulloutId)
    ?.minutes

// The minutes one child lost of a block of their own, by what the block is called.
const lostOfOwn = (
  rows: readonly BehaviorMinutes[] | undefined,
  title: string,
): number | undefined => rows?.find((r) => r.own?.title === title)?.minutes

// What interfering behavior costs in teaching: a record with a time and a length, laid
// over the timetable for its day.
//
// The headline figures are read off the elementary fixture, the way the schedule's own
// figures are, because that fixture is what every screenshot and the guided tour show. The
// edges -- a child already out of the room, a block held away, a closed day, a record
// missing one of its two fields -- are built by hand, because the fixture does not happen
// to hold them and a case that is only true of an invented document is still a case the
// app meets.

describe('teaching missed to behavior, in the sample class', () => {
  const gb = buildElementaryGradebook()
  const room14 = Object.values(gb.sections)[0]
  if (room14 === undefined) throw new Error('the elementary fixture has changed shape')
  const section: SectionId = room14.id
  const quarter1 = Object.values(gb.terms).find(
    (t) => t.sectionId === section && t.name === 'Quarter 1',
  )
  if (quarter1 === undefined) throw new Error('the fixture has a first quarter')
  const range: DateRange = { start: quarter1.startDate, end: quarter1.endDate }
  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const at = (i: number): StudentId => {
    const id = roster[i]?.studentId
    if (id === undefined) throw new Error('no roster')
    return id
  }
  const subjectNamed = (name: string): Subject => {
    const found = Object.values(gb.subjects).find((s) => s.name === name)
    if (found === undefined) throw new Error(`the fixture has no ${name}`)
    return found
  }

  it('places each timed record against the subject the class was in', () => {
    const missed = teachingMissedToBehaviors(gb, section, range, {})
    // Six minutes of calling out at twenty past ten on a Monday is six minutes of the
    // reading group this child is in at that hour, and not of the Reading the rest of the
    // class was having. Three minutes at five to ten is three of Math. The records during
    // recess cost nothing: there was no teaching to miss.
    expect(lostOfOwn(missed.byStudent.get(at(2)), 'Reading group')).toBe(6)
    expect(lost(missed.byStudent.get(at(2)), subjectNamed('Reading').id)).toBeUndefined()
    expect(lost(missed.byStudent.get(at(2)), subjectNamed('Math').id)).toBe(3)
    expect(missed.byStudent.get(at(2))?.length).toBe(2)
    // Two Tuesday afternoons out of seat, five and eight minutes, both during Science.
    expect(lost(missed.byStudent.get(at(7)), subjectNamed('Science').id)).toBe(13)
  })

  it('says how much of the log the figure is built from', () => {
    const missed = teachingMissedToBehaviors(gb, section, range, {})
    // Nine interfering records in the quarter. One has a time and no length and one has
    // neither, so seven are in the figures; nothing has a length without a time.
    expect(missed.records).toBe(9)
    expect(missed.placed).toBe(7)
    expect(missed.unplaced).toBe(0)
  })

  it('narrows to one child, one behavior, or one antecedent', () => {
    const one = teachingMissedToBehaviors(gb, section, range, { studentId: at(7) })
    expect([...one.byStudent.keys()]).toEqual([at(7)])
    expect(one.records).toBe(2)

    const outOfSeat = Object.values(gb.behaviors).find((b) => b.name === 'Out of seat')
    const transition = Object.values(gb.antecedents).find((a) => a.name === 'Transition')
    if (outOfSeat === undefined || transition === undefined) throw new Error('fixture changed')
    const seat = teachingMissedToBehaviors(gb, section, range, { behaviorIds: [outOfSeat.id] })
    expect(lost(seat.byStudent.get(at(7)), subjectNamed('Science').id)).toBe(13)
    expect(lost(seat.byStudent.get(at(2)), subjectNamed('Math').id)).toBeUndefined()
    const after = teachingMissedToBehaviors(gb, section, range, { antecedentIds: [transition.id] })
    expect(lostOfOwn(after.byStudent.get(at(2)), 'Reading group')).toBe(6)
    expect(lost(after.byStudent.get(at(2)), subjectNamed('Math').id)).toBeUndefined()
  })

  it('reads only the dates asked for', () => {
    const october = teachingMissedToBehaviors(
      gb,
      section,
      {
        start: calendarDate('2026-10-01'),
        end: calendarDate('2026-10-31'),
      },
      {},
    )
    expect(october.byStudent.get(at(2))).toBeUndefined()
    expect(october.records).toBe(1)
  })
})

describe('teaching missed to behavior, at the edges', () => {
  const everyDay: BlockRepeat = { kind: 'weekdays', days: [1, 2, 3, 4, 5], every: 1, unit: 'weeks' }
  const september: DateRange = {
    start: calendarDate('2026-09-01'),
    end: calendarDate('2026-09-30'),
  }

  function setup() {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { behaviors: true, calendar: true } })
    b.term(section, 'Quarter 1', '2026-09-01', '2026-10-30')
    const math = b.subject('Math', '#2a78d6')
    const reading = b.subject('Reading', '#eb6834')
    const ada = b.student('Ada', 'Lovelace')
    const bo = b.student('Bo', 'Diddley')
    b.enroll(section, [ada, bo])
    const calling = b.behavior(section, 'Calling out', 'interfering')
    const helping = b.behavior(section, 'Helped a classmate', 'desired')
    const speech = b.pullout(section, 'Speech')
    // Math in the room, then Reading held somewhere else: a walk down to the library.
    b.block(section, everyDay, '09:00', '10:00', { subjectId: math.id })
    b.block(section, everyDay, '10:00', '11:00', { subjectId: reading.id }, { place: 'away' })
    // Ada is out at speech for the last half hour of Math.
    b.block(
      section,
      everyDay,
      '09:30',
      '10:00',
      { pulloutId: speech.id },
      {
        students: [ada],
        place: 'away',
        teacher: 'notWithThem',
      },
    )
    b.day(section, '2026-09-16', { kind: 'closed' })
    return { b, section, math, reading, ada, bo, calling, helping }
  }

  it('counts minutes during a block out of the room against that block', () => {
    const { b, section, math, ada, calling } = setup()
    // Twenty minutes from twenty past nine: ten of them in Math with the class, and ten of
    // them at speech, which is the teaching this child was getting by then. Those ten are
    // lost speech, and are not Math a second time.
    b.behaviorRecord({
      student: ada,
      behavior: calling,
      date: '2026-09-14',
      time: '09:20',
      minutes: 20,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(lost(missed.byStudent.get(ada.id), math.id)).toBe(10)
    expect(lostOfOwn(missed.byStudent.get(ada.id), 'Speech')).toBe(10)
    expect(missed.byStudent.get(ada.id)).toHaveLength(2)
  })

  it('counts a block held away from the room as no teaching missed', () => {
    const { b, section, bo, calling } = setup()
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '10:10',
      minutes: 5,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(missed.byStudent.get(bo.id)).toBeUndefined()
    expect(missed.placed).toBe(1)
  })

  it('counts nothing on a day the school was closed', () => {
    const { b, section, bo, calling } = setup()
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-16',
      time: '09:10',
      minutes: 10,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(missed.byStudent.get(bo.id)).toBeUndefined()
  })

  it('clips a record that runs past the end of a block', () => {
    const { b, section, math, bo, calling } = setup()
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-17',
      time: '09:55',
      minutes: 10,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(lost(missed.byStudent.get(bo.id), math.id)).toBe(5)
  })

  it('reports a length with no time apart, and a time with no length not at all', () => {
    const { b, section, bo, calling } = setup()
    b.behaviorRecord({ student: bo, behavior: calling, date: '2026-09-14', minutes: 7 })
    b.behaviorRecord({ student: bo, behavior: calling, date: '2026-09-14', time: '09:05' })
    b.behaviorRecord({ student: bo, behavior: calling, date: '2026-09-14' })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(missed.records).toBe(3)
    expect(missed.placed).toBe(0)
    expect(missed.unplaced).toBe(7)
    expect(missed.byStudent.size).toBe(0)
  })

  it('reads interfering behavior only, and a record naming both kinds', () => {
    const { b, section, math, bo, calling, helping } = setup()
    b.behaviorRecord({
      student: bo,
      behavior: helping,
      date: '2026-09-14',
      time: '09:05',
      minutes: 10,
    })
    b.behaviorRecord({
      student: bo,
      behavior: [calling, helping],
      date: '2026-09-15',
      time: '09:05',
      minutes: 4,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(missed.records).toBe(1)
    expect(lost(missed.byStudent.get(bo.id), math.id)).toBe(4)
  })

  it('counts a block that names only an activity, under the activity', () => {
    const { b, section, bo, calling } = setup()
    const assembly = b.pullout(section, 'Assembly')
    b.block(section, everyDay, '11:00', '11:30', { pulloutId: assembly.id })
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '11:05',
      minutes: 10,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(lost(missed.byStudent.get(bo.id), undefined, assembly.id)).toBe(10)
  })

  it('cuts a block that names a subject and an activity as the pair', () => {
    const { b, section, math, bo, calling } = setup()
    const centers = b.pullout(section, 'Centers')
    b.block(section, everyDay, '11:00', '11:30', { subjectId: math.id, pulloutId: centers.id })
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '11:05',
      minutes: 10,
    })
    // And four minutes of the Math that had no activity on it, the same morning.
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '09:05',
      minutes: 4,
    })
    const rows = teachingMissedToBehaviors(b.build(), section.id, september, {}).byStudent.get(
      bo.id,
    )
    // Two rows, because they were two different things the class was doing: neither is
    // folded into the other for sharing a subject.
    expect(lost(rows, math.id, centers.id)).toBe(10)
    expect(lost(rows, math.id)).toBe(4)
  })

  it('counts a behavior during a group in the room against the group', () => {
    const { b, section, math, bo, calling } = setup()
    // On the rug for the first half hour of Math. Bo is being taught there, and eight
    // minutes of calling out cost eight minutes of the group, not of the Math lesson the
    // rest of the class was having.
    b.block(
      section,
      everyDay,
      '09:00',
      '09:30',
      { label: 'Rug group' },
      { students: [bo], place: 'here' },
    )
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '09:10',
      minutes: 8,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(lostOfOwn(missed.byStudent.get(bo.id), 'Rug group')).toBe(8)
    expect(lost(missed.byStudent.get(bo.id), math.id)).toBeUndefined()
  })

  it('counts a behavior during a block of their own that the class has nothing under', () => {
    const { b, section, ada, calling } = setup()
    const speech = b.pullout(section, 'Speech')
    // Speech over the class's lunch, which is nothing the class is taught. The behavior
    // still cost the speech.
    b.block(
      section,
      everyDay,
      '12:00',
      '12:30',
      { pulloutId: speech.id },
      { students: [ada], place: 'away' },
    )
    b.behaviorRecord({
      student: ada,
      behavior: calling,
      date: '2026-09-14',
      time: '12:05',
      minutes: 9,
    })
    const missed = teachingMissedToBehaviors(b.build(), section.id, september, {})
    expect(lostOfOwn(missed.byStudent.get(ada.id), 'Speech')).toBe(9)
  })

  it('counts a minute once for a child on two blocks of their own at the same time', () => {
    const { b, section, math, bo, calling } = setup()
    b.block(
      section,
      everyDay,
      '09:00',
      '09:20',
      { label: 'Rug group' },
      { students: [bo], place: 'here' },
    )
    b.block(
      section,
      everyDay,
      '09:10',
      '09:30',
      { label: 'Check-in' },
      { students: [bo], place: 'away' },
    )
    // Thirty minutes from nine: twenty on the rug, the ten of the check-in the rug did not
    // already hold, and nothing left of Math for that half hour.
    b.behaviorRecord({
      student: bo,
      behavior: calling,
      date: '2026-09-14',
      time: '09:00',
      minutes: 30,
    })
    const rows = teachingMissedToBehaviors(b.build(), section.id, september, {}).byStudent.get(
      bo.id,
    )
    expect(lostOfOwn(rows, 'Rug group')).toBe(20)
    expect(lostOfOwn(rows, 'Check-in')).toBe(10)
    expect(lost(rows, math.id)).toBeUndefined()
  })
})
