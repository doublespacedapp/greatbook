import { describe, expect, it } from 'vitest'
import { produce } from 'immer'

import { meetingsFrom, nextMeetingAfter } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import type { CalendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { lessonKey } from '@/domain/ids'
import type { SectionId, TimeBlockId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'

// What a block is doing on a date, and the one rule a teacher cannot see the consequence of
// before they press it: sliding a lesson on takes the run of plans after it along too.
//
// Written against the elementary fixture, for the reason the schedule tests give: a case
// that is only true of a document invented here is a case the app never meets.

const at = instant('2026-09-01T00:00:00.000Z')

function aClass(): { gb: Gradebook; sectionId: SectionId; blockId: TimeBlockId } {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  // A block that meets often, so a chain has somewhere to run.
  const block = Object.values(gb.timeBlocks).find(
    (b) => b.sectionId === section.id && b.when.repeats.kind === 'weekdays',
  )
  if (block === undefined) throw new Error('the fixture has a repeating block')
  return { gb, sectionId: section.id, blockId: block.id }
}

// The store's own commit, without the store: an action takes a draft and changes it.
function change(gb: Gradebook, act: (d: Gradebook) => void): Gradebook {
  return produce(gb, act)
}

function planOn(gb: Gradebook, blockId: TimeBlockId, date: CalendarDate) {
  return gb.lessons[lessonKey(blockId, date)]
}

describe('what a block is doing on a date', () => {
  it('is written, read back, and taken away again when it says nothing', () => {
    const { gb, sectionId, blockId } = aClass()
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (date === undefined) throw new Error('the block meets')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
    })
    expect(planOn(written, blockId, date)?.objective).toBe('Long division')

    // Emptying the last box that said anything takes the row with it, the way a day plan
    // that says nothing is dropped. A row nothing would draw is a row the document is
    // better without.
    const emptied = change(written, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', '   ', at)
    })
    expect(planOn(emptied, blockId, date)).toBeUndefined()
  })

  it('stays where another box still says something', () => {
    const { gb, sectionId, blockId } = aClass()
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (date === undefined) throw new Error('the block meets')

    const both = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
      actions.setLessonText(d, sectionId, blockId, date, 'activities', 'Partner work', at)
    })
    const one = change(both, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', '', at)
    })
    expect(planOn(one, blockId, date)?.activities).toBe('Partner work')
  })

  it('is a document that still parses', () => {
    const { gb, sectionId, blockId } = aClass()
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (date === undefined) throw new Error('the block meets')
    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
    })
    expect(parseGradebook(written).isOk()).toBe(true)
  })
})

describe('when a block next meets', () => {
  it('is a later date the block actually falls on', () => {
    const { gb, sectionId, blockId } = aClass()
    const from = calendarDate('2026-09-01')
    const next = nextMeetingAfter(gb, sectionId, blockId, from)
    if (next === undefined) throw new Error('the block meets again')
    expect(next > from).toBe(true)
    // The run from a date begins with that same next meeting, so the two answers agree.
    expect(meetingsFrom(gb, sectionId, blockId, from, 1)[0]).toBe(next)
  })

  it('is nothing at all for a block that has stopped', () => {
    const { gb, sectionId, blockId } = aClass()
    const stopped = change(gb, (d) => {
      const block = d.timeBlocks[blockId]
      if (block !== undefined) block.when.until = calendarDate('2026-09-02')
    })
    expect(
      nextMeetingAfter(stopped, sectionId, blockId, calendarDate('2026-09-03')),
    ).toBeUndefined()
  })
})

