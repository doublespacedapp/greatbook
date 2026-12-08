import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { meetingsFrom } from '@/domain/compute'
import { calendarDate, instant, shiftDays, timeOfDay } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { type StudentId, newId } from '@/domain/ids'
import type { Gradebook, TimeBlock } from '@/domain/schema'
import { rotationLike, unavailableSaid } from '@/domain/copies'
import { actions } from '@/store'
import {
  selectMinutesMissed,
  selectPlanForDay,
  selectScheduleForDay,
  selectScheduleForWeek,
  selectPullouts,
  selectRotation,
} from '@/store/selectors'

// The store's side of the schedule: the cache, and the removals the rest of the app needs.
//
// The rules themselves are held in tests/domain/schedule.test.ts. What is worth proving
// here is that the memo actually memoizes -- a week view asks for five days and each day
// walks every block in the class, so a selector that recomputed on every render would be a
// silent performance bug rather than a wrong answer.
const at = instant('2026-10-01T00:00:00.000Z')
const MONDAY = calendarDate('2026-09-14')

const gb = buildElementaryGradebook()
const section = Object.values(gb.sections)[0]
if (section === undefined) throw new Error('the elementary fixture has changed shape')

describe('reading a schedule through the store', () => {
  it('hands back the same answer for the same gradebook', () => {
    const first = selectScheduleForDay(gb, section.id, MONDAY, '')
    expect(selectScheduleForDay(gb, section.id, MONDAY, '')).toBe(first)
  })

  it('works it out again once the gradebook has changed', () => {
    const first = selectScheduleForDay(gb, section.id, MONDAY, '')
    const later = produce(gb, (d) => {
      actions.updateSection(d, section.id, { name: 'Room 15' }, at)
    })
    expect(selectScheduleForDay(later, section.id, MONDAY, '')).not.toBe(first)
  })

  it('gives a week as five school days', () => {
    const week = selectScheduleForWeek(gb, section.id, MONDAY, '')
    expect(week).toHaveLength(5)
    expect(week.map((d) => d.date)).toEqual([
      '2026-09-14',
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
      '2026-09-18',
    ])
    // The last of them is the assembly Friday, which the week reads through the same
    // resolver the day view does rather than working its own blocks out.
    expect(week[4]?.classBlocks.map((b) => b.title)).toContain('Assembly')
  })

  it('lists the pullouts in the order the teacher arranged', () => {
    expect(selectPullouts(gb, section.id).map((s) => s.name)).toEqual([
      'Speech',
      'Resource room',
      'Centers',
    ])
  })

  it('says a class on an ordinary week runs no rotation', () => {
    expect(selectRotation(gb, section.id)).toBeUndefined()
  })
})

describe('taking a student off the roster', () => {
  const withoutOne = (): { after: Gradebook; goneId: StudentId } => {
    const roster = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    // The student the resource-room block names, on their own.
    const gone = roster[3]
    if (gone === undefined) throw new Error('no roster')
    return {
      after: produce(gb, (d) => {
        actions.removeStudentFromSection(d, section.id, gone.studentId, at)
      }),
      goneId: gone.studentId,
    }
  }

  it('takes away a block that named nobody else', () => {
    const { after } = withoutOne()
    const left = Object.values(after.timeBlocks).filter(
      (b) =>
        b.topic.pulloutId !== undefined &&
        after.pullouts[b.topic.pulloutId]?.name === 'Resource room',
    )
    expect(left).toEqual([])
  })

  it('leaves a block that named others, one name shorter', () => {
    const roster = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const gone = roster[2]
    if (gone === undefined) throw new Error('no roster')
    const after = produce(gb, (d) => {
      actions.removeStudentFromSection(d, section.id, gone.studentId, at)
    })
    // This class's speech blocks. The other class keeps its own, joined to this one's by a
    // copy group, and a sweep over the whole document would count both.
    const speech = Object.values(after.timeBlocks).filter(
      (b) =>
        b.sectionId === section.id &&
        b.topic.pulloutId !== undefined &&
        after.pullouts[b.topic.pulloutId]?.name === 'Speech',
    )
    // One row, not two: speech repeats on Tuesdays and Thursdays and says so, so a
    // student leaving is one name struck off one block.
    expect(speech).toHaveLength(1)
    for (const block of speech) {
      if (block.audience.kind !== 'theseStudents') throw new Error('lost its students')
      expect(block.audience.studentIds).toHaveLength(1)
      expect(block.audience.studentIds).not.toContain(gone.studentId)
    }
  })

  it('stops counting minutes they are no longer here to miss', () => {
    const { after, goneId } = withoutOne()
    expect(selectMinutesMissed(gb, section.id, MONDAY).get(goneId)).not.toBeUndefined()
    expect(selectMinutesMissed(after, section.id, MONDAY).get(goneId)).toBeUndefined()
  })
})

describe('a day that differs', () => {
  const key = `${section.id}:2026-09-15`
  const on = (gb0: Gradebook) => gb0.dayPlans[key]

  it('marks the school closed, and takes the row away again when it says nothing', () => {
    const closed = produce(gb, (d) => {
      actions.setDayShape(d, [section.id], calendarDate('2026-09-15'), 'closed', at)
    })
    expect(on(closed)?.shape.kind).toBe('closed')

    // Back to the usual week with no note and no shift is a row that says nothing, and the
    // resolver would reach the same answer without it. Turning a switch on and off leaves
    // the document as it was rather than a row per date a teacher looked at.
    const back = produce(closed, (d) => {
      actions.setDayShape(d, [section.id], calendarDate('2026-09-15'), 'asUsual', at)
    })
    expect(on(back)).toBeUndefined()
  })

  it('keeps the row where a note is on it', () => {
    const noted = produce(gb, (d) => {
      actions.setDayNote(d, [section.id], calendarDate('2026-09-15'), 'Picture day', at)
    })
    expect(on(noted)?.note).toBe('Picture day')
    expect(on(noted)?.shape.kind).toBe('asUsual')
    // And the day still follows the blocks that repeat, which is the point of the shape.
    expect(
      selectScheduleForDay(noted, section.id, calendarDate('2026-09-15'), '').source.kind,
    ).toBe('usual')
  })

  it('empties a day the school turns out to have been closed on', () => {
    const date = calendarDate('2026-09-18')
    const closed = produce(gb, (d) => {
      actions.setDayShape(d, [section.id], date, 'closed', at)
    })
    expect(selectScheduleForDay(closed, section.id, date, '').classBlocks).toEqual([])
    // The blocks themselves are untouched, which is the difference from what this used to
    // do: a closure is a fact about the date, so nothing of the week is taken apart by it
    // and nothing has to be rebuilt when the date is cleared again.
    expect(Object.keys(closed.timeBlocks)).toEqual(Object.keys(gb.timeBlocks))
  })
})

