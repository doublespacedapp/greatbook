import { describe, expect, it } from 'vitest'
import { produce } from 'immer'

import { meetingsFrom } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import type { CalendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { lessonKey } from '@/domain/ids'
import type { AssignmentId, SectionId, StandardId, TimeBlockId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'

// Every way of deleting something, asked the one question a plan makes it owe.
//
// checkReferences refuses a lesson naming a block, a standard or a piece of work the
// document does not have, so a removal that leaves one behind does not produce an untidy
// gradebook -- it produces one that saves and then will not open the next morning. The
// only guard against that while the app runs is assertValid, which is DEV-only, so nothing
// catches it in a release build and the teacher meets it as a file that has stopped
// working.
//
// Written as a sweep rather than a case per action on purpose. Six of these paths were
// wrong at once, each in its own way, and the thing they had in common was not a shared
// line of code -- it was that no test ever put a plan in front of them. A sweep is what
// asks the next one the same question on the day it is written.

const at = instant('2026-09-01T00:00:00.000Z')

type Ready = {
  gb: Gradebook
  sectionId: SectionId
  blockId: TimeBlockId
  date: CalendarDate
  otherSubjectStandardId: StandardId
  otherSubjectAssignmentId: AssignmentId
}

// A class with a plan written on one of its blocks, tagged with a standard and naming a
// piece of work that both belong to a *different* subject.
//
// That crossing is the point rather than an oddity: the work picker offers the whole
// class's work and not one subject's, so a lesson on a Math block naming a Reading
// assignment is an ordinary thing for a teacher to have done, and it is what makes
// deleting the Reading subject reach a plan that removeBlocksForSubject never sees.
function aClassWithAPlan(): Ready {
  const base = buildElementaryGradebook()
  const section = Object.values(base.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  const block = Object.values(base.timeBlocks).find(
    (b) => b.sectionId === section.id && b.when.repeats.kind === 'weekdays',
  )
  if (block === undefined) throw new Error('the fixture has a repeating block')
  const [date] = meetingsFrom(base, section.id, block.id, calendarDate('2026-09-01'), 1)
  if (date === undefined) throw new Error('the block meets')

  // A subject that is not the one this block teaches, so deleting it is not the same as
  // deleting the block.
  const otherSubject = Object.values(base.subjects).find(
    (s) => s.sectionId === section.id && s.id !== block.topic.subjectId,
  )
  if (otherSubject === undefined) throw new Error('the fixture has a second subject')
  const standard = Object.values(base.standards).find((s) => s.subjectId === otherSubject.id)
  const assignment = Object.values(base.assignments).find((a) => a.subjectId === otherSubject.id)
  if (standard === undefined) throw new Error('the second subject has a standard')
  if (assignment === undefined) throw new Error('the second subject has work')

  const gb = produce(base, (d) => {
    actions.setLessonText(d, section.id, block.id, date, 'objective', 'Long division', at)
    actions.setLessonStandards(d, section.id, block.id, date, [standard.id], at)
    actions.noteWorkSetHere(d, section.id, block.id, date, assignment.id, at)
  })

  const written = gb.lessons[lessonKey(block.id, date)]
  if (written === undefined) throw new Error('the plan was written')
  // The fixture is only worth sweeping with if the plan really does name all three. If a
  // later change to the fixture or the actions empties any of these, every case below
  // would pass by having nothing to orphan.
  expect(written.standardIds).toContain(standard.id)
  expect(written.assignmentIds).toContain(assignment.id)

  return {
    gb,
    sectionId: section.id,
    blockId: block.id,
    date,
    otherSubjectStandardId: standard.id,
    otherSubjectAssignmentId: assignment.id,
  }
}

// Each deletion, named as the teacher would describe it, as a change to a draft.
const removals: readonly { what: string; run: (d: Gradebook, r: Ready) => void }[] = [
  {
    what: 'deleting the subject whose work the plan names',
    run: (d, r) => {
      const standard = d.standards[r.otherSubjectStandardId]
      if (standard === undefined) throw new Error('the standard is in the document')
      actions.removeSubject(d, standard.subjectId, at)
    },
  },
  {
    what: 'deleting the standard the plan is tagged with',
    run: (d, r) => {
      actions.removeStandard(d, r.otherSubjectStandardId, at)
    },
  },
  {
    what: 'deleting the work the plan sets',
    run: (d, r) => {
      actions.removeAssignment(d, r.otherSubjectAssignmentId, at)
    },
  },
  {
    what: 'deleting the block the plan is written on',
    run: (d, r) => {
      actions.removeBlock(d, r.blockId, at)
    },
  },
  {
    what: 'deleting the class',
    run: (d, r) => {
      actions.removeSection(d, r.sectionId, at)
    },
  },
  {
    what: 'unticking the class that kept a shared block',
    run: (d, r) => {
      // The block is given to a second class, that class writes its own plan on its copy,
      // and then it is unticked again. The plan has to be on the *other* class's row:
      // unticking never removes the row belonging to the class the teacher is in, so a
      // plan left here would not be the one at risk.
      const other = Object.values(d.sections).find((s) => s.id !== r.sectionId)
      if (other === undefined) throw new Error('the fixture has a second class')
      actions.setBlockClasses(d, r.blockId, [other.id], at)
      const copy = Object.values(d.timeBlocks).find(
        (b) => b.sectionId === other.id && b.copyGroupId === d.timeBlocks[r.blockId]?.copyGroupId,
      )
      if (copy === undefined) throw new Error('the second class was given a copy')
      actions.setLessonText(d, other.id, copy.id, r.date, 'objective', 'Their plan', at)
      expect(d.lessons[lessonKey(copy.id, r.date)]).toBeDefined()
      actions.setBlockClasses(d, r.blockId, [], at)
    },
  },
  {
    what: 'skipping the one day a one-off block happens',
    run: (d, r) => {
      // Made one-off first, which is what a sweep holding both kinds hands this path.
      actions.editOccurrence(
        d,
        r.blockId,
        r.date,
        'everyOne',
        { when: { repeats: { kind: 'once' }, from: r.date, except: [] } },
        at,
      )
      const oneOff = Object.values(d.timeBlocks).find((b) => b.when.repeats.kind === 'once')
      if (oneOff === undefined) throw new Error('the block was made one-off')
      actions.dropOccurrence(d, oneOff.id, r.date, 'skipIt', at)
    },
  },
  {
    what: 'ending a block on the day before it began',
    run: (d, r) => {
      const block = d.timeBlocks[r.blockId]
      if (block === undefined) throw new Error('the block is in the document')
      actions.dropOccurrence(d, r.blockId, block.when.from, 'endItHere', at)
    },
  },
  {
    what: 'moving the rest of a block on, over a day that was called off',
    run: (d, r) => {
      // Calling the day off leaves the plan where it is on purpose, so that putting the
      // date back brings it back. The carry then pairs only the dates the new row meets,
      // and an excepted date is not one of them -- so this is the plan the move cannot
      // take with it, and the row it belonged to is about to be deleted.
      actions.dropOccurrence(d, r.blockId, r.date, 'skipIt', at)
      expect(d.lessons[lessonKey(r.blockId, r.date)]).toBeDefined()
      const block = d.timeBlocks[r.blockId]
      if (block === undefined) throw new Error('the block is in the document')
      actions.dropOccurrence(d, r.blockId, block.when.from, 'moveTheRest', at)
    },
  },
  {
    what: 'changing a block from the day it began, over a day that was called off',
    run: (d, r) => {
      actions.dropOccurrence(d, r.blockId, r.date, 'skipIt', at)
      expect(d.lessons[lessonKey(r.blockId, r.date)]).toBeDefined()
      const block = d.timeBlocks[r.blockId]
      if (block === undefined) throw new Error('the block is in the document')
      actions.editOccurrence(
        d,
        r.blockId,
        block.when.from,
        'thisAndTheRest',
        { note: 'Changed from the start' },
        at,
      )
    },
  },
  {
    what: 'taking the last child off a small group',
    run: (d, r) => {
      const block = d.timeBlocks[r.blockId]
      if (block === undefined) throw new Error('the block is in the document')
      const studentId = Object.values(d.enrollments).find(
        (e) => e.sectionId === r.sectionId,
      )?.studentId
      if (studentId === undefined) throw new Error('the class has a child')
      // The block is narrowed to one child, so taking that child off empties it.
      block.audience = { kind: 'theseStudents', studentIds: [studentId] }
      actions.removeStudentFromSection(d, r.sectionId, studentId, at)
    },
  },
]

describe('a removal never leaves a plan naming something that is gone', () => {
  for (const { what, run } of removals) {
    it(`survives ${what}`, () => {
      const ready = aClassWithAPlan()
      const after = produce(ready.gb, (d) => {
        run(d, ready)
      })

      const opened = parseGradebook(after)
      // The message rather than the boolean, so a failure says which reference dangled
      // instead of only that one did.
      expect(opened.isOk() ? '' : opened.error.summary()).toBe('')
    })
  }
})