describe('dragging a plan onto another meeting', () => {
  it('moves the writing and leaves the meeting it came off empty', () => {
    const { gb, sectionId, blockId } = aClass()
    const [first, second] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (first === undefined || second === undefined) throw new Error('two meetings')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, first, 'objective', 'Long division', at)
    })
    const moved = change(written, (d) => {
      actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date: first },
        { timeBlockId: blockId, date: second },
        at,
      )
    })

    expect(planOn(moved, blockId, second)?.objective).toBe('Long division')
    // Nothing left behind: the row it came off says nothing now, so it is gone.
    expect(planOn(moved, blockId, first)).toBeUndefined()
  })

  it('replaces what was written where it lands, rather than merging into it', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one, two] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (one === undefined || two === undefined) throw new Error('two meetings')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'One', at)
      actions.setLessonText(d, sectionId, blockId, two, 'objective', 'Two', at)
    })
    const moved = change(written, (d) => {
      actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date: one },
        { timeBlockId: blockId, date: two },
        at,
      )
    })

    // Two plans cannot share a meeting, and a merge would have to invent an order for two
    // objectives. Dropping onto a written card says "this lesson happens then instead".
    expect(planOn(moved, blockId, two)?.objective).toBe('One')
    expect(planOn(moved, blockId, one)).toBeUndefined()
  })

  it('carries the standards and leaves the work where it was set', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one, two] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (one === undefined || two === undefined) throw new Error('two meetings')
    const work = Object.values(gb.assignments)[0]
    const standard = Object.values(gb.standards).find((x) => x.parentStandardId !== undefined)
    if (work === undefined || standard === undefined) throw new Error('the fixture has both')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'Long division', at)
      actions.setLessonStandards(d, sectionId, blockId, one, [standard.id], at)
      actions.noteWorkSetHere(d, sectionId, blockId, one, work.id, at)
    })
    const moved = change(written, (d) => {
      actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date: one },
        { timeBlockId: blockId, date: two },
        at,
      )
    })

    expect(planOn(moved, blockId, two)?.standardIds).toEqual([standard.id])
    // The work stays: an assignment set at a meeting really was set then, and its due date
    // is a date a teacher chose.
    expect(planOn(moved, blockId, two)?.assignmentIds).toEqual([])
    expect(planOn(moved, blockId, one)?.assignmentIds).toEqual([work.id])
  })

  it('can move a plan onto a different block, not only a later date', () => {
    const { gb, sectionId, blockId } = aClass()
    const other = Object.values(gb.timeBlocks).find(
      (b) => b.sectionId === sectionId && b.id !== blockId,
    )
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (other === undefined || date === undefined) throw new Error('a second block')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
    })
    const moved = change(written, (d) => {
      actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date },
        { timeBlockId: other.id, date },
        at,
      )
    })

    expect(planOn(moved, other.id, date)?.objective).toBe('Long division')
    expect(planOn(moved, blockId, date)).toBeUndefined()
    expect(parseGradebook(moved).isOk()).toBe(true)
  })

  it('does nothing when dropped on itself, or when there was no plan to move', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one, two] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (one === undefined || two === undefined) throw new Error('two meetings')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'Long division', at)
    })

    let onItself = true
    change(written, (d) => {
      onItself = actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date: one },
        { timeBlockId: blockId, date: one },
        at,
      )
    })
    expect(onItself).toBe(false)

    let fromEmpty = true
    change(written, (d) => {
      fromEmpty = actions.movePlanTo(
        d,
        sectionId,
        { timeBlockId: blockId, date: two },
        { timeBlockId: blockId, date: one },
        at,
      )
    })
    expect(fromEmpty).toBe(false)
  })
})