// A day off is a fact about a school, so one edit reaches every class the teacher keeps it
// in. The mechanism is the one assignments and tests already use: real rows per class,
// joined by a copy group. See src/domain/copies.ts.
describe('a day off in several classes', () => {
  const two = buildSecondaryGradebook()
  const [first, second] = Object.values(two.sections)
  if (first === undefined || second === undefined) {
    throw new Error('the secondary fixture is meant to have two classes')
  }
  const date = calendarDate('2026-11-26')
  const planIn = (gb0: Gradebook, sectionId: typeof first.id) =>
    gb0.dayPlans[`${sectionId}:${date}`]

  const closedInBoth = produce(two, (d) => {
    actions.setDayShape(d, [first.id, second.id], date, 'closed', at)
  })

  it('writes a row in each class, joined by one group', () => {
    expect(planIn(closedInBoth, first.id)?.shape.kind).toBe('closed')
    expect(planIn(closedInBoth, second.id)?.shape.kind).toBe('closed')
    const group = planIn(closedInBoth, first.id)?.copyGroupId
    expect(group).not.toBeUndefined()
    expect(planIn(closedInBoth, second.id)?.copyGroupId).toBe(group)
  })

  it('carries a note to every class in the group', () => {
    const noted = produce(closedInBoth, (d) => {
      actions.setDayNote(d, [first.id, second.id], date, 'Thanksgiving', at)
    })
    expect(planIn(noted, second.id)?.note).toBe('Thanksgiving')
  })

  it('keeps no group for one class on its own', () => {
    const alone = produce(two, (d) => {
      actions.setDayShape(d, [first.id], date, 'closed', at)
    })
    expect(planIn(alone, first.id)?.copyGroupId).toBeUndefined()
  })

  it('takes the mark out of a class the teacher unticks', () => {
    // Which is what the picker does: it re-marks the day in the classes that are left, and
    // the one that is gone goes back to the usual week rather than keeping a holiday
    // nobody can see the source of.
    const onlyFirst = produce(closedInBoth, (d) => {
      actions.setDayShape(d, [first.id], date, 'closed', at)
    })
    expect(planIn(onlyFirst, first.id)?.shape.kind).toBe('closed')
    expect(planIn(onlyFirst, second.id)).toBeUndefined()
    // And the group goes with it: a group of one is not a group.
    expect(planIn(onlyFirst, first.id)?.copyGroupId).toBeUndefined()
  })

  it('lets a third class join the group the others are already in', () => {
    const third = Object.values(two.sections)[2]
    if (third === undefined) return
    const joined = produce(closedInBoth, (d) => {
      actions.setDayShape(d, [first.id, second.id, third.id], date, 'closed', at)
    })
    const group = planIn(closedInBoth, first.id)?.copyGroupId
    expect(planIn(joined, third.id)?.copyGroupId).toBe(group)
  })
})

