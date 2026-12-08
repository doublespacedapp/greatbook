import { describe, expect, it } from 'vitest'

import {
  allInClassFor,
  cycleDayFor,
  forStudent,
  merge,
  minutesByTopic,
  minutesMissed,
  scheduleForDay,
  pulloutMinutes,
  requiredMinutes,
  serviceWeeks,
  subtract,
  rotationFor,
} from '@/domain/compute'
import { calendarDate, minutesBetween, timeOfDay, weekdaysBetween } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { rotationGroup } from '@/domain/copies'
import { dayPlanKey, newId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { CalendarDate } from '@/domain/dates'
import type { SectionId } from '@/domain/ids'
import type { Gradebook, Subject } from '@/domain/schema'

// The rules that turn a repeating week plus a pile of exceptions into one concrete day.
//
// Written against the elementary fixture rather than a hand-built document, because the
// fixture is what every screenshot and every other test reads: a case that is only true of
// a document invented here is a case the app never actually meets.

const gb = buildElementaryGradebook()
const room14 = Object.values(gb.sections)[0]
if (room14 === undefined) throw new Error('the elementary fixture has changed shape')
const section: SectionId = room14.id

const on = (date: string) => scheduleForDay(gb, section, calendarDate(date))
const subjectNamed = (name: string): Subject => {
  const found = Object.values(gb.subjects).find((s) => s.name === name)
  if (found === undefined) throw new Error(`the fixture has no ${name}`)
  return found
}

// The fixture's week runs Monday to Friday. September 2026: the 14th is a Monday.
const MONDAY = '2026-09-14'
const TUESDAY = '2026-09-15'
const SATURDAY = '2026-09-19'

describe('a day that is the usual week', () => {
  it('says what a block drawn on it would repeat on, and nothing about a cycle', () => {
    const day = on(MONDAY)
    expect(day.source.kind).toBe('usual')
    if (day.source.kind !== 'usual') return
    // Mondays, weekly: the answer a drag on this column needs, worked out here rather
    // than in the grid. A class on a rotation gets a cycle day instead.
    expect(day.drawsAs).toEqual({ kind: 'weekdays', days: [1], every: 1, unit: 'weeks' })
    expect(day.source.cycleName).toBe('')
  })

  it('puts the whole class, the students who are out, and a group in the room each in their own list', () => {
    const day = on(TUESDAY)
    expect(day.classBlocks.map((b) => b.title)).toEqual([
      'Homeroom',
      'Math',
      'Recess',
      'Reading',
      'Lunch',
      'Writing',
      'Art',
      'Science',
      'Pack up',
    ])
    // Two students in one speech block rather than two blocks of one, which is the whole
    // reason a block names a list.
    expect(day.outBlocks.map((b) => b.title)).toEqual(['Resource room', 'Speech', 'Counseling'])
    const speech = day.outBlocks.find((b) => b.title === 'Speech')
    expect(speech?.who.kind === 'theseStudents' && speech.who.students).toHaveLength(2)
    expect(day.groupBlocks).toEqual([])
  })

  it('resolves what a block is called and what it is drawn in, so no screen looks it up', () => {
    const math = on(MONDAY).classBlocks.find((b) => b.title === 'Math')
    expect(math?.color).toBe(subjectNamed('Math').color)
    expect(math?.minutes).toBe(65)
  })

  it('has nothing on a weekend, because no slot matches', () => {
    expect(on(SATURDAY).classBlocks).toEqual([])
  })
})

describe('a day that is not what the blocks usually say', () => {
  // The assembly Friday, which is how a teacher rearranges one date now that a day cannot
  // hold its own frozen copy of a week: a one-off block in the slot, and that date on the
  // except list of the block it replaced.
  it('draws the one-off block and skips the one whose date was taken off', () => {
    const day = on('2026-09-18')
    expect(day.source.kind).toBe('usual')
    expect(day.note).toBe('Assembly')
    const titles = day.classBlocks.map((b) => b.title)
    // The assembly is in the slot math had, and math is not on the day at all.
    const assembly = day.classBlocks.find((b) => b.title === 'Assembly')
    expect(assembly?.start).toBe('09:00')
    expect(assembly?.end).toBe('10:05')
    expect(titles).not.toContain('Math')
    // And nothing else about the day moved, which is the point: the blocks that were not
    // touched are still on it.
    expect(titles).toContain('Homeroom')
    expect(titles).toContain('Reading')
  })

  it('is empty and says the school was closed', () => {
    const day = on('2026-09-07')
    expect(day.source.kind).toBe('closed')
    expect(day.note).toBe('Labor Day')
    expect(day.classBlocks).toEqual([])
  })

  it('holds the field trip and none of the lessons it displaced', () => {
    // The day shape that used to say this is gone. A date the school ran on that this class
    // spent elsewhere is the lessons taken off it and the trip put on it -- which says more
    // than the shape did, because the day is not blank.
    const day = on('2026-10-09')
    expect(day.source.kind).toBe('usual')
    expect(day.note).toBe('Field trip to the aquarium')
    expect(day.classBlocks.map((b) => b.title)).toEqual(['Field trip'])
  })

  it('keeps the usual week when the day carries only a note', () => {
    const day = on('2026-09-23')
    expect(day.source.kind).toBe('usual')
    expect(day.note).toBe('Picture day')
    expect(day.classBlocks.length).toBeGreaterThan(0)
  })

  it('says nothing is set up for a class with no blocks at all', () => {
    const bare = buildElementaryGradebook()
    const stripped: Gradebook = { ...bare, timeBlocks: {} }
    expect(scheduleForDay(stripped, section, calendarDate(MONDAY)).source.kind).toBe('nothingSetUp')
  })

  it('still says where a block would go on a day with nothing on it', () => {
    // The day a teacher adds their first block on is the emptiest day there is, and this
    // answer is what the panel fills the days boxes from. Missing, the panel opened with
    // no day ticked and Add block grayed out: a new class's schedule could not be started
    // from the one button its empty state offers.
    const bare = buildElementaryGradebook()
    const stripped: Gradebook = { ...bare, timeBlocks: {} }
    const day = scheduleForDay(stripped, section, calendarDate(MONDAY))
    expect(day.drawsAs).toEqual({ kind: 'weekdays', days: [1], every: 1, unit: 'weeks' })
  })
})

// Each block carries its own window and its own rhythm, which is what replaced the list of
// dated schedules a class used to keep. There is no "which schedule is in force" question
// left to answer, and so no tie-break rule for two of them covering one date.
describe('the stretch of calendar a block runs over', () => {
  const mathOn = (doc: Gradebook, date: string) =>
    scheduleForDay(doc, section, calendarDate(date)).classBlocks.some((b) => b.title === 'Math')

  // The January change, which is the case date-ranged schedules existed for: the old block
  // stops and a new one starts. No second schedule, and nothing to resolve between them.
  const semester = (): Gradebook => {
    const math = Object.values(gb.timeBlocks).find(
      (b) => b.topic.subjectId !== undefined && b.start === '09:00',
    )
    if (math === undefined) throw new Error('no Math block')
    const later = newId.timeBlock('spring-math')
    return {
      ...gb,
      timeBlocks: {
        ...gb.timeBlocks,
        [math.id]: { ...math, when: { ...math.when, until: calendarDate('2027-01-22') } },
        [later]: {
          ...math,
          id: later,
          start: timeOfDay('13:00'),
          end: timeOfDay('14:00'),
          when: { ...math.when, from: calendarDate('2027-01-25'), until: undefined, except: [] },
        },
      },
    }
  }

  it('draws a block up to the day it stops', () => {
    expect(mathOn(semester(), '2027-01-22')).toBe(true)
  })

  it('stops drawing it the day after', () => {
    const doc = semester()
    const day = scheduleForDay(doc, section, calendarDate('2027-01-25'))
    expect(day.classBlocks.find((b) => b.title === 'Math')?.start).toBe('13:00')
  })

  it('draws nothing before the day a block starts', () => {
    const doc = semester()
    const day = scheduleForDay(doc, section, calendarDate('2026-09-14'))
    expect(day.classBlocks.find((b) => b.title === 'Math')?.start).toBe('09:00')
  })

  it('skips a single date on the except list and carries on either side', () => {
    // The fixture cancels speech on one Thursday, which is the cheap half of "this day is
    // different": one occurrence off rather than the whole day copied and frozen.
    const speechOn = (date: string) => on(date).outBlocks.some((b) => b.title === 'Speech')
    expect(speechOn('2026-10-08')).toBe(true)
    expect(speechOn('2026-10-15')).toBe(false)
    expect(speechOn('2026-10-22')).toBe(true)
  })
})

describe('a block that comes round every other week', () => {
  // Counted in whole weeks from the week the block starts in, so every day of an "on"
  // week agrees with the others. The fixture's band lesson starts on Wednesday the 9th.
  const bandOn = (date: string) => on(date).outBlocks.some((b) => b.title === 'Band')

  it('falls on the week it started in', () => {
    expect(bandOn('2026-09-09')).toBe(true)
  })

  it('skips the week after', () => {
    expect(bandOn('2026-09-16')).toBe(false)
  })

  it('comes back the week after that', () => {
    expect(bandOn('2026-09-23')).toBe(true)
  })

  it('does not fall on the other weekdays of an on week', () => {
    expect(bandOn('2026-09-24')).toBe(false)
  })

  // The pair that justifies walking the turns rather than dividing the calendar, and the
  // one a later refactor would quietly break. It is the cycle's rule over again: a
  // closure does not spend a turn and a day the class was out does.
  describe('when a day off lands on its turn', () => {
    const withDay = (date: string): Gradebook => {
      const key = dayPlanKey(section, date)
      return {
        ...gb,
        dayPlans: {
          ...gb.dayPlans,
          [key]: { key, sectionId: section, date: calendarDate(date), shape: { kind: 'closed' } },
        },
      }
    }
    // The other kind of missing day, said the way it is said now: the class was out and
    // every block came off the date. There is no shape for it any more, and there does not
    // need to be -- the rule below is the same rule it always had.
    const withNothingOn = (date: string): Gradebook => ({
      ...gb,
      timeBlocks: Object.fromEntries(
        Object.entries(gb.timeBlocks).map(([id, block]) => [
          id,
          block.sectionId === section
            ? {
                ...block,
                when: { ...block.when, except: [...block.when.except, calendarDate(date)] },
              }
            : block,
        ]),
      ),
    })
    const bandIn = (doc: Gradebook, date: string) =>
      scheduleForDay(doc, section, calendarDate(date)).outBlocks.some((b) => b.title === 'Band')

    it('passes the turn to the next week, and moves every one after it', () => {
      // Band falls on the 23rd. The school shuts that day, so the lesson is still owed:
      // it moves to the 30th, and the rhythm runs from there for the rest of the year.
      const doc = withDay('2026-09-23')
      expect(bandIn(doc, '2026-09-30')).toBe(true)
      expect(bandIn(doc, '2026-10-07')).toBe(false)
      expect(bandIn(doc, '2026-10-14')).toBe(true)
    })

    it('spends the turn when the school ran and the class did not', () => {
      // A field trip on the 23rd: the school was open, so the rhythm is unmoved and the
      // next lesson is the 7th of October as it always was.
      //
      // This is the case a day shape used to carry, and the point of keeping the test after
      // taking the shape away: emptying a date by the blocks has to reach the same answer,
      // or a six-day cycle would slip by one on every field trip for the rest of the year.
      const doc = withNothingOn('2026-09-23')
      expect(bandIn(doc, '2026-09-30')).toBe(false)
      expect(bandIn(doc, '2026-10-07')).toBe(true)
    })

    it('is unmoved by a closure on an off week, which is nothing to do with it', () => {
      const doc = withDay('2026-09-16')
      expect(bandIn(doc, '2026-09-23')).toBe(true)
      expect(bandIn(doc, '2026-09-30')).toBe(false)
    })

    it('spends the turn on a date the teacher canceled, because that is what skipping is', () => {
      // `except` is written by "skip it", which is the answer that means the lesson is
      // gone. Moving the rest on is the other answer dropOccurrence offers, and it works
      // by splitting the block rather than by leaving a date behind.
      const band = Object.values(gb.timeBlocks).find((b) => b.topic.label === 'Band')
      if (band === undefined) throw new Error('no Band block')
      const doc: Gradebook = {
        ...gb,
        timeBlocks: {
          ...gb.timeBlocks,
          [band.id]: {
            ...band,
            when: { ...band.when, except: [calendarDate('2026-09-23')] },
          },
        },
      }
      expect(bandIn(doc, '2026-09-30')).toBe(false)
      expect(bandIn(doc, '2026-10-07')).toBe(true)
    })
  })
})

// The week can be asked to draw the teacher's other classes behind this one, which is a
// preference rather than anything in the document.
//
// What earns it a test of its own is the invariant underneath: every figure this file
// produces reads classBlocks, outBlocks and allInClass, and none of them may see the
// borrowed list. A week showing five classes that reported five classes' minutes as one
// class's would be wrong in a way nobody would notice until a report was filed.
describe('another class drawn behind this one', () => {
  const sec = buildSecondaryGradebook()
  const both = Object.values(sec.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  const p3 = both[0]
  const p5 = both[1]
  if (p3 === undefined || p5 === undefined) throw new Error('the secondary fixture changed shape')
  // A date the classes both meet on: the two periods are different times of the same day.
  const rot = rotationFor(sec, p3.id)
  if (rot === undefined) throw new Error('no rotation')
  const aDay = weekdaysBetween(calendarDate('2026-10-01'), calendarDate('2026-10-31')).find(
    (d) =>
      scheduleForDay(sec, p3.id, d).classBlocks.length > 0 &&
      scheduleForDay(sec, p5.id, d).classBlocks.length > 0,
  )
  if (aDay === undefined) throw new Error('the two periods never meet on one day')

  it('says nothing about other classes unless it is asked', () => {
    expect(scheduleForDay(sec, p3.id, aDay).elsewhere).toEqual([])
  })

  it('brings the other class in, named, when it is', () => {
    const day = scheduleForDay(sec, p3.id, aDay, [p5.id])
    expect(day.elsewhere.length).toBeGreaterThan(0)
    expect(day.elsewhere.every((b) => b.className === p5.name)).toBe(true)
    expect(day.elsewhere.every((b) => b.sectionId === p5.id)).toBe(true)
  })

  it('keeps them out of the class own lists', () => {
    const alone = scheduleForDay(sec, p3.id, aDay)
    const withOther = scheduleForDay(sec, p3.id, aDay, [p5.id])
    expect(withOther.classBlocks).toEqual(alone.classBlocks)
    expect(withOther.outBlocks).toEqual(alone.outBlocks)
    expect(withOther.groupBlocks).toEqual(alone.groupBlocks)
    // The one a reader would most expect to leak: another class's blocks are time the
    // teacher is busy, but "all in class" is about this class's students.
    expect(withOther.allInClass).toEqual(alone.allInClass)
  })

  it('counts none of their minutes, whatever the week is showing', () => {
    // minutesByTopic takes no list of other classes at all, which is the point: the
    // borrowed blocks cannot reach it even by mistake.
    const week = weekdaysBetween(aDay, aDay)
    expect(minutesByTopic(sec, p3.id, week)).toEqual(minutesByTopic(sec, p3.id, week))
    const totals = minutesByTopic(sec, p3.id, week)
    const own = scheduleForDay(sec, p3.id, aDay).classBlocks.filter((b) => b.place === 'here')
    const ownMinutes = own.reduce((n, b) => n + b.minutes, 0)
    const counted =
      [...totals.bySubject.values()].reduce((n, m) => n + m, 0) +
      [...totals.byPullout.values()].reduce((n, m) => n + m, 0) +
      totals.other
    expect(counted).toBe(ownMinutes)
  })

  it('never draws the class in view as one of its own others', () => {
    // A stale preference, or one naming the class that is showing: the day must not hold
    // its own blocks twice.
    const day = scheduleForDay(sec, p3.id, aDay, [p3.id, newId.section('gone')])
    expect(day.elsewhere).toEqual([])
  })

  it('leaves another class pull-outs where they are', () => {
    // Only the whole-class blocks travel. A pull-out names children in that class, and a
    // teacher reading their own Tuesday has no business reading another class's rail off
    // this screen.
    const day = scheduleForDay(sec, p5.id, aDay, [p3.id])
    expect(day.elsewhere.every((b) => !('students' in b))).toBe(true)
  })
})

describe('a block that comes round every month', () => {
  // Keeps its place in the month rather than its date, because a schedule hangs off
  // weekdays and "the 14th" lands on a Saturday four times a year.
  const monthly = (from: string, every = 1): Gradebook => {
    const id = newId.timeBlock('monthly')
    return {
      ...gb,
      timeBlocks: {
        ...gb.timeBlocks,
        [id]: {
          id,
          sectionId: section,
          when: {
            repeats: { kind: 'weekdays', days: [1], every, unit: 'months' },
            from: calendarDate(from),
            except: [],
          },
          start: timeOfDay('15:00'),
          end: timeOfDay('15:45'),
          topic: { label: 'Staff meeting' },
          audience: { kind: 'wholeClass' },
          place: 'away',
          teacher: 'withThem',
          adultIds: [],
        },
      },
    }
  }
  const meetingOn = (doc: Gradebook, date: string) =>
    scheduleForDay(doc, section, calendarDate(date)).classBlocks.some(
      (b) => b.title === 'Staff meeting',
    )

  it('falls on the same numbered weekday of the next month', () => {
    // The 14th of September 2026 is the second Monday; the 12th of October is the second
    // Monday of October.
    const doc = monthly('2026-09-14')
    expect(meetingOn(doc, '2026-09-14')).toBe(true)
    expect(meetingOn(doc, '2026-10-12')).toBe(true)
  })

  it('does not fall on the other Mondays of a month', () => {
    const doc = monthly('2026-09-14')
    expect(meetingOn(doc, '2026-09-21')).toBe(false)
    expect(meetingOn(doc, '2026-10-05')).toBe(false)
  })

  it('skips a month when asked for every second one', () => {
    const doc = monthly('2026-09-14', 2)
    expect(meetingOn(doc, '2026-10-12')).toBe(false)
    expect(meetingOn(doc, '2026-11-09')).toBe(true)
  })
})

describe('a rotation', () => {
  // The rule a later refactor would quietly break: a closure does not advance the rotation
  // and everything else does, because the school ran either way.
  //
  // This pair used to be two day shapes. It is one shape and its absence now: a date the
  // school ran on advances the cycle whether the class met or not, which is what made the
  // second shape a shorthand rather than a fact of its own.
  const rotating = (days: { date: string; kind: 'closed' }[] = []): Gradebook => {
    const base = buildElementaryGradebook()
    const id = newId.rotation('cycle')
    return {
      ...base,
      rotations: {
        [id]: {
          id,
          sectionId: section,
          name: 'Six-day cycle',
          dayCount: 6,
          dayNames: ['1', '2', '3', '4', '5', '6'],
          anchorDate: calendarDate('2026-09-14'),
          anchorDay: 0,
        },
      },
      timeBlocks: {},
      dayPlans: Object.fromEntries(
        days.map((d) => [
          dayPlanKey(section, d.date),
          {
            key: dayPlanKey(section, d.date),
            sectionId: section,
            date: calendarDate(d.date),
            shape: { kind: d.kind },
          },
        ]),
      ),
    }
  }

  const dayOn = (doc: Gradebook, date: string): number | undefined => {
    const rotation = Object.values(doc.rotations)[0]
    if (rotation === undefined) throw new Error('no rotation')
    return cycleDayFor(doc, section, rotation, calendarDate(date))
  }

  it('counts school days from the anchor, skipping the weekend', () => {
    const doc = rotating()
    expect(dayOn(doc, '2026-09-14')).toBe(0)
    expect(dayOn(doc, '2026-09-18')).toBe(4)
    // Monday the 21st is the sixth school day, so the cycle has come round.
    expect(dayOn(doc, '2026-09-21')).toBe(5)
    expect(dayOn(doc, '2026-09-22')).toBe(0)
  })

  it('does not spend a cycle day on a day the school was closed', () => {
    const doc = rotating([{ date: '2026-09-16', kind: 'closed' }])
    // Without the closure the 17th would be day 3; the snow day is not counted, so it is
    // still day 2 and every day after it has moved back one.
    expect(dayOn(doc, '2026-09-17')).toBe(2)
  })

  it('does spend one on a day the class was not meeting, because the school was open', () => {
    // A date with no plan on it at all, which is what a field trip day is now: the lessons
    // come off the blocks and the date itself says nothing. The cycle must not notice the
    // difference between that and an ordinary day, or a six-day rotation would slip by one
    // on every trip for the rest of the year.
    //
    // Asserted against the same date the closure test uses, so the two read as the pair
    // they are: 3 here, 2 there.
    const doc = rotating()
    expect(dayOn(doc, '2026-09-17')).toBe(3)
  })

  it('takes a shifted day as a new anchor, so one edit corrects the rest of the year', () => {
    const doc = rotating()
    const key = dayPlanKey(section, '2026-09-17')
    const shifted: Gradebook = {
      ...doc,
      dayPlans: {
        [key]: {
          key,
          sectionId: section,
          date: calendarDate('2026-09-17'),
          shape: { kind: 'asUsual' },
          cycleDay: 0,
        },
      },
    }
    expect(dayOn(shifted, '2026-09-17')).toBe(0)
    expect(dayOn(shifted, '2026-09-18')).toBe(1)
    // And every day after it, rather than one relabeled square.
    expect(dayOn(shifted, '2026-09-21')).toBe(2)
  })

  it('says nothing for a date before the anchor', () => {
    expect(dayOn(rotating(), '2026-09-11')).toBeUndefined()
  })

  it('says nothing for a weekend, which the count already steps over', () => {
    const doc = rotating()
    // Saturday and Sunday between day 4 and day 5. Answering with a day here would have
    // contradicted the arithmetic in the same function.
    expect(dayOn(doc, '2026-09-19')).toBeUndefined()
    expect(dayOn(doc, '2026-09-20')).toBeUndefined()
    expect(dayOn(doc, '2026-09-21')).toBe(5)
  })

  it('draws no blocks on a weekend, and still calls it a weekend', () => {
    // Not only a label. The slot a weekend used to answer with was a real one, so the
    // blocks of whichever day the rotation had reached resolved onto a Saturday and a
    // teacher opening it was shown a full day of classes.
    const doc = rotating()
    const id = newId.timeBlock('sat')
    const rotation = Object.values(doc.rotations)[0]
    if (rotation === undefined) throw new Error('no rotation')
    const withBlocks: Gradebook = {
      ...doc,
      timeBlocks: {
        [id]: {
          id,
          sectionId: section,
          when: {
            repeats: { kind: 'cycleDay', slot: 4 },
            from: calendarDate('2026-09-01'),
            except: [],
          },
          start: timeOfDay('09:00'),
          end: timeOfDay('10:00'),
          topic: { label: 'Band' },
          audience: { kind: 'wholeClass' },
          place: 'here',
          teacher: 'withThem',
          adultIds: [],
        },
      },
    }
    // Friday the 18th is day 4 and has the block.
    expect(
      scheduleForDay(withBlocks, section, calendarDate('2026-09-18')).classBlocks,
    ).toHaveLength(1)
    const saturday = scheduleForDay(withBlocks, section, calendarDate('2026-09-19'))
    expect(saturday.classBlocks).toHaveLength(0)
    // The usual week with nothing in it, which is what a weekly schedule answers for a
    // Saturday too, so every view goes on saying it is not a school day.
    expect(saturday.source.kind).toBe('usual')
  })

  it('is not run at all by a class on an ordinary week', () => {
    // Having no rotation row is how an ordinary week is said, so there is no "weekly"
    // answer for cycleDayFor to give and nothing to ask it about.
    expect(rotationFor(gb, section)).toBeUndefined()
  })
})

describe('when everybody is in class', () => {
  const spans = (date: string) => on(date).allInClass.map((s) => [s.from, s.to])

  it('is the class time left over once everybody who is away is taken out', () => {
    // Monday: resource room takes 9:05 to 9:50 out of math, and recess and lunch are time
    // the class is away from itself.
    expect(spans(MONDAY)).toEqual([
      [520, 545], // 8:40 to 9:05
      [590, 605], // 9:50 to 10:05
      [620, 685], // 10:20 to 11:25, the reading group and all
      [725, 885], // 12:05 to 14:45
    ])
  })

  it('does not break for a group that is in the room', () => {
    // Monday has a reading group from 10:20 to 11:05 and the stretch runs straight through
    // it. This is the case a reading off the audience alone gets backwards.
    const monday = on(MONDAY)
    expect(monday.groupBlocks).toHaveLength(1)
    expect(spans(MONDAY)).toContainEqual([620, 685])
  })

  it('breaks for a second student out at a different time', () => {
    // Tuesday adds speech from 10:20 to 10:50, so the reading stretch starts later.
    expect(spans(TUESDAY)).toContainEqual([650, 685])
    expect(spans(TUESDAY)).not.toContainEqual([620, 685])
  })

  it('joins two blocks that touch rather than reporting two stretches', () => {
    expect(
      merge([
        { from: 0, to: 10 },
        { from: 10, to: 20 },
      ]),
    ).toEqual([{ from: 0, to: 20 }])
  })

  it('takes a hole out of the middle and leaves both ends', () => {
    expect(subtract([{ from: 0, to: 60 }], [{ from: 20, to: 30 }])).toEqual([
      { from: 0, to: 20 },
      { from: 30, to: 60 },
    ])
  })

  it('is the whole of class time when nobody is out', () => {
    const alone = allInClassFor(
      [
        {
          blockId: newId.timeBlock('x'),
          start: timeOfDay('09:00'),
          end: timeOfDay('10:00'),
          minutes: 60,
          title: 'Math',
          topic: { label: 'Math' },
          place: 'here',
          teacher: 'withThem',
          planner: 'include',
          adults: [],
          who: { kind: 'wholeClass' },
        },
      ],
      [],
    )
    expect(alone).toEqual([{ from: 540, to: 600 }])
  })

  it('ignores a block naming only students who have left the class', () => {
    // A block whose students are all gone is drawn nowhere and must not carve a permanent
    // hole in the rail for somebody who is not there.
    //
    // The child has to be one the block actually names, and the block has to be one they
    // are alone on. Taken off the first enrollment instead, this asserted nothing twice
    // over: that child is named on no block, and every block still standing has students by
    // construction -- the resolver drops the empty ones before they reach the day -- so the
    // assertion held whether the rule was there or not.
    const mine = Object.values(gb.timeBlocks).filter((b) => b.sectionId === section)
    const alone = mine.find(
      (b) => b.audience.kind === 'theseStudents' && b.audience.studentIds.length === 1,
    )
    if (alone?.audience.kind !== 'theseStudents') {
      throw new Error('the fixture has no block naming one student')
    }
    const onlyStudent = alone.audience.studentIds[0]
    const gone = Object.values(gb.enrollments).find(
      (e) => e.sectionId === section && e.studentId === onlyStudent,
    )
    if (gone === undefined) throw new Error('the block names somebody with no enrollment')

    // On a date it actually falls on, found rather than assumed: a block's own start date
    // is the day its recurrence is counted from and need not be a day it happens.
    const dates = weekdaysBetween(calendarDate(MONDAY), calendarDate('2026-09-18'))
    const on = dates.find((date) =>
      scheduleForDay(gb, section, date).outBlocks.some((b) => b.blockId === alone.id),
    )
    if (on === undefined) throw new Error('the block falls on no day of the fixture week')

    const without: Gradebook = {
      ...gb,
      enrollments: Object.fromEntries(
        Object.entries(gb.enrollments).filter(([id]) => id !== gone.id),
      ),
    }
    const day = scheduleForDay(without, section, on)
    // Gone from the day, and the row is untouched: a child leaving the class is not a
    // reason to take a block out of the document.
    expect(day.outBlocks.map((b) => b.blockId)).not.toContain(alone.id)
    expect(without.timeBlocks[alone.id]).not.toBeUndefined()
  })
})

// The tab narrows to one child, and the question the narrowing asks is when that child is
// here -- not when nobody in the class is out. Two lists filtered is the easy half; the
// all-in track has to be swept again from what is left, and a view cannot do that without
// writing allInClassFor a second time.
describe('a day narrowed to one student', () => {
  const monday = on(MONDAY)
  const pulled = monday.outBlocks.find((b) => b.who.kind === 'theseStudents')
  if (pulled?.who.kind !== 'theseStudents') {
    throw new Error('the fixture has nobody out of class on Monday')
  }
  const taken = pulled.who.students[0]
  if (taken === undefined) throw new Error('an out block naming nobody')
  const staysIn = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section)
    .map((e) => e.studentId)
    .find((id) =>
      monday.outBlocks.every((b) => b.who.kind !== 'theseStudents' || !b.who.students.includes(id)),
    )
  if (staysIn === undefined) throw new Error('every child in the fixture is pulled out')

  it('keeps the blocks that name them and drops the rest', () => {
    const mine = forStudent(monday, taken)
    expect(mine.outBlocks.length).toBeGreaterThan(0)
    expect(
      mine.outBlocks.every((b) => b.who.kind === 'theseStudents' && b.who.students.includes(taken)),
    ).toBe(true)
    // The class's own week is not narrowed: a pull-out with no Math behind it is a block
    // floating against nothing.
    expect(mine.classBlocks).toEqual(monday.classBlocks)
  })

  it('sweeps the all-in track again, so another child leaving is not a hole in theirs', () => {
    const mine = forStudent(monday, staysIn)
    // The class's track is cut into four by the appointments of children who are out.
    expect(monday.allInClass.length).toBeGreaterThan(mine.allInClass.length)
    // Theirs is cut only where the whole class is away -- recess and lunch -- so the
    // resource room stretch that broke 8:40 to 10:05 in two is gone.
    expect(mine.allInClass).toContainEqual({ from: 520, to: 605 })
    expect(monday.allInClass).not.toContainEqual({ from: 520, to: 605 })
  })

  it('leaves the day it was given alone', () => {
    const before = monday.outBlocks.length
    forStudent(monday, taken)
    expect(monday.outBlocks.length).toBe(before)
  })
})

describe('the totals', () => {
  // The week after the assembly, on purpose: the week before it holds a changed day, and a
  // total over that week is a smaller and equally correct number. The interaction is worth
  // testing, so it is tested below rather than being baked into every figure here.
  const week = weekdaysBetween(calendarDate('2026-09-21'), calendarDate('2026-09-25'))

  it('adds up what each subject gets, and says it is a week', () => {
    const totals = minutesByTopic(gb, section, week)
    expect(totals.span).toEqual({ kind: 'week' })
    expect(totals.days).toBe(5)
    // Math is 65 minutes every day.
    expect(totals.bySubject.get(subjectNamed('Math').id)).toBe(325)
    // Reading is 65 minutes every morning plus 50 more on the three days without a special.
    expect(totals.bySubject.get(subjectNamed('Reading').id)).toBe(65 * 5 + 50 * 3)
  })

  it('counts no minutes for time the class is away', () => {
    const totals = minutesByTopic(gb, section, week)
    // Art and Music are named blocks the class is away for, so they are not in `other`
    // alongside homeroom and pack-up.
    //
    // The fortnightly IEP meeting is, and that is the point of it being here: the class is
    // in the room for those twenty-five minutes and the teacher is not, and this figure
    // counts where the children are. A total that dropped it would be reporting the class
    // as out of the room on an afternoon they never left.
    expect(totals.other).toBe((20 + 25) * 5 + 25)
  })

  // A class whose Monday reading block is also a speech session, which is the combination
  // the pair exists for: the children are in the room, it is Reading, and Speech is
  // happening. The fixture's own week has no block naming both, so the case is made here.
  function readingDuringSpeech(): { doc: Gradebook; minutes: number } {
    const reading = Object.values(gb.timeBlocks).find(
      (b) => b.sectionId === section && b.topic.subjectId === subjectNamed('Reading').id,
    )
    const speech = Object.values(gb.pullouts).find(
      (p) => p.sectionId === section && p.name === 'Speech',
    )
    if (reading === undefined || speech === undefined) throw new Error('the fixture has changed')
    return {
      doc: {
        ...gb,
        timeBlocks: {
          ...gb.timeBlocks,
          [reading.id]: { ...reading, topic: { ...reading.topic, pulloutId: speech.id } },
        },
      },
      minutes: minutesBetween(reading.start, reading.end),
    }
  }

  it('cuts the same minutes by the pair, counting a block that names both only once', () => {
    const { doc, minutes } = readingDuringSpeech()
    const totals = minutesByTopic(doc, section, week)

    // The two maps deliberately count a block naming a subject and an activity under each,
    // so together they hold this block twice. The pairs are the week itself: every block
    // the class was in the room for, once. That is what the chart is drawn from, and it is
    // why a share read off it is a share of something real.
    const bySubject = [...totals.bySubject.values()].reduce((n, m) => n + m, 0)
    const byPullout = [...totals.byPullout.values()].reduce((n, m) => n + m, 0)
    const byPair = totals.byPair.reduce((n, p) => n + p.minutes, 0)

    // The pair is a row of its own rather than being split between the two halves, and the
    // minutes the two maps hold twice are exactly the minutes on that row.
    // Every such row: the one made above, and the sample's own Reading during Centers.
    const both = totals.byPair
      .filter((p) => p.subjectId !== undefined && p.pulloutId !== undefined)
      .reduce((n, p) => n + p.minutes, 0)
    expect(both).toBeGreaterThanOrEqual(minutes)
    expect(bySubject + byPullout + totals.other - byPair).toBe(both)

    // Nothing is lost: the blocks that named neither are the pair carrying neither id, and
    // a subject's own total is still the sum of every pair naming it.
    expect(
      totals.byPair.find((p) => p.subjectId === undefined && p.pulloutId === undefined)?.minutes,
    ).toBe(totals.other)
    const math = subjectNamed('Math').id
    expect(
      totals.byPair.filter((p) => p.subjectId === math).reduce((n, p) => n + p.minutes, 0),
    ).toBe(totals.bySubject.get(math))
  })

  it('says a rotating schedule is a cycle rather than a week, so no label lies by a fifth', () => {
    const id = newId.rotation('cycle')
    const doc: Gradebook = {
      ...gb,
      rotations: {
        [id]: {
          id,
          sectionId: section,
          name: 'Six-day cycle',
          dayCount: 6,
          dayNames: [],
          anchorDate: calendarDate(MONDAY),
          anchorDay: 0,
        },
      },
    }
    expect(minutesByTopic(doc, section, week).span).toEqual({ kind: 'cycle', dayCount: 6 })
  })

  it('reports the minutes of each subject a student misses', () => {
    const missed = minutesMissed(gb, section, week)
    const roster = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    // The student on the resource-room block misses 45 minutes of math, five days a week.
    const inResource = roster[3]?.studentId
    if (inResource === undefined) throw new Error('no roster')
    expect(missed.get(inResource)?.get(subjectNamed('Math').id)).toBe(225)
    // Both students in the speech block miss the same 30 minutes of reading, twice a week.
    for (const at of [2, 5]) {
      const studentId = roster[at]?.studentId
      if (studentId === undefined) throw new Error('no roster')
      expect(missed.get(studentId)?.get(subjectNamed('Reading').id)).toBe(60)
    }
  })

  it('counts a pull-out against the pullout that took them out', () => {
    const minutes = pulloutMinutes(gb, section, week)
    const speech = Object.values(gb.pullouts).find((s) => s.name === 'Speech')
    const roster = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const studentId = roster[2]?.studentId
    if (speech === undefined || studentId === undefined) throw new Error('the fixture changed')
    expect(minutes.get(studentId)?.get(speech.id)).toBe(60)
    // Which is what the pullout says it owes, so nothing is short.
    expect(speech.minutesPerWeek).toBe(60)
  })

  it('counts nothing on a day the school was closed', () => {
    const holiday = [calendarDate('2026-09-07')] as CalendarDate[]
    expect(minutesByTopic(gb, section, holiday).days).toBe(0)
  })

  // The week holding the assembly, where Friday was rearranged into a shorter day with no
  // pack-up and no resource-room block. Both figures come out smaller, and that is the
  // whole point of a day override: the total is what the dates actually hold rather than
  // five copies of the usual week.
  it('counts a rearranged day as what that day actually was', () => {
    const withAssembly = weekdaysBetween(calendarDate(MONDAY), calendarDate('2026-09-18'))
    const totals = minutesByTopic(gb, section, withAssembly)
    // Homeroom and pack-up on all five days, the assembly Friday included: the blocks that
    // were not touched on that date are still on it, which is the difference from a day
    // that held its own frozen copy of the week.
    expect(totals.other).toBe(45 * 5)

    const roster = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const inResource = roster[3]?.studentId
    if (inResource === undefined) throw new Error('no roster')
    // Four days of math missed rather than five: the resource-room pull-out is at five
    // past nine every day, and on the assembly Friday math is at ten, so the two do not
    // overlap. Worked out from the two blocks rather than declared by the day.
    expect(
      minutesMissed(gb, section, withAssembly).get(inResource)?.get(subjectNamed('Math').id),
    ).toBe(180)
  })
})

describe('the fixture itself', () => {
  it('is a gradebook the schema will open', () => {
    expect(parseGradebook(gb).isOk()).toBe(true)
  })

  it('has a block of every shape, so nothing here is proved against a document the app never meets', () => {
    const blocks = Object.values(gb.timeBlocks)
    expect(blocks.some((b) => b.audience.kind === 'wholeClass' && b.place === 'here')).toBe(true)
    expect(blocks.some((b) => b.audience.kind === 'wholeClass' && b.place === 'away')).toBe(true)
    expect(blocks.some((b) => b.audience.kind === 'theseStudents' && b.place === 'away')).toBe(true)
    expect(blocks.some((b) => b.audience.kind === 'theseStudents' && b.place === 'here')).toBe(true)
    // And one of every recurrence, so the biweekly, monthly-shaped and one-off cases
    // are not only in a test's own document.
    const reps = blocks.map((b) => b.when.repeats)
    expect(reps.some((r) => r.kind === 'weekdays' && r.every > 1)).toBe(true)
    expect(reps.some((r) => r.kind === 'once')).toBe(true)
    expect(blocks.some((b) => b.when.except.length > 0)).toBe(true)
    expect(
      blocks.some((b) => b.audience.kind === 'theseStudents' && b.audience.studentIds.length > 1),
    ).toBe(true)
  })

  it('measures a block from its own two times', () => {
    expect(minutesBetween(timeOfDay('09:05'), timeOfDay('09:50'))).toBe(45)
  })
})

describe('the secondary fixture', () => {
  const sec = buildSecondaryGradebook()
  const periods = Object.values(sec.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  const p3 = periods[0]
  const p5 = periods[1]
  if (p3 === undefined || p5 === undefined) throw new Error('the secondary fixture changed shape')

  it('runs a rotation rather than a week', () => {
    expect(rotationFor(sec, p3.id)?.dayCount).toBe(6)
  })

  it('meets on three of the six days and has prep on the other three', () => {
    const cycleBlocks = Object.values(sec.timeBlocks).filter(
      (b) =>
        b.sectionId === p3.id && b.when.repeats.kind === 'cycleDay' && b.when.until === undefined,
    )
    const taught = cycleBlocks.filter((b) => b.topic.subjectId !== undefined)
    expect(taught).toHaveLength(3)
    // There is no weekday that means "the day Period 3 has math", which is the whole
    // reason a block may repeat on a place in the cycle rather than on a weekday.
    const slotsOf = (bs: typeof taught) =>
      new Set(bs.map((b) => (b.when.repeats.kind === 'cycleDay' ? b.when.repeats.slot : -1)))
    expect(slotsOf(taught)).toEqual(new Set([0, 2, 4]))
    expect(slotsOf(cycleBlocks.filter((b) => b.place === 'away'))).toEqual(new Set([1, 3, 5]))
  })

  it('changes one period at the semester without a second schedule', () => {
    // The block stops on the last day of the second quarter and another starts on the
    // first day of the third, which is the whole of what date-ranged schedules did.
    //
    // The two dates are found rather than written down, because which weekday is day 1 of
    // the cycle depends on the anchor and on every closure since it -- exactly the sum
    // this file exists to check, so a hand-picked date here would be asserting the answer
    // in the question.
    const rot = rotationFor(sec, p3.id)
    if (rot === undefined) throw new Error('no rotation')
    const firstDayOne = (after: string): string => {
      const cursor = new Date(`${after}T00:00:00Z`)
      for (let i = 0; i < 30; i += 1) {
        const date = calendarDate(cursor.toISOString().slice(0, 10))
        if (cycleDayFor(sec, p3.id, rot, date) === 1) return date
        cursor.setUTCDate(cursor.getUTCDate() + 1)
      }
      throw new Error('no day 1 in a month')
    }
    const titlesOn = (date: string) =>
      scheduleForDay(sec, p3.id, calendarDate(date)).classBlocks.map((b) => b.title)

    expect(titlesOn(firstDayOne('2026-10-01'))).toContain('Study hall')
    const afterTheChange = titlesOn(firstDayOne('2027-02-01'))
    expect(afterTheChange).toContain('Lab')
    expect(afterTheChange).not.toContain('Study hall')
  })

  it('keeps one rotation in both classes through a copy group', () => {
    const both = Object.values(sec.rotations)
    expect(both).toHaveLength(2)
    const groups = new Set(both.map((t) => t.copyGroupId))
    expect(groups.size).toBe(1)
    expect([...groups][0]).not.toBeUndefined()
    // Which is what rotationGroup reads back, so an edit can reach both.
    const first = both[0]
    if (first === undefined) throw new Error('no rotation')
    expect(rotationGroup(sec, first)).toHaveLength(2)
  })

  it('reads the rotation from the day the teacher moved it, for the rest of the year', () => {
    const rot = rotationFor(sec, p3.id)
    if (rot === undefined) throw new Error('no rotation')
    const dayOn = (date: string) => cycleDayFor(sec, p3.id, rot, calendarDate(date))
    // The shift says the 15th of October is day 3, and the days after it follow from there
    // rather than from the September anchor.
    expect(dayOn('2026-10-15')).toBe(3)
    expect(dayOn('2026-10-16')).toBe(4)
    expect(dayOn('2026-10-19')).toBe(5)
  })

  it('is a gradebook the schema will open', () => {
    expect(parseGradebook(sec).isOk()).toBe(true)
  })
})

// A block naming a subject and an activity at once, which is the pair the topic was
// reshaped to allow: Maya leaving Math for Speech, the assembly that ate Reading, Reading
// taken in the library. Each of those is both, and a union made them a choice between.
describe('a block that names a subject and an activity', () => {
  const gb0 = buildElementaryGradebook()
  const [room] = Object.values(gb0.sections)
  if (room === undefined) throw new Error('the elementary fixture has changed shape')
  const reading = Object.values(gb0.subjects).find(
    (s) => s.sectionId === room.id && s.name === 'Reading',
  )
  const speech = Object.values(gb0.pullouts).find((s) => s.sectionId === room.id)
  if (reading === undefined || speech === undefined) throw new Error('the fixture changed')

  const monday = calendarDate('2026-09-14')
  const both = (place: 'here' | 'away' = 'here'): Gradebook => ({
    ...gb0,
    timeBlocks: {
      ...gb0.timeBlocks,
      [newId.timeBlock('pair')]: {
        id: newId.timeBlock('pair'),
        sectionId: room.id,
        when: { repeats: { kind: 'once' }, from: monday, except: [] },
        start: timeOfDay('13:00'),
        end: timeOfDay('13:30'),
        topic: { subjectId: reading.id, pulloutId: speech.id },
        audience: { kind: 'wholeClass' },
        place,
        teacher: 'withThem',
        adultIds: [],
      },
    },
  })

  it('is a document the app accepts', () => {
    expect(parseGradebook(both()).isOk()).toBe(true)
  })

  it('is named after both, joined', () => {
    const day = scheduleForDay(both(), room.id, monday)
    const drawn = day.classBlocks.find((b) => b.start === '13:00')
    expect(drawn?.title).toBe(`${reading.name} · ${speech.name}`)
  })

  it('counts its minutes under the subject and under the activity', () => {
    // Both, rather than split between them. Half an hour of Reading in the library is half
    // an hour of Reading and half an hour of library time, and dividing it would invent a
    // division the teacher never made. The two totals answer different questions.
    const totals = minutesByTopic(both(), room.id, [monday])
    const wasReading = totals.bySubject.get(reading.id) ?? 0
    const plain = minutesByTopic(gb0, room.id, [monday]).bySubject.get(reading.id) ?? 0
    expect(wasReading - plain).toBe(30)
    expect(totals.byPullout.get(speech.id)).toBe(30)
  })

  it('counts a whole-class activity for every child in the room', () => {
    // It used to count for nobody: the figure only looked at blocks naming particular
    // children, so everything the class did together was a hole in the one number that
    // answers "where does this child's time actually go".
    const minutes = pulloutMinutes(both(), room.id, [monday])
    const roster = Object.values(gb0.enrollments).filter((e) => e.sectionId === room.id)
    expect(roster.length).toBeGreaterThan(1)
    for (const enrolled of roster) {
      expect(minutes.get(enrolled.studentId)?.get(speech.id)).toBe(30)
    }
  })

  it('refuses a block that names nothing at all', () => {
    const nameless = {
      ...gb0,
      timeBlocks: {
        ...gb0.timeBlocks,
        [newId.timeBlock('empty')]: {
          id: newId.timeBlock('empty'),
          sectionId: room.id,
          when: { repeats: { kind: 'once' }, from: monday, except: [] },
          start: timeOfDay('13:00'),
          end: timeOfDay('13:30'),
          topic: {},
          audience: { kind: 'wholeClass' },
          place: 'here',
          teacher: 'withThem',
          adultIds: [],
        },
      },
    }
    expect(parseGradebook(nameless).isOk()).toBe(false)
  })
})

// The name a teacher types, which is available whatever else the block names.
describe('a block given a name of its own', () => {
  const gb0 = buildElementaryGradebook()
  const [room] = Object.values(gb0.sections)
  if (room === undefined) throw new Error('the elementary fixture has changed shape')
  const reading = Object.values(gb0.subjects).find(
    (s) => s.sectionId === room.id && s.name === 'Reading',
  )
  const activity = Object.values(gb0.pullouts).find((s) => s.sectionId === room.id)
  if (reading === undefined || activity === undefined) throw new Error('the fixture changed')
  const monday = calendarDate('2026-09-14')

  const called = (label: string): Gradebook => ({
    ...gb0,
    timeBlocks: {
      ...gb0.timeBlocks,
      [newId.timeBlock('named-pair')]: {
        id: newId.timeBlock('named-pair'),
        sectionId: room.id,
        when: { repeats: { kind: 'once' }, from: monday, except: [] },
        start: timeOfDay('13:00'),
        end: timeOfDay('13:30'),
        topic: { subjectId: reading.id, pulloutId: activity.id, label },
        audience: { kind: 'wholeClass' },
        place: 'here',
        teacher: 'withThem',
        adultIds: [],
      },
    },
  })

  it('is called by that name rather than by what it names', () => {
    // The name exists precisely so the block does not read "Reading · Speech", so it wins
    // outright. A name sharing the box with the two words it was typed to improve on would be
    // the app arguing with the teacher.
    const doc = called('Fall assembly')
    const drawn = scheduleForDay(doc, room.id, monday).classBlocks.find((b) => b.start === '13:00')
    expect(drawn?.title).toBe('Fall assembly')
  })

  it('still counts under the subject and the activity underneath it', () => {
    // Which is the whole reason the name is an override of the title and nothing more: a
    // block called something of its own is still half an hour of Reading and half an hour of
    // that activity, and the totals must not care what it is called.
    const doc = called('Fall assembly')
    const totals = minutesByTopic(doc, room.id, [monday])
    const plain = minutesByTopic(gb0, room.id, [monday]).bySubject.get(reading.id) ?? 0
    expect((totals.bySubject.get(reading.id) ?? 0) - plain).toBe(30)
    expect(totals.byPullout.get(activity.id)).toBe(30)
  })
})

// A weekly requirement read week by week, which is the arithmetic this replaced.
//
// The screen used to divide a term's minutes by its school days and multiply back up to
// five. Over the fixture's first term that reports 57.7 minutes of speech a week against a
// requirement of sixty -- a shortfall invented out of one public holiday and one canceled
// session, on a screen whose whole purpose is to be trusted in a meeting.
describe('a service read against its weekly requirement', () => {
  const speech = Object.values(gb.pullouts).find(
    (s) => s.sectionId === section && s.name === 'Speech',
  )
  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const inSpeech = roster[2]?.studentId
  if (speech === undefined || inSpeech === undefined) throw new Error('the fixture changed')

  const weeksOver = (from: string, to: string) =>
    serviceWeeks(gb, section, weekdaysBetween(calendarDate(from), calendarDate(to)))
      .get(inSpeech)
      ?.get(speech.id) ?? []

  it('judges a whole week of school against the whole week of minutes', () => {
    const [week, ...rest] = weeksOver('2026-09-21', '2026-09-25')
    expect(rest).toEqual([])
    expect(week?.monday).toBe('2026-09-21')
    expect(week?.minutes).toBe(60)
    expect(week?.judged).toBe(true)
    expect(speech.minutesPerWeek).toBe(60)
  })

  it('sets a week aside when the school was shut, rather than calling it short', () => {
    // The Monday is the fixture's closed day. The two speech sessions are on the Tuesday and
    // the Thursday and both happened, so this particular week is not even short -- what is
    // being held is that the week is not offered up for judgement at all, because a week
    // missing a day of school cannot be held to a week's requirement either way.
    const [week] = weeksOver('2026-09-07', '2026-09-11')
    expect(week?.judged).toBe(false)
    expect(week?.why).toBe('closed')
    // And it keeps its minutes: they were delivered, and they still count toward a total.
    expect(week?.minutes).toBe(60)
  })

  it('sets aside a week the range only part covers', () => {
    const [week] = weeksOver('2026-09-22', '2026-09-25')
    expect(week?.judged).toBe(false)
    expect(week?.why).toBe('partWeek')
  })

  it('reports no shortfall over a term the old averaging called short', () => {
    const term = Object.values(gb.terms)
      .filter((t) => t.sectionId === section)
      .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0]
    if (term === undefined) throw new Error('the fixture has no terms')
    const weeks = weeksOver(term.startDate, term.endDate)
    const judged = weeks.filter((w) => w.judged)

    // Six whole weeks of school in the term, every one of them met.
    expect(judged).toHaveLength(6)
    expect(judged.filter((w) => w.minutes >= 60)).toHaveLength(6)

    // Two weeks set aside and each said to be: the term opens on a Tuesday, and one week
    // holds the closed day.
    expect(weeks.filter((w) => !w.judged).map((w) => w.why)).toEqual(['partWeek', 'closed'])

    // What the averaging would have said, which is the number this exists to stop showing.
    const days = weekdaysBetween(term.startDate, term.endDate).length
    const minutes = weeks.reduce((sum, w) => sum + w.minutes, 0)
    expect((minutes / days) * 5).toBeLessThan(60)
  })
})

// Children on the same service owed different amounts, which is the ordinary shape of a
// caseload -- and the entitlement the timetable cannot express.
describe('what one child is owed of a service', () => {
  const speech = Object.values(gb.pullouts).find(
    (s) => s.sectionId === section && s.name === 'Speech',
  )
  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (speech === undefined) throw new Error('the fixture changed')

  const who = (at: number) => {
    const id = roster[at]?.studentId
    if (id === undefined) throw new Error('no roster')
    return id
  }

  it('reads the child their own figure rather than the activity’s', () => {
    // The activity says sixty, and the fixture owes the second child thirty.
    expect(speech.minutesPerWeek).toBe(60)
    expect(requiredMinutes(gb, speech.id, who(2))).toBe(60)
    expect(requiredMinutes(gb, speech.id, who(5))).toBe(30)
  })

  it('falls back to the activity for a child with no figure of their own', () => {
    // A child on no speech block and with no row of their own: what they would be owed is
    // the class-wide figure, which is what the fallback is for.
    expect(requiredMinutes(gb, speech.id, who(1))).toBe(60)
  })

  it('says nothing where neither the child nor the activity carries a number', () => {
    const bare = Object.values(gb.pullouts).find((s) => s.minutesPerWeek === undefined)
    if (bare === undefined) return
    expect(requiredMinutes(gb, bare.id, who(0))).toBeUndefined()
  })

  it('gives a child owed the service weeks of their own, with nothing scheduled', () => {
    // The case a figure on the activity could not express. This child is owed ninety minutes
    // a week and is on no block, so every week is a week of nothing -- which is the only way
    // a shortfall of a service nobody has timetabled can reach a screen at all.
    const weeks = serviceWeeks(
      gb,
      section,
      weekdaysBetween(calendarDate('2026-09-21'), calendarDate('2026-09-25')),
    )
      .get(who(8))
      ?.get(speech.id)

    expect(weeks).toHaveLength(1)
    expect(weeks?.[0]?.minutes).toBe(0)
    expect(weeks?.[0]?.judged).toBe(true)
    expect(requiredMinutes(gb, speech.id, who(8))).toBe(90)
  })
})

// Where the teacher is, and the figures that deliberately do not read it.
//
// The pair of fields is easy to undo by accident: each of these totals looks as though it
// ought to care whether the teacher was there, and each would be wrong if it did. These
// cases are the decision written down, so that adding the clause breaks a test rather than
// quietly rewriting a number a teacher takes into a meeting.
describe('who is with the class', () => {
  const someWeek = weekdaysBetween(calendarDate('2026-09-21'), calendarDate('2026-09-25'))
  const titled = (day: ReturnType<typeof on>, name: string) =>
    day.classBlocks.find((b) => b.title === name)

  it('tells recess apart from a specialist period, which are the same place', () => {
    const tuesday = on('2026-09-22')
    const recess = titled(tuesday, 'Recess')
    const art = titled(tuesday, 'Art')
    if (recess === undefined || art === undefined) throw new Error('the fixture has both')

    // Identical on the first question and opposite on the second, which is the whole reason
    // the second exists: one is a duty and the other is forty minutes of prep.
    expect(recess.place).toBe('away')
    expect(art.place).toBe('away')
    expect(recess.teacher).toBe('withThem')
    expect(art.teacher).toBe('notWithThem')
  })

  it('counts an aide-covered lesson as the class being in the room', () => {
    // The case that could not be written down at all before: the children are here and the
    // teacher is not. It must not read as the class having left.
    const wednesday = on('2026-09-23')
    const covered = titled(wednesday, 'Covered')
    if (covered === undefined) throw new Error('the fixture covers one afternoon')

    expect(covered.place).toBe('here')
    expect(covered.teacher).toBe('notWithThem')
    // And no hole in the all-in track for it: every child is present.
    const [hour, minute] = covered.start.split(':')
    const during = Number(hour) * 60 + Number(minute)
    const whole = allInClassFor(wednesday.classBlocks, wednesday.outBlocks)
    expect(whole.some((span) => span.from <= during && during < span.to)).toBe(true)
  })

  it('does not change what a child misses by changing who taught it', () => {
    const before = minutesMissed(gb, section, someWeek)
    const moved: Gradebook = {
      ...gb,
      timeBlocks: Object.fromEntries(
        Object.entries(gb.timeBlocks).map(([id, block]) => [
          id,
          { ...block, teacher: 'withThem' as const },
        ]),
      ),
    }

    // Every block taught by the class's own teacher, and not a minute of anybody's missed
    // Math moves: what a child missed is about the child, not about who was at the front.
    expect(minutesMissed(moved, section, someWeek)).toEqual(before)
  })

  it('counts the same minutes per subject however the teacher is answered', () => {
    const before = minutesByTopic(gb, section, someWeek)
    const moved: Gradebook = {
      ...gb,
      timeBlocks: Object.fromEntries(
        Object.entries(gb.timeBlocks).map(([id, block]) => [
          id,
          { ...block, teacher: 'notWithThem' as const },
        ]),
      ),
    }
    const after = minutesByTopic(moved, section, someWeek)

    // Every lesson covered by somebody else, and the subject totals are untouched: an hour
    // of Math taught by an aide is still an hour of Math for these children.
    expect(after.bySubject).toEqual(before.bySubject)
    expect(after.other).toBe(before.other)
  })

  it(`keeps a block with no children out of the class own lists`, () => {
    const wednesday = on('2026-09-23')
    const meeting = wednesday.ownBlocks.find((b) => b.title === 'IEP meeting')
    if (meeting === undefined) throw new Error('the fixture has a meeting with no children')

    expect(meeting.who.kind).toBe('nobody')
    // And nowhere near the lists everything downstream counts. A prep period in classBlocks
    // would be time this class got, which is the whole reason the third audience exists.
    const named = [...wednesday.classBlocks, ...wednesday.outBlocks, ...wednesday.groupBlocks]
    expect(named.map((b) => b.title)).not.toContain('IEP meeting')
    expect(named.map((b) => b.title)).not.toContain('Prep')
  })

  it(`counts no minutes and carves no hole for the teacher own time`, () => {
    const someDay = weekdaysBetween(calendarDate('2026-09-21'), calendarDate('2026-09-25'))
    const totals = minutesByTopic(gb, section, someDay)
    const without: Gradebook = {
      ...gb,
      timeBlocks: Object.fromEntries(
        Object.entries(gb.timeBlocks).filter(([, b]) => b.audience.kind !== 'nobody'),
      ),
    }

    // Taking every no-children block out of the document changes none of the figures, which
    // is the claim: a prep period is not time this class got, and a staff meeting does not
    // put the class out of the room.
    expect(minutesByTopic(without, section, someDay).bySubject).toEqual(totals.bySubject)
    expect(minutesByTopic(without, section, someDay).other).toBe(totals.other)
    const tuesday = on('2026-09-22')
    const tuesdayWithout = scheduleForDay(without, section, calendarDate('2026-09-22'))
    expect(tuesdayWithout.allInClass).toEqual(tuesday.allInClass)
  })

  it(`leaves the teacher own time out of one child week`, () => {
    // Narrowing asks what this child's day looked like, and a prep period says nothing
    // about it.
    const wednesday = on('2026-09-23')
    const [child] = Object.values(gb.students)
    if (child === undefined) throw new Error('the fixture has children')

    expect(wednesday.ownBlocks.length).toBeGreaterThan(0)
    expect(forStudent(wednesday, child.id).ownBlocks).toEqual([])
  })

  it('drops an adult the class no longer keeps, and keeps the block', () => {
    const [anAdult] = Object.values(gb.adults).filter((a) => a.sectionId === section)
    if (anAdult === undefined) throw new Error('the fixture has adults')
    const without: Gradebook = {
      ...gb,
      adults: Object.fromEntries(Object.entries(gb.adults).filter(([id]) => id !== anAdult.id)),
    }

    const held = on('2026-09-23').classBlocks.length
    const after = scheduleForDay(without, section, calendarDate('2026-09-23')).classBlocks

    // The block survives its aide leaving -- it is the same lesson with one fewer name on
    // it -- and no renderer is handed a gap where a name should be.
    expect(after).toHaveLength(held)
    for (const block of after) {
      for (const adult of block.adults) expect(adult.id).not.toBe(anAdult.id)
    }
  })
})