describe('a plan when the schedule is split under it', () => {
  // Three edits end a repeating block the day before and put a new row in its place. The
  // plans used to stay on the old row, which no longer reaches those dates -- so a teacher
  // who slid a term on a week found every lesson they had written gone from the planbook,
  // with the rows still in the document and no way to draw them again.

  it('follows the block when this one and the rest move on a week', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one, two] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (one === undefined || two === undefined) throw new Error('two meetings')

    const planned = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'ONE', at)
      actions.setLessonText(d, sectionId, blockId, two, 'objective', 'TWO', at)
    })

    let madeId: string | undefined
    const moved = change(planned, (d) => {
      madeId = actions.dropOccurrence(d, blockId, one, 'moveTheRest', at)
    })
    if (madeId === undefined) throw new Error('the split makes a block')

    // Nothing left on the row that was told to stop.
    expect(Object.values(moved.lessons).filter((l) => l.timeBlockId === blockId)).toHaveLength(0)
    // And the writing is on the new block, in the order it was written: the lesson planned
    // for the first meeting happens at the first meeting of the moved block.
    const carried = Object.values(moved.lessons)
      .filter((l) => l.timeBlockId === madeId)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((l) => l.objective)
    expect(carried).toEqual(['ONE', 'TWO'])
    expect(parseGradebook(moved).isOk()).toBe(true)
  })

  it('follows the block when this one and the rest are edited', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (one === undefined) throw new Error('a meeting')

    const planned = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'ONE', at)
    })
    let madeId: string | undefined
    const edited = change(planned, (d) => {
      madeId = actions.editOccurrence(d, blockId, one, 'thisAndTheRest', { note: 'Rm 4' }, at)
    })
    if (madeId === undefined) throw new Error('the edit makes a block')

    // The date does not change here -- the copy starts on it -- so the plan is on the same
    // day, on the row that now holds it.
    expect(planOn(edited, blockId, one)).toBeUndefined()
    expect(Object.values(edited.lessons).find((l) => l.timeBlockId === madeId)?.objective).toBe(
      'ONE',
    )
    expect(parseGradebook(edited).isOk()).toBe(true)
  })

  it('follows the one-off that replaces a single edited occurrence', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (one === undefined) throw new Error('a meeting')

    const planned = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'ONE', at)
    })
    let madeId: string | undefined
    const edited = change(planned, (d) => {
      madeId = actions.editOccurrence(d, blockId, one, 'justThisOne', { note: 'Rm 4' }, at)
    })
    if (madeId === undefined) throw new Error('the edit makes a block')

    expect(planOn(edited, blockId, one)).toBeUndefined()
    expect(Object.values(edited.lessons).find((l) => l.timeBlockId === madeId)?.objective).toBe(
      'ONE',
    )
  })

  it('follows one weekday onto its own row, and leaves the other days where they were', () => {
    const { gb, sectionId } = aClass()
    // A weekly block on more than one day, which is the only kind with a weekday to split.
    const block = Object.values(gb.timeBlocks).find(
      (b) => b.sectionId === sectionId && actions.canSplitWeekday(b),
    )
    if (block === undefined) throw new Error('the fixture has a block on several days')
    const blockId = block.id
    const [one, two] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 2)
    if (one === undefined || two === undefined) throw new Error('two meetings')
    const weekLater = meetingsFrom(gb, sectionId, blockId, one, 12).find(
      (date) => new Date(date).getUTCDay() === new Date(one).getUTCDay(),
    )
    if (weekLater === undefined) throw new Error('the weekday comes round again')
    expect(new Date(two).getUTCDay()).not.toBe(new Date(one).getUTCDay())

    const planned = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'ONE', at)
      actions.setLessonText(d, sectionId, blockId, two, 'objective', 'TWO', at)
      actions.setLessonText(d, sectionId, blockId, weekLater, 'objective', 'LATER', at)
      // Skipped before the split: the plan is still on the date, and has to go with it.
      actions.dropOccurrence(d, blockId, weekLater, 'skipIt', at)
    })
    let madeId: string | undefined
    const edited = change(planned, (d) => {
      madeId = actions.editOccurrence(d, blockId, one, 'thisWeekday', { note: 'Rm 4' }, at)
    })
    if (madeId === undefined || madeId === blockId) throw new Error('the edit makes a block')

    const on = (id: string) =>
      Object.values(edited.lessons)
        .filter((l) => l.timeBlockId === id)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((l) => [l.date, l.objective])
    expect(on(madeId)).toEqual([
      [one, 'ONE'],
      [weekLater, 'LATER'],
    ])
    expect(on(blockId)).toEqual([[two, 'TWO']])
    expect(parseGradebook(edited).isOk()).toBe(true)
  })

  it('leaves a plan alone when the block is only skipped or ended, so it comes back', () => {
    const { gb, sectionId, blockId } = aClass()
    const [one] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (one === undefined) throw new Error('a meeting')

    const planned = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, one, 'objective', 'ONE', at)
    })

    // Neither of these makes a row to move the plan to. The writing stays where it is and
    // goes quiet, so putting the date back brings the lesson back with it.
    const skipped = change(planned, (d) => {
      actions.dropOccurrence(d, blockId, one, 'skipIt', at)
    })
    expect(planOn(skipped, blockId, one)?.objective).toBe('ONE')

    const ended = change(planned, (d) => {
      actions.dropOccurrence(d, blockId, one, 'endItHere', at)
    })
    expect(planOn(ended, blockId, one)?.objective).toBe('ONE')
  })
})

describe('a plan and the rows it names', () => {
  it('loses its mention of work that is deleted, and keeps the plan', () => {
    const { gb, sectionId, blockId } = aClass()
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (date === undefined) throw new Error('the block meets')
    const work = Object.values(gb.assignments)[0]
    if (work === undefined) throw new Error('the fixture has work')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
      actions.noteWorkSetHere(d, sectionId, blockId, date, work.id, at)
    })
    const gone = change(written, (d) => {
      actions.removeAssignment(d, work.id, at)
    })

    expect(gone.assignments[work.id]).toBeUndefined()
    expect(planOn(gone, blockId, date)?.objective).toBe('Long division')
    expect(planOn(gone, blockId, date)?.assignmentIds).toEqual([])
    expect(parseGradebook(gone).isOk()).toBe(true)
  })

  it('goes with its block, because a plan with no meeting is about nothing', () => {
    const { gb, sectionId, blockId } = aClass()
    const [date] = meetingsFrom(gb, sectionId, blockId, calendarDate('2026-09-01'), 1)
    if (date === undefined) throw new Error('the block meets')

    const written = change(gb, (d) => {
      actions.setLessonText(d, sectionId, blockId, date, 'objective', 'Long division', at)
    })
    const gone = change(written, (d) => {
      actions.removeBlock(d, blockId, at)
    })

    expect(planOn(gone, blockId, date)).toBeUndefined()
    expect(parseGradebook(gone).isOk()).toBe(true)
  })
})