// Lunch is at the same time in every class a teacher has, and so is a duty, a homeroom and
// a period whose bell times the school sets. Kept as real rows per class joined by a copy
// group, which is what an assignment in three periods already does.
describe('a block kept in several classes', () => {
  const two = buildElementaryGradebook()
  const [room14, room12] = Object.values(two.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  if (room14 === undefined || room12 === undefined) {
    throw new Error('the sample is meant to be two classes')
  }
  const lunch: Parameters<typeof actions.addBlockToClasses>[1] = {
    sectionId: room14.id,
    when: {
      repeats: { kind: 'weekdays', days: [1, 2, 3, 4, 5], every: 1, unit: 'weeks' },
      from: calendarDate('2026-09-01'),
      except: [],
    },
    start: timeOfDay('11:25'),
    end: timeOfDay('12:05'),
    topic: { label: 'Staff lunch' },
    place: 'away',
  }

  const inBoth = produce(two, (d) => {
    actions.addBlockToClasses(d, lunch, [room14.id, room12.id], at)
  })
  const rowsCalled = (gb0: Gradebook, label: string) =>
    Object.values(gb0.timeBlocks).filter((b) => b.topic.label === label)

  it('writes a row in each class, joined by one group', () => {
    const rows = rowsCalled(inBoth, 'Staff lunch')
    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r.sectionId).sort()).toEqual([room14.id, room12.id].sort())
    expect(new Set(rows.map((r) => r.copyGroupId)).size).toBe(1)
    expect(rows[0]?.copyGroupId).not.toBeUndefined()
  })

  it('moves in every class it is kept in', () => {
    const mine = rowsCalled(inBoth, 'Staff lunch').find((r) => r.sectionId === room14.id)
    if (mine === undefined) throw new Error('no block to move')
    const moved = produce(inBoth, (d) => {
      actions.updateBlock(d, mine.id, { start: timeOfDay('11:40'), end: timeOfDay('12:20') }, at)
    })
    for (const row of rowsCalled(moved, 'Staff lunch')) {
      expect(row.start).toBe('11:40')
      expect(row.end).toBe('12:20')
    }
  })

  it('goes from every class when it is removed', () => {
    const mine = rowsCalled(inBoth, 'Staff lunch')[0]
    if (mine === undefined) throw new Error('no block to remove')
    const gone = produce(inBoth, (d) => {
      actions.removeBlock(d, mine.id, at)
    })
    expect(rowsCalled(gone, 'Staff lunch')).toEqual([])
  })

  it('keeps one class when the others are unticked', () => {
    const mine = rowsCalled(inBoth, 'Staff lunch').find((r) => r.sectionId === room14.id)
    if (mine === undefined) throw new Error('no block')
    const alone = produce(inBoth, (d) => {
      actions.setBlockClasses(d, mine.id, [room14.id], at)
    })
    const rows = rowsCalled(alone, 'Staff lunch')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.sectionId).toBe(room14.id)
    // And out of the group it was in: a group of one is not a group.
    expect(rows[0]?.copyGroupId).toBeUndefined()
  })

  it('keeps a block in both classes when both teach the subject', () => {
    // Math by name in each, so each row points at its own class's Math and neither at the
    // other's.
    const math = Object.values(two.subjects).find(
      (s) => s.sectionId === room14.id && s.name === 'Math',
    )
    if (math === undefined) throw new Error('the fixture lost Math')
    const shared = produce(two, (d) => {
      actions.addBlockToClasses(
        d,
        { ...lunch, topic: { subjectId: math.id } },
        [room14.id, room12.id],
        at,
      )
    })
    const rows = Object.values(shared.timeBlocks).filter(
      (b) => b.start === '11:25' && b.topic.subjectId !== undefined,
    )
    expect(rows.map((b) => b.sectionId).sort()).toEqual([room14.id, room12.id].sort())
    for (const row of rows) {
      if (row.topic.subjectId === undefined) throw new Error('lost its subject')
      expect(shared.subjects[row.topic.subjectId]?.sectionId).toBe(row.sectionId)
      expect(shared.subjects[row.topic.subjectId]?.name).toBe('Math')
    }
  })

  it('refuses a class that does not teach the subject', () => {
    // Room 12 teaches math and nothing else, and a block that says Reading is a Reading
    // lesson. It used to land there anyway and be drawn as Math: the rule for a piece of
    // work -- a class with one subject means that subject, whatever it is called -- was
    // being applied to a lesson on a timetable, where the name is what the week says out
    // loud. See blockTopicFor.
    const reading = Object.values(two.subjects).find(
      (s) => s.sectionId === room14.id && s.name === 'Reading',
    )
    if (reading === undefined) throw new Error('the fixture lost Reading')
    const after = produce(two, (d) => {
      actions.addBlockToClasses(
        d,
        { ...lunch, topic: { subjectId: reading.id } },
        [room14.id, room12.id],
        at,
      )
    })
    const rows = Object.values(after.timeBlocks).filter(
      (b) => b.start === '11:25' && b.topic.subjectId !== undefined,
    )
    // Kept where it was said, and nowhere else.
    expect(rows).toHaveLength(1)
    expect(rows[0]?.sectionId).toBe(room14.id)
    // And no subject was invented in the class that was refused.
    const theirs = Object.values(after.subjects).filter((s) => s.sectionId === room12.id)
    expect(theirs.map((s) => s.name)).not.toContain('Reading')
  })

  it('gives a class the activity it was missing rather than refusing the block', () => {
    // Room 14 keeps a resource room and Room 12 does not.
    //
    // This used to be a refusal: the block was kept in Room 14 alone and the panel said "No
    // Resource room on its out-of-class list" beside Room 12. That was the app being strict
    // about the cheaper of the two halves a block names. A subject carries a color, a code and
    // a place in the report card, so inventing one is a real imposition and is still refused;
    // an activity is a name, the editor's own add row already creates one in every class, and
    // refusing to carry a block over for want of the word was inconsistent with that.
    //
    // So Room 12 gains its own row by the same name, and the two are joined -- a rename later
    // reaches both.
    const resource = Object.values(two.pullouts).find(
      (s) => s.sectionId === room14.id && s.name === 'Resource room',
    )
    if (resource === undefined) throw new Error('the fixture lost the resource room')
    const after = produce(two, (d) => {
      actions.addBlockToClasses(
        d,
        { ...lunch, topic: { pulloutId: resource.id } },
        [room14.id, room12.id],
        at,
      )
    })
    const rows = Object.values(after.timeBlocks).filter(
      (b) => b.start === '11:25' && b.topic.pulloutId !== undefined,
    )
    expect(rows.map((b) => b.sectionId).sort()).toEqual([room14.id, room12.id].sort())
    // Each row points at its own class's activity, never at the other class's.
    for (const row of rows) {
      const activity =
        row.topic.pulloutId === undefined ? undefined : after.pullouts[row.topic.pulloutId]
      expect(activity?.sectionId).toBe(row.sectionId)
      expect(activity?.name).toBe('Resource room')
    }
    // Joined, so renaming it later renames it in both.
    const groups = new Set(
      rows.map((b) =>
        b.topic.pulloutId === undefined ? '' : after.pullouts[b.topic.pulloutId]?.copyGroupId,
      ),
    )
    expect(groups.size).toBe(1)
    expect([...groups][0]).toBeDefined()
    // And the required minutes are not carried across: that is one class's undertaking.
    const theirs = rows.find((b) => b.sectionId === room12.id)
    const made =
      theirs?.topic.pulloutId === undefined ? undefined : after.pullouts[theirs.topic.pulloutId]
    expect(made?.minutesPerWeek).toBeUndefined()
  })
})

// A reason a student is out, named while a week is being built and taken by every class.
describe('a reason a student is out, added from the panel', () => {
  const two = buildElementaryGradebook()
  const [room14, room12] = Object.values(two.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  if (room14 === undefined || room12 === undefined) throw new Error('two classes expected')

  const added = produce(two, (d) => {
    actions.addPulloutToClasses(d, [room14.id, room12.id], 'counseling', at)
  })
  const rowsCalled = (gb0: Gradebook, name: string) =>
    Object.values(gb0.pullouts).filter((s) => s.name === name)

  it('puts a row on every list, joined', () => {
    const rows = rowsCalled(added, 'counseling')
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((r) => r.copyGroupId)).size).toBe(1)
    expect(rows[0]?.copyGroupId).not.toBeUndefined()
  })

  it('joins the row a class already had rather than making a second', () => {
    // Both classes already keep Speech, and the fixture has them joined. Naming it again
    // must not leave a class with two rows a teacher cannot tell apart.
    const again = produce(two, (d) => {
      actions.addPulloutToClasses(d, [room14.id, room12.id], 'Speech', at)
    })
    expect(rowsCalled(again, 'Speech')).toHaveLength(2)
  })
})

// A rotation is the school's rather than one class's: the same A-to-G runs in every room.
// The schema said so from the first commit and nothing wrote the group, so the sentence was
// a promise the app did not keep -- a teacher had to enter the cycle once per class and
// correct it once per class.
//
// Joined, never written. Which is the rule that keeps it honest: a class runs a cycle
// because its teacher said so, and ticking a class in the picker says two cycles are the
// same one rather than asking the app to invent one.
describe('a rotation several classes run', () => {
  const two = buildElementaryGradebook()
  const [room14, room12] = Object.values(two.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  if (room14 === undefined || room12 === undefined) throw new Error('two classes expected')

  // Both classes run a six-day cycle, and each calls its days its own thing: A to F in one
  // room and 1 to 6 in the other, which is one cycle in two vocabularies.
  const both = produce(two, (d) => {
    const mine = actions.rotationFor(d, room14.id, 'Cycle', at)
    actions.updateRotation(d, mine, { dayCount: 6, dayNames: ['A', 'B', 'C', 'D', 'E', 'F'] }, at)
    const theirs = actions.rotationFor(d, room12.id, 'Cycle', at)
    actions.updateRotation(d, theirs, { dayCount: 6, dayNames: ['1', '2', '3', '4', '5', '6'] }, at)
  })
  const rotationIn = (gb0: Gradebook, sectionId: typeof room14.id) =>
    Object.values(gb0.rotations).find((r) => r.sectionId === sectionId)
  const mineIn = (gb0: Gradebook) => {
    const found = rotationIn(gb0, room14.id)
    if (found === undefined) throw new Error('lost the rotation')
    return found
  }

  const joined = produce(both, (d) => {
    actions.setRotationClasses(d, mineIn(d).id, [room14.id, room12.id], at)
  })

  it('joins two cycles of the same length, and leaves their names alone', () => {
    expect(rotationIn(joined, room12.id)?.copyGroupId).toBe(
      rotationIn(joined, room14.id)?.copyGroupId,
    )
    expect(rotationIn(joined, room14.id)?.copyGroupId).not.toBeUndefined()
    // Step to step, not name to name.
    expect(rotationIn(joined, room12.id)?.dayNames).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('pins both to the same day of the cycle', () => {
    const anchored = produce(joined, (d) => {
      actions.updateRotation(
        d,
        mineIn(d).id,
        { anchorDate: calendarDate('2026-09-21'), anchorDay: 2 },
        at,
      )
    })
    expect(rotationIn(anchored, room12.id)?.anchorDate).toBe('2026-09-21')
    expect(rotationIn(anchored, room12.id)?.anchorDay).toBe(2)
  })

  it('shortens the cycle in every class, and drops the names of the steps that went', () => {
    const shorter = produce(joined, (d) => {
      actions.updateRotation(d, mineIn(d).id, { dayCount: 4 }, at)
    })
    expect(rotationIn(shorter, room12.id)?.dayCount).toBe(4)
    expect(rotationIn(shorter, room12.id)?.dayNames).toEqual(['1', '2', '3', '4'])
  })

  it('refuses a class that runs no cycle, and says so', () => {
    const only14 = produce(two, (d) => {
      actions.rotationFor(d, room14.id, 'Cycle', at)
    })
    const tried = produce(only14, (d) => {
      actions.setRotationClasses(d, mineIn(d).id, [room14.id, room12.id], at)
    })
    expect(rotationIn(tried, room12.id)).toBeUndefined()
    expect(rotationIn(tried, room14.id)?.copyGroupId).toBeUndefined()
    // And the picker has the sentence for it rather than the class simply not working.
    const because = rotationLike(only14, room12.id, mineIn(only14))
    expect(because.ok).toBe(false)
    if (!because.ok) expect(unavailableSaid(because.because)).toBe('No cycle')
  })

  it('refuses a cycle of a different length, and says which', () => {
    const differing = produce(both, (d) => {
      const theirs = rotationIn(d, room12.id)
      if (theirs === undefined) throw new Error('lost their rotation')
      actions.updateRotation(d, theirs.id, { dayCount: 7 }, at)
    })
    const tried = produce(differing, (d) => {
      actions.setRotationClasses(d, mineIn(d).id, [room14.id, room12.id], at)
    })
    expect(rotationIn(tried, room12.id)?.copyGroupId).toBeUndefined()
    expect(rotationIn(tried, room12.id)?.dayCount).toBe(7)
    const because = rotationLike(differing, room12.id, mineIn(differing))
    expect(because.ok).toBe(false)
    if (!because.ok) expect(unavailableSaid(because.because)).toBe('7-day cycle')
  })

  it('leaves a class its own cycle when it is unticked', () => {
    const alone = produce(joined, (d) => {
      actions.setRotationClasses(d, mineIn(d).id, [room14.id], at)
    })
    // Still running its cycle, and no longer part of this one.
    expect(rotationIn(alone, room12.id)?.dayCount).toBe(6)
    expect(rotationIn(alone, room12.id)?.copyGroupId).toBeUndefined()
    expect(rotationIn(alone, room14.id)?.copyGroupId).toBeUndefined()
  })
})

describe('removing a class', () => {
  it('takes its whole schedule with it', () => {
    const after = produce(gb, (d) => {
      actions.removeSection(d, section.id, at)
    })
    // Per class, because the teacher has another one and it keeps its own week.
    const mine = (rows: { sectionId: string }[]) => rows.filter((r) => r.sectionId === section.id)
    expect(mine(Object.values(after.rotations))).toEqual([])
    expect(mine(Object.values(after.timeBlocks))).toEqual([])
    expect(mine(Object.values(after.pullouts))).toEqual([])
    expect(mine(Object.values(after.adults))).toEqual([])
    expect(mine(Object.values(after.dayPlans))).toEqual([])
    // And the other class's week is untouched.
    expect(Object.values(after.timeBlocks).length).toBeGreaterThan(0)
  })
})

// The class's other adults: the specialist, the aide, the therapist who pushes in.
//
// Kept the way the activities are, with one difference that is the whole point of the
// tests below: an adult can always be taken off the list, and the blocks that named them
// survive it.
describe('the adults a class keeps', () => {
  const namedOn = (doc: Gradebook, adultId: string) =>
    Object.values(doc.timeBlocks).filter((b) => b.adultIds.includes(adultId as never))

  it('merges a name typed a second way onto the one already there', () => {
    const before = Object.values(gb.adults).find((a) => a.sectionId === section.id)
    if (before === undefined) throw new Error('the fixture has adults')
    let made: string | undefined
    const after = produce(gb, (d) => {
      made = actions.addAdult(d, section.id, ` ${before.name.toLowerCase()} `, at)
    })

    // One person, however they were typed. Two rows of them would split the week between
    // two people who are the same person.
    expect(made).toBe(before.id)
    expect(Object.values(after.adults).filter((a) => a.sectionId === section.id)).toHaveLength(
      Object.values(gb.adults).filter((a) => a.sectionId === section.id).length,
    )
  })

  it('is struck off the blocks that named them rather than refusing to go', () => {
    const adult = Object.values(gb.adults).find((a) => namedOn(gb, a.id).length > 0)
    if (adult === undefined) throw new Error('the fixture names an adult on a block')
    const was = namedOn(gb, adult.id).length

    let went = false
    const after = produce(gb, (d) => {
      went = actions.removeAdult(d, adult.id, at)
    })

    // An aide who leaves in January must not make a teacher visit every Tuesday of the year
    // before the list can be put right.
    expect(was).toBeGreaterThan(0)
    expect(went).toBe(true)
    expect(after.adults[adult.id]).toBeUndefined()
    expect(namedOn(after, adult.id)).toEqual([])
    // And the blocks are still there, one name shorter.
    expect(Object.values(after.timeBlocks)).toHaveLength(Object.values(gb.timeBlocks).length)
  })

  it('empties the role rather than writing one called nothing', () => {
    const adult = Object.values(gb.adults).find((a) => a.role !== undefined)
    if (adult === undefined) throw new Error('the fixture gives one of them a role')

    // The key held with nothing in it, which is how an emptied box is said. A patch that
    // simply left the key out would mean "nothing to say about the role" and keep it.
    const cleared = produce(gb, (d) => {
      actions.updateAdult(d, adult.id, { role: undefined }, at)
    })
    const untouched = produce(gb, (d) => {
      actions.updateAdult(d, adult.id, { name: adult.name }, at)
    })

    expect(cleared.adults[adult.id]).not.toHaveProperty('role')
    expect(untouched.adults[adult.id]?.role).toBe(adult.role)
  })
})

// Changing some of a repeating block's occurrences and not the others.
//
// This is what lets a roster differ by date without the document holding a roster per
// date: the block splits, and the edit lands on a row of its own. The cases below are
// about what happens to the occurrences the teacher did not mean -- which is the half a
// wrong split gets wrong silently, a year of Tuesdays at a time.
describe('changing one occurrence of a repeating block', () => {
  // The speech block: two children, twice a week, with one Thursday already called off.
  const speechBlock = () => {
    const found = Object.values(gb.timeBlocks).find(
      (b) => b.audience.kind === 'theseStudents' && b.when.except.length > 0,
    )
    if (found === undefined) throw new Error('the fixture has a canceled pull-out')
    return found
  }
  const TUESDAY = calendarDate('2026-09-15')
  const newRows = (after: Gradebook) =>
    Object.values(after.timeBlocks).filter((b) => !(b.id in gb.timeBlocks))

  const named = (block: TimeBlock | undefined) =>
    block?.audience.kind === 'theseStudents' ? block.audience.studentIds : undefined

  it('puts just one date on a row of its own and leaves the rest alone', () => {
    const block = speechBlock()
    const before = named(block)?.length ?? 0

    const after = produce(gb, (d) => {
      actions.editOccurrence(
        d,
        block.id,
        TUESDAY,
        'justThisOne',
        { audience: { kind: 'wholeClass' } },
        at,
      )
    })

    // The original does not happen that day and is otherwise untouched.
    const original = after.timeBlocks[block.id]
    expect(original?.when.except).toContain(TUESDAY)
    expect(original?.when.repeats).toEqual(block.when.repeats)
    expect(original?.when.until).toBeUndefined()
    expect(named(original)).toHaveLength(before)
    // And one new row, on that date only, carrying the change.
    const [made] = newRows(after)
    expect(made?.when.repeats).toEqual({ kind: 'once' })
    expect(made?.when.from).toBe(TUESDAY)
    expect(made?.audience.kind).toBe('wholeClass')
  })

  it('leaves every occurrence already past with the roster it had', () => {
    const block = speechBlock()

    const after = produce(gb, (d) => {
      actions.editOccurrence(
        d,
        block.id,
        TUESDAY,
        'thisAndTheRest',
        { audience: { kind: 'wholeClass' } },
        at,
      )
    })

    // The original stops the day before and keeps its own audience, so a Tuesday in
    // September still reads as the two children who were on it.
    const original = after.timeBlocks[block.id]
    expect(original?.when.until).toBe(calendarDate('2026-09-14'))
    expect(original?.audience.kind).toBe('theseStudents')
    // The new row picks up on the date, with the same rhythm and the change on it.
    const [made] = newRows(after)
    expect(made?.when.from).toBe(TUESDAY)
    expect(made?.when.repeats).toEqual(block.when.repeats)
    expect(made?.audience.kind).toBe('wholeClass')
  })

  it('carries the dates still ahead across the split, and leaves the past ones behind', () => {
    // A teacher who called off the 15th of October in September did not mean to un-call it
    // by changing the roster in the meantime -- and the row that no longer reaches October
    // has no business still listing it.
    const block = speechBlock()
    const [off] = block.when.except
    if (off === undefined) throw new Error('the fixture cancels a date')
    expect(off > TUESDAY).toBe(true)

    const after = produce(gb, (d) => {
      actions.editOccurrence(d, block.id, TUESDAY, 'thisAndTheRest', { note: 'new group' }, at)
    })

    expect(newRows(after)[0]?.when.except).toContain(off)
    expect(after.timeBlocks[block.id]?.when.except).not.toContain(off)
  })

  it('edits the row itself and makes none when every one is meant', () => {
    const block = speechBlock()

    const after = produce(gb, (d) => {
      actions.editOccurrence(d, block.id, TUESDAY, 'everyOne', { note: 'all of them' }, at)
    })

    expect(newRows(after)).toEqual([])
    expect(after.timeBlocks[block.id]?.note).toBe('all of them')
    expect(after.timeBlocks[block.id]?.when.until).toBeUndefined()
  })
})

// Changing one weekday of a block that meets on several, for every week it meets.
//
// The fixture's daily pull-out: Monday to Friday, with one Thursday called off.
describe('changing every occurrence on one weekday', () => {
  const speechBlock = () => {
    const found = Object.values(gb.timeBlocks).find(
      (b) => b.audience.kind === 'theseStudents' && b.when.except.length > 0,
    )
    if (found === undefined) throw new Error('the fixture has a canceled pull-out')
    return found
  }
  const TUESDAY = calendarDate('2026-09-15')
  const THURSDAY = calendarDate('2026-09-17')
  const newRows = (after: Gradebook) =>
    Object.values(after.timeBlocks).filter((b) => !(b.id in gb.timeBlocks))
  const daysOf = (block: TimeBlock | undefined) =>
    block?.when.repeats.kind === 'weekdays' ? block.when.repeats.days : undefined

  it('offers the split only to a weekly block on more than one day', () => {
    const block = speechBlock()
    expect(daysOf(block)).toEqual([1, 2, 3, 4, 5])
    expect(actions.canSplitWeekday(block)).toBe(true)
    const on = (repeats: TimeBlock['when']['repeats']): TimeBlock => ({
      ...block,
      when: { ...block.when, repeats },
    })
    expect(
      actions.canSplitWeekday(on({ kind: 'weekdays', days: [2], every: 1, unit: 'weeks' })),
    ).toBe(false)
    expect(
      actions.canSplitWeekday(on({ kind: 'weekdays', days: [2, 4], every: 1, unit: 'months' })),
    ).toBe(false)
    expect(actions.canSplitWeekday(on({ kind: 'once' }))).toBe(false)
  })

  it('puts that weekday on a row of its own and leaves the other days where they were', () => {
    const block = speechBlock()
    const start = timeOfDay('13:00')
    const end = timeOfDay('13:45')

    let landed: string | undefined
    const after = produce(gb, (d) => {
      landed = actions.editOccurrence(d, block.id, TUESDAY, 'thisWeekday', { start, end }, at)
    })

    // The original keeps its other four days, its own hours and its own start.
    const original = after.timeBlocks[block.id]
    expect(daysOf(original)).toEqual([1, 3, 4, 5])
    expect(original?.start).toBe(block.start)
    expect(original?.end).toBe(block.end)
    expect(original?.when.from).toBe(block.when.from)
    expect(original?.when.until).toBeUndefined()
    // One new row: Tuesdays, from the same start, with the new hours.
    const made = newRows(after)
    expect(made).toHaveLength(1)
    expect(made[0]?.id).toBe(landed)
    expect(daysOf(made[0])).toEqual([2])
    expect(made[0]?.when.from).toBe(block.when.from)
    expect(made[0]?.start).toBe(start)
    expect(made[0]?.end).toBe(end)
    expect(made[0]?.audience).toEqual(block.audience)
  })

  it('sends each canceled date to the row that holds its weekday', () => {
    const block = speechBlock()
    const [thursdayOff] = block.when.except
    if (thursdayOff === undefined) throw new Error('the fixture cancels a date')
    const tuesdayOff = calendarDate('2026-10-06')

    const after = produce(gb, (d) => {
      actions.dropOccurrence(d, block.id, tuesdayOff, 'skipIt', at)
      actions.editOccurrence(d, block.id, TUESDAY, 'thisWeekday', { note: 'longer' }, at)
    })

    expect(after.timeBlocks[block.id]?.when.except).toEqual([thursdayOff])
    expect(newRows(after)[0]?.when.except).toEqual([tuesdayOff])
  })

  it('takes the new row out of the copy group and leaves the other classes alone', () => {
    // The fixture shares no block that meets on several days, so two are joined here: the
    // daily pull-out and a block in the other class.
    const mine = speechBlock()
    const theirs = Object.values(gb.timeBlocks).find((b) => b.sectionId !== mine.sectionId)
    if (theirs === undefined) throw new Error('the fixture has a second class with a block')
    const group = newId.copyGroup('shared')
    const shared = produce(gb, (d) => {
      for (const id of [mine.id, theirs.id]) {
        const row = d.timeBlocks[id]
        if (row !== undefined) row.copyGroupId = group
      }
    })
    const other = shared.timeBlocks[theirs.id]

    const after = produce(shared, (d) => {
      actions.editOccurrence(d, mine.id, TUESDAY, 'thisWeekday', { note: 'longer' }, at)
    })
    const block = { id: mine.id, copyGroupId: group }
    const others = other === undefined ? [] : [other]
    expect(others).toHaveLength(1)
    expect(newRows(after)).toHaveLength(1)

    expect(newRows(after)[0]?.copyGroupId).toBeUndefined()
    expect(after.timeBlocks[block.id]?.copyGroupId).toBe(block.copyGroupId)
    for (const other of others) expect(after.timeBlocks[other.id]).toBe(other)
  })

  it('shows the change on that weekday every week and on no other day', () => {
    const block = speechBlock()
    const start = timeOfDay('13:00')
    const end = timeOfDay('13:45')
    const after = produce(gb, (d) => {
      actions.editOccurrence(d, block.id, TUESDAY, 'thisWeekday', { start, end }, at)
    })
    const made = newRows(after)[0]
    if (made === undefined) throw new Error('the split makes a row')
    const dayBefore = calendarDate('2026-09-14')

    expect(meetingsFrom(after, block.sectionId, made.id, dayBefore, 3)).toEqual([
      '2026-09-15',
      '2026-09-22',
      '2026-09-29',
    ])
    expect(meetingsFrom(after, block.sectionId, block.id, dayBefore, 2)).toEqual([
      '2026-09-16',
      THURSDAY,
    ])
  })

  it('changes that weekday from the date on and leaves its earlier weeks as they were', () => {
    const block = speechBlock()
    const LATER = calendarDate('2026-09-29')
    const [earlier] = meetingsFrom(
      gb,
      block.sectionId,
      block.id,
      calendarDate('2026-09-20'),
      2,
    ).filter((date) => date === '2026-09-22')
    if (earlier === undefined) throw new Error('the block meets the Tuesday before')
    const start = timeOfDay('13:00')
    const end = timeOfDay('13:45')
    const planned = produce(gb, (d) => {
      actions.setLessonText(d, block.sectionId, block.id, earlier, 'objective', 'BEFORE', at)
      actions.setLessonText(d, block.sectionId, block.id, LATER, 'objective', 'AFTER', at)
    })

    let landed: string | undefined
    const after = produce(planned, (d) => {
      landed = actions.editOccurrence(d, block.id, LATER, 'thisWeekdayOnward', { start, end }, at)
    })

    // The original loses the weekday and nothing else.
    const original = after.timeBlocks[block.id]
    expect(daysOf(original)).toEqual([1, 3, 4, 5])
    expect(original?.when.until).toBeUndefined()
    expect(original?.start).toBe(block.start)
    // Two new rows on that weekday: the weeks before with the old hours, the rest with the new.
    const made = newRows(after)
    expect(made).toHaveLength(2)
    const rest = made.find((b) => b.id === landed)
    const before = made.find((b) => b.id !== landed)
    expect(daysOf(before)).toEqual([2])
    expect(before?.when.from).toBe(block.when.from)
    expect(before?.when.until).toBe(calendarDate('2026-09-28'))
    expect(before?.start).toBe(block.start)
    expect(before?.end).toBe(block.end)
    expect(daysOf(rest)).toEqual([2])
    expect(rest?.when.from).toBe(LATER)
    expect(rest?.when.until).toBeUndefined()
    expect(rest?.start).toBe(start)
    expect(rest?.end).toBe(end)
    // And each plan is on the row that holds its date.
    const planOn = (objective: string) =>
      Object.values(after.lessons).find((l) => l.objective === objective)?.timeBlockId
    expect(planOn('BEFORE')).toBe(before?.id)
    expect(planOn('AFTER')).toBe(rest?.id)
  })

  it('leaves no empty row behind when the change starts at the first of that weekday', () => {
    const block = speechBlock()
    let first = block.when.from
    while (new Date(first).getUTCDay() !== 2) first = shiftDays(first, 1)
    expect(first > block.when.from).toBe(true)

    const after = produce(gb, (d) => {
      actions.editOccurrence(d, block.id, first, 'thisWeekdayOnward', { note: 'longer' }, at)
    })

    const made = newRows(after)
    expect(made).toHaveLength(1)
    expect(made[0]?.when.from).toBe(first)
    expect(made[0]?.note).toBe('longer')
    expect(daysOf(after.timeBlocks[block.id])).toEqual([1, 3, 4, 5])
  })

  it('edits the row itself when the block meets on that weekday alone', () => {
    const block = speechBlock()
    const after = produce(gb, (d) => {
      const row = d.timeBlocks[block.id]
      if (row !== undefined)
        row.when.repeats = { kind: 'weekdays', days: [2], every: 1, unit: 'weeks' }
      actions.editOccurrence(d, block.id, TUESDAY, 'thisWeekday', { note: 'all of them' }, at)
    })

    expect(newRows(after)).toEqual([])
    expect(after.timeBlocks[block.id]?.note).toBe('all of them')
    expect(daysOf(after.timeBlocks[block.id])).toEqual([2])
  })

  it('keeps an every-other-week block on the weeks it already met', () => {
    const block = speechBlock()
    const biweekly = produce(gb, (d) => {
      const row = d.timeBlocks[block.id]
      if (row !== undefined)
        row.when = {
          repeats: { kind: 'weekdays', days: [2, 4], every: 2, unit: 'weeks' },
          from: row.when.from,
          except: [],
        }
    })
    const dayBefore = calendarDate('2026-09-14')
    const before = meetingsFrom(biweekly, block.sectionId, block.id, dayBefore, 12)
    const last = before[before.length - 1]
    if (last === undefined) throw new Error('the block meets')
    // Every other week: the second meeting of a weekday is a fortnight after the first.
    const [first, , third] = before
    if (first === undefined) throw new Error('the block meets')
    expect(third).toBe(shiftDays(first, 14))

    const after = produce(biweekly, (d) => {
      actions.editOccurrence(d, block.id, TUESDAY, 'thisWeekday', { note: 'longer' }, at)
    })
    const made = Object.values(after.timeBlocks).find((b) => !(b.id in gb.timeBlocks))
    if (made === undefined) throw new Error('the split makes a row')
    const upTo = (id: typeof block.id) =>
      meetingsFrom(after, block.sectionId, id, dayBefore, 12).filter((date) => date <= last)

    expect([...upTo(block.id), ...upTo(made.id)].sort()).toEqual(before)
  })
})

// A day, a lesson and a service requirement are each keyed by their content rather than by
// a minted id, so a teacher who marks the same date again produces the key a removal note
// was written about. removals.ts decides whether that note still speaks for the row by
// dating the row, and these three had nothing that moved when a teacher wrote in them: a
// day carried no time at all, a lesson and a requirement only the createdAt they were made
// with. A row the app cannot date is held to be still removed, so what came back was
// dropped without a word.
describe('a row that can come back says when it was written', () => {
  const later = instant('2026-10-02T00:00:00.000Z')

  it('stamps a day the first time it is marked and again when it is changed', () => {
    const date = calendarDate('2026-12-20')
    const closed = produce(gb, (d) => {
      actions.setDayShape(d, [section.id], date, 'closed', at)
    })
    expect(closed.dayPlans[`${section.id}:${date}`]?.updatedAt).toBe(at)

    const noted = produce(closed, (d) => {
      actions.setDayNote(d, [section.id], date, 'Winter break', later)
    })
    expect(noted.dayPlans[`${section.id}:${date}`]?.updatedAt).toBe(later)
  })

  it('stamps a requirement when the figure is changed, not only when it is first set', () => {
    const pullout = Object.values(gb.pullouts)[0]
    const student = Object.values(gb.students)[0]
    if (pullout === undefined || student === undefined)
      throw new Error('the elementary fixture has changed shape')

    const set = produce(gb, (d) => {
      actions.setServiceMinutes(d, pullout.id, student.id, 60, at)
    })
    const raised = produce(set, (d) => {
      actions.setServiceMinutes(d, pullout.id, student.id, 90, later)
    })

    const row = raised.serviceMinutes[`${pullout.id}:${student.id}`]
    // Made when it was made, and written when it was written. The second is what a note
    // about a removal has to be compared against.
    expect(row?.createdAt).toBe(at)
    expect(row?.updatedAt).toBe(later)
  })

  it('stamps a lesson when it is rewritten, not only when it was opened', () => {
    const block = Object.values(gb.timeBlocks).find((b) => b.sectionId === section.id)
    if (block === undefined) throw new Error('the elementary fixture has changed shape')
    const date = calendarDate('2026-09-14')

    const written = produce(gb, (d) => {
      actions.setLessonText(d, section.id, block.id, date, 'objective', 'Fractions', at)
    })
    const rewritten = produce(written, (d) => {
      actions.setLessonText(d, section.id, block.id, date, 'objective', 'Fractions again', later)
    })

    const lesson = rewritten.lessons[`${block.id}:${date}`]
    expect(lesson?.createdAt).toBe(at)
    expect(lesson?.updatedAt).toBe(later)
  })
})

// A block the teacher is at and plans nothing for: recess, a duty. Left out of Plan, and the
// plans written for it kept rather than thrown away.
describe('leaving a block out of the planner', () => {
  const two = buildElementaryGradebook()
  const [room14, room12] = Object.values(two.sections).sort((a, b) => a.sortOrder - b.sortOrder)
  if (room14 === undefined || room12 === undefined) {
    throw new Error('the sample is meant to be two classes')
  }
  const MONDAY_14 = calendarDate('2026-09-14')
  const TUESDAY = calendarDate('2026-09-15')
  // Math: every day, in the planner, and with the teacher.
  const math = Object.values(two.timeBlocks).find(
    (b) => b.sectionId === room14.id && b.start === '09:00' && b.topic.subjectId !== undefined,
  )
  if (math === undefined) throw new Error('the sample has a morning math block')
  const plannedIds = (gb0: Gradebook, date = MONDAY_14) =>
    selectPlanForDay(gb0, room14.id, date).blocks.map((p) => p.block.blockId)

  it('leaves the block out of Plan, and puts it back', () => {
    expect(plannedIds(two)).toContain(math.id)
    const out = produce(two, (d) => {
      actions.updateBlock(d, math.id, { planner: 'leaveOut' }, at)
    })
    expect(out.timeBlocks[math.id]?.planner).toBe('leaveOut')
    expect(plannedIds(out)).not.toContain(math.id)

    const back = produce(out, (d) => {
      actions.updateBlock(d, math.id, { planner: 'include' }, at)
    })
    // In is written as no field, the shape the block had before it was ever taken out.
    expect(back.timeBlocks[math.id]).not.toHaveProperty('planner')
    expect(plannedIds(back)).toContain(math.id)
  })

  it('keeps the plan written for it, and shows it again once put back', () => {
    const planned = produce(two, (d) => {
      actions.setLessonText(d, room14.id, math.id, MONDAY_14, 'objective', 'Place value', at)
    })
    const out = produce(planned, (d) => {
      actions.updateBlock(d, math.id, { planner: 'leaveOut' }, at)
    })
    expect(Object.values(out.lessons).some((l) => l.objective === 'Place value')).toBe(true)
    const back = produce(out, (d) => {
      actions.updateBlock(d, math.id, { planner: 'include' }, at)
    })
    const shown = selectPlanForDay(back, room14.id, MONDAY_14).blocks.find(
      (p) => p.block.blockId === math.id,
    )
    expect(shown?.lesson?.objective).toBe('Place value')
  })

  it('leaves out just one day, and only that day', () => {
    const after = produce(two, (d) => {
      actions.editOccurrence(d, math.id, TUESDAY, 'justThisOne', { planner: 'leaveOut' }, at)
    })
    const made = Object.values(after.timeBlocks).find((b) => !(b.id in two.timeBlocks))
    expect(made?.planner).toBe('leaveOut')
    expect(after.timeBlocks[math.id]).not.toHaveProperty('planner')
    expect(plannedIds(after, TUESDAY)).not.toContain(made?.id)
    expect(plannedIds(after, MONDAY_14)).toContain(math.id)
  })

  it('stays out through a later change to the rest of its days', () => {
    const out = produce(two, (d) => {
      actions.updateBlock(d, math.id, { planner: 'leaveOut' }, at)
    })
    const after = produce(out, (d) => {
      actions.editOccurrence(d, math.id, TUESDAY, 'thisAndTheRest', { note: 'Room 2' }, at)
    })
    const made = Object.values(after.timeBlocks).find((b) => !(b.id in out.timeBlocks))
    expect(made?.note).toBe('Room 2')
    expect(made?.planner).toBe('leaveOut')
  })

  it('is left out in every class that keeps it, and travels to a class it is added to', () => {
    const recess: Parameters<typeof actions.addBlockToClasses>[1] = {
      sectionId: room14.id,
      when: {
        repeats: { kind: 'weekdays', days: [1, 2, 3, 4, 5], every: 1, unit: 'weeks' },
        from: calendarDate('2026-09-01'),
        except: [],
      },
      start: timeOfDay('14:45'),
      end: timeOfDay('15:00'),
      topic: { label: 'Bus duty' },
      place: 'away',
    }
    const mine = (gb0: Gradebook) =>
      Object.values(gb0.timeBlocks).find(
        (b) => b.topic.label === 'Bus duty' && b.sectionId === room14.id,
      )
    const inBoth = produce(two, (d) => {
      actions.addBlockToClasses(d, recess, [room14.id, room12.id], at)
    })
    const id = mine(inBoth)?.id
    if (id === undefined) throw new Error('no block')
    const out = produce(inBoth, (d) => {
      actions.updateBlock(d, id, { planner: 'leaveOut' }, at)
    })
    const rows = Object.values(out.timeBlocks).filter((b) => b.topic.label === 'Bus duty')
    expect(rows).toHaveLength(2)
    for (const row of rows) expect(row.planner).toBe('leaveOut')

    // Made in one class, left out, then ticked into the second.
    const alone = produce(two, (d) => {
      actions.addBlockToClasses(d, { ...recess, planner: 'leaveOut' }, [room14.id], at)
    })
    const lone = mine(alone)?.id
    if (lone === undefined) throw new Error('no block')
    const joined = produce(alone, (d) => {
      actions.setBlockClasses(d, lone, [room14.id, room12.id], at)
    })
    const theirs = Object.values(joined.timeBlocks).find(
      (b) => b.topic.label === 'Bus duty' && b.sectionId === room12.id,
    )
    expect(theirs?.planner).toBe('leaveOut')
  })
})
