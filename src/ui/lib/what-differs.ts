import { grid, storage } from '@/copy'
import {
  type Cell,
  type Question,
  type Side,
  type WhyItMustBeAsked,
  theRowsInThatOrder,
} from '@/domain/bring-together'
import { titleOf } from '@/domain/compute'
import type { EntityMapName, Gradebook, TimeBlock } from '@/domain/schema'

import { formatDate, formatTimeOfDay } from './format'
import { listAnswerText } from './list-format'
import { standardName } from './standard-text'

// Saying, in a teacher's own words, what one difference between two copies is about.
//
// The merge names a difference by the map and the id of the rows it involves, which is the
// right thing for a rule to work in and no use at all to somebody being asked to settle it.
// "scores:elem-stu-03:elem-asg-11 was changed on both computers" is not a question anybody
// can answer. This turns the same thing into "Ada Ng's mark on Quiz 3", and says what each
// copy holds for it, so the choice is made on the work rather than on which computer it
// came from.
//
// Here rather than in the domain because it needs both words and a gradebook to look
// things up in, and the merge is deliberately free of both.

const said = storage.broughtTogether

// A plain noun per map, for the rows that cannot be named: one side removed it and the
// other changed it, so there is nothing left to read a name off.
//
// The words live in @/copy like every other word; the completeness is enforced here, where
// the domain type can be named. A map added to the schema fails to compile until somebody
// has decided what a teacher calls it, which is the same discipline the merge's own tables
// follow -- and the alternative is a difference about a year of contact records that the
// panel describes as "contactRecords".
const noun: Record<EntityMapName, string> = said.thing
// The same rows named as a list, for the sentence about an order.
const listNoun: Record<EntityMapName, string> = said.list

type Naming = {
  // What to call the row in a sentence. Undefined when the row is not in this copy.
  readonly name: (gb: Gradebook, id: string) => string | undefined
  // What this copy holds for it, which is what the two sides are compared by. Defaults to
  // the name, which is right wherever the name is the whole of the row a teacher can see.
  readonly says?: (gb: Gradebook, id: string) => string | undefined
  // The name without the thing it is within, for a row printed under a sentence that has
  // already said what that thing is. A roster read "Ada Lin in Period 3 Math, Ben Carver in
  // Period 3 Math, ..." under a sentence whose subject was the roster in Period 3 Math, and
  // a mark at stake in a child's removal reads as the work rather than as the child again.
  readonly inAList?: (gb: Gradebook, id: string) => string | undefined
}

const childIn = (gb: Gradebook, id: string | undefined): string | undefined => {
  const student = id === undefined ? undefined : gb.students[id]
  return student === undefined ? undefined : `${student.firstName} ${student.lastName}`.trim()
}

const workIn = (gb: Gradebook, id: string | undefined): string | undefined =>
  id === undefined ? undefined : gb.assignments[id]?.title

// What a block is called. The same answer the week and the editor give, through the one
// function that gives it: a block names a subject, an activity, both or neither, and three
// screens working that out separately is three places for it to drift.
const blockTitle = (gb: Gradebook, block: TimeBlock): string =>
  titleOf(gb, block.topic) || noun.timeBlocks

// A mark as the grid writes it, so a teacher reads the same word here as in the cell.
const markIn = (gb: Gradebook, key: string): string | undefined => {
  const score = gb.scores[key]
  if (score === undefined) return undefined
  const late = score.late ? ` ${grid.cellHints.keys.late}` : ''
  if (score.status.kind === 'scored') return `${String(score.status.value)}${late}`
  return score.status.kind === 'missing' ? grid.cellHints.keys.missing : grid.cellHints.keys.excused
}

// One entry per map, and the compiler asks for all of them.
const naming: Record<EntityMapName, Naming> = {
  sections: { name: (gb, id) => gb.sections[id]?.name },
  terms: { name: (gb, id) => gb.terms[id]?.name },
  students: { name: (gb, id) => childIn(gb, id) },
  enrollments: {
    name: (gb, id) => {
      const row = gb.enrollments[id]
      const who = childIn(gb, row?.studentId)
      const where = row === undefined ? undefined : gb.sections[row.sectionId]?.name
      if (who === undefined) return undefined
      return where === undefined ? who : said.childInClass(who, where)
    },
    // Being on the roster is the whole of what an enrollment says, so what changed is
    // whether the child is in the class and how they are marked as being in it.
    says: (gb, id) => gb.enrollments[id]?.status.kind,
    inAList: (gb, id) => childIn(gb, gb.enrollments[id]?.studentId),
  },
  subjects: { name: (gb, id) => gb.subjects[id]?.name },
  standards: {
    name: (gb, id) => {
      const row = gb.standards[id]
      return row === undefined ? undefined : standardName(row)
    },
  },
  frameworks: { name: (gb, id) => gb.frameworks[id]?.name },
  categories: { name: (gb, id) => gb.categories[id]?.name },
  scales: { name: (gb, id) => gb.scales[id]?.name },
  assignments: { name: (gb, id) => workIn(gb, id) },
  scores: {
    name: (gb, id) => {
      const score = gb.scores[id]
      const who = childIn(gb, score?.studentId)
      const what = workIn(gb, score?.assignmentId)
      if (who === undefined || what === undefined) return undefined
      return said.markOn(who, what)
    },
    says: markIn,
    inAList: (gb, id) => workIn(gb, gb.scores[id]?.assignmentId),
  },
  benchmarks: { name: (gb, id) => gb.benchmarks[id]?.name },
  benchmarkWindows: {
    name: (gb, id) => gb.benchmarkWindows[id]?.label,
  },
  benchmarkResults: {
    name: (gb, id) => {
      const row = gb.benchmarkResults[id]
      const who = childIn(gb, row?.studentId)
      const when = row === undefined ? undefined : gb.benchmarkWindows[row.windowId]?.label
      if (who === undefined || when === undefined) return undefined
      return said.benchmarkFor(who, when)
    },
    says: (gb, id) => {
      const row = gb.benchmarkResults[id]
      return row === undefined ? undefined : String(row.score)
    },
  },
  behaviors: { name: (gb, id) => gb.behaviors[id]?.name },
  antecedents: { name: (gb, id) => gb.antecedents[id]?.name },
  consequences: { name: (gb, id) => gb.consequences[id]?.name },
  behaviorRecords: {
    name: (gb, id) => {
      const row = gb.behaviorRecords[id]
      const who = childIn(gb, row?.studentId)
      return who === undefined || row === undefined ? undefined : said.behaviorOn(who, row.date)
    },
  },
  contactMethods: {
    name: (gb, id) => gb.contactMethods[id]?.name,
  },
  rotations: { name: (gb, id) => gb.rotations[id]?.name },
  pullouts: { name: (gb, id) => gb.pullouts[id]?.name },
  adults: { name: (gb, id) => gb.adults[id]?.name },
  serviceMinutes: {
    name: (gb, id) => {
      const row = gb.serviceMinutes[id]
      const who = childIn(gb, row?.studentId)
      const service = row === undefined ? undefined : gb.pullouts[row.pulloutId]?.name
      return who === undefined || service === undefined ? undefined : said.minutesFor(who, service)
    },
    // The number is the whole of the row, so what changed is the number.
    says: (gb, id) => {
      const minutes = gb.serviceMinutes[id]?.minutesPerWeek
      return minutes === undefined ? undefined : String(minutes)
    },
    inAList: (gb, id) => childIn(gb, gb.serviceMinutes[id]?.studentId),
  },
  timeBlocks: {
    name: (gb, id) => {
      const row = gb.timeBlocks[id]
      if (row === undefined) return undefined
      return said.blockAt(blockTitle(gb, row), formatTimeOfDay(row.start))
    },
  },
  listCategories: { name: (gb, id) => gb.listCategories[id]?.name },
  lists: { name: (gb, id) => gb.lists[id]?.name },
  listOptions: { name: (gb, id) => gb.listOptions[id]?.label },
  listEntries: {
    name: (gb, id) => {
      const row = gb.listEntries[id]
      const who = childIn(gb, row?.studentId)
      const list = row === undefined ? undefined : gb.lists[row.listId]?.name
      return who === undefined || list === undefined ? undefined : said.listAnswerFor(who, list)
    },
    // The answer is the whole of the row a teacher can see, so what changed is the answer
    // -- written by the one function that writes an answer anywhere, so this question and
    // the cell it is about cannot come to say it differently.
    says: (gb, id) => {
      const row = gb.listEntries[id]
      return row === undefined ? undefined : listAnswerText(gb, row.value)
    },
    inAList: (gb, id) => childIn(gb, gb.listEntries[id]?.studentId),
  },
  dayPlans: {
    name: (gb, id) => {
      const row = gb.dayPlans[id]
      return row === undefined ? undefined : said.dayOn(formatDate(row.date, true))
    },
    // Which shape the day was given is the whole of what a day plan says, so that is what
    // the two copies are compared by: one computer marked it no school and the other gave
    // it its own blocks.
    says: (gb, id) => gb.dayPlans[id]?.shape.kind,
  },
  lessons: {
    name: (gb, id) => {
      const row = gb.lessons[id]
      if (row === undefined) return undefined
      const block = gb.timeBlocks[row.timeBlockId]
      if (block === undefined) return undefined
      return said.lessonOn(titleOf(gb, block.topic), formatDate(row.date, true))
    },
    // What the lesson is for, which is the line a teacher wrote first and the one they
    // will recognize. The activities are not read here: two copies of a plan differ in
    // whichever box was edited, and a sentence that tried to show both would be a paragraph
    // in a row of a table.
    says: (gb, id) => gb.lessons[id]?.objective,
  },
  contactRecords: {
    name: (gb, id) => {
      const row = gb.contactRecords[id]
      const who = childIn(gb, row?.studentId)
      return who === undefined || row === undefined ? undefined : said.contactOn(who, row.date)
    },
  },
  reports: { name: (gb, id) => gb.reports[id]?.name },
  reportCards: {
    name: (gb, id) => {
      const row = gb.reportCards[id]
      const who = childIn(gb, row?.studentId)
      const which = row === undefined ? undefined : gb.reports[row.reportId]?.name
      if (who === undefined) return undefined
      return which === undefined ? noun.reportCards : said.reportCardFor(who, which)
    },
  },
  commentTemplates: {
    name: (gb, id) => gb.commentTemplates[id]?.text,
  },
}

// What one row is called, read from whichever copy still has it.
//
// Both, because a difference is often about a row one of them no longer holds: a child
// removed on the other computer has no name there to read, and the copy that still has her
// is the one that can say who the question is about.
export function nameOfCell(cell: Cell, here: Gradebook, there: Gradebook): string {
  const how = naming[cell.map]
  return how.name(here, cell.id) ?? how.name(there, cell.id) ?? noun[cell.map]
}

// The same, without the thing the sentence above it has already named.
function shortNameOfCell(cell: Cell, here: Gradebook, there: Gradebook): string {
  const how = naming[cell.map]
  return (
    how.inAList?.(here, cell.id) ?? how.inAList?.(there, cell.id) ?? nameOfCell(cell, here, there)
  )
}

// What one copy holds for a row, or nothing where it does not have it at all.
export function whatOneCopySays(cell: Cell, gb: Gradebook): string | undefined {
  const how = naming[cell.map]
  return (how.says ?? how.name)(gb, cell.id)
}

export type WhatTheyHold = {
  readonly cell: Cell
  readonly name: string
  readonly here: string | undefined
  readonly there: string | undefined
}

// A list in the order one copy has it, as far as a line will hold.
//
// Not read off the rows one at a time, because the difference is the order and nothing
// else: every row in it reads the same on both sides, so comparing them row by row finds
// nothing to show and the panel offered a choice between two things it had not named.
const inOrder = (
  because: Extract<WhyItMustBeAsked, { kind: 'theOrderOf' }>,
  gb: Gradebook,
  other: Gradebook,
): string | undefined => {
  const named = theRowsInThatOrder(because, gb).map((cell) => {
    const how = naming[cell.map]
    return how.inAList?.(gb, cell.id) ?? nameOfCell(cell, gb, other)
  })
  if (named.length === 0) return undefined
  // Enough to see which way round they are, which is all the question is about; a roster
  // of twenty-eight printed twice would be a wall rather than a comparison.
  return named.length > 5 ? `${named.slice(0, 5).join(', ')}…` : named.join(', ')
}

// The list to show under a difference: each row it governs, and what each copy says.
//
// A difference about an order governs a whole list and a removal governs everything that
// leaned on it, so this is a list rather than one line. Rows that read the same on both
// sides are left out: they are along for the ride, and printing a dozen identical pairs
// would bury the one line that differs.
export function whatEachCopyHolds(
  question: Question,
  here: Gradebook,
  there: Gradebook,
): readonly WhatTheyHold[] {
  const because = question.because
  // An order, which is one comparison over the whole list rather than one per row.
  if (because.kind === 'theOrderOf') {
    return [
      {
        cell: { map: because.map, id: because.within ?? '' },
        // Nameless, because the sentence above has just named the list: a column reading
        // "the roster" beside "The order of the roster in Period 3 Math" is the same words
        // again, and it takes the width the two orders need to be read side by side.
        name: '',
        here: inOrder(because, here, there),
        there: inOrder(because, there, here),
      },
    ]
  }
  // A value the gradebook keeps about itself, which is in no row at all -- so without this
  // the panel asked a teacher to choose between two names without showing either.
  if (because.kind === 'aThingAboutTheGradebook') {
    const value = (gb: Gradebook): string | undefined =>
      because.field === 'name'
        ? gb.meta.name
        : because.field === 'schoolYear'
          ? gb.schoolYear
          : gb.teachingShape
    return [{ cell: { map: 'sections', id: '' }, name: '', here: value(here), there: value(there) }]
  }
  // Named, because the sentence about a removal names the child and these rows are her
  // work: a column reading "9" against "Not there" left a teacher with a number and no way
  // to tell what it was a mark on.
  //
  // A removal shows what is at stake and not the whole cascade.
  //
  // The rows a question about a removal governs are the removed row and everything that
  // goes with it, which for a child taken off a roster is her, her place on it, and every
  // mark she already had -- seven lines that all read "not there", of which six are the
  // removal doing exactly what it is meant to. The one thing a teacher is deciding about is
  // the work entered here since, which is what the merge lists separately.
  const shown = because.kind === 'removedButLeanedOn' ? because.by : question.cells
  const rows = shown
    .map((cell) => ({
      cell,
      name: shortNameOfCell(cell, here, there),
      here: whatOneCopySays(cell, here),
      there: whatOneCopySays(cell, there),
    }))
    .filter((row) => row.here !== row.there)
  // The one row a sentence has already named needs no name of its own, and then the two
  // values stand alone under the two headings. Every other row keeps its name.
  const sentenceNamesIt =
    because.kind !== 'removedButLeanedOn' && because.kind !== 'madeOnBothComputers'
  if (rows.length === 1 && sentenceNamesIt) {
    const only = rows[0]
    if (only !== undefined) return [{ ...only, name: '' }]
  }
  return rows
}

// The sentence that says what the difference is.
//
// One per reason, and the compiler asks for all of them: a reason without words is a panel
// that puts a teacher in front of a choice it cannot explain.
export function whyItMustBeAsked(
  because: WhyItMustBeAsked,
  here: Gradebook,
  there: Gradebook,
): string {
  const named = (map: EntityMapName, id: string) => nameOfCell({ map, id }, here, there)
  switch (because.kind) {
    case 'changedOnBoth':
      return said.changedOnBoth(named(because.map, because.id))
    case 'changedHereRemovedThere':
      return said.changedHereRemovedThere(named(because.map, because.id))
    case 'removedHereChangedThere':
      return said.removedHereChangedThere(named(because.map, because.id))
    case 'theOrderOf': {
      const within = because.within === undefined ? undefined : here.sections[because.within]?.name
      const list = listNoun[because.map]
      return said.theOrderOf(within === undefined ? list : said.listInClass(list, within))
    }
    case 'removedButLeanedOn':
      return said.removedButLeanedOn(named(because.map, because.id), because.by.length)
    case 'madeOnBothComputers':
      return said.madeOnBothComputers(named(because.map, because.here))
    case 'aThingAboutTheGradebook':
      return said.aThingAboutTheGradebook(
        because.field === 'name'
          ? said.theName
          : because.field === 'schoolYear'
            ? said.theSchoolYear
            : said.theWayOfTeaching,
      )
    case 'doNotAgreeWithEachOther': {
      // Named, where the merge could say what it is. "No longer agrees with something that
      // came from the other computer" leaves a teacher to guess at the other half of a pair
      // the app is holding in its hand.
      const other = because.with[0]
      return said.doNotAgreeWithEachOther(
        named(because.map, because.id),
        other === undefined ? undefined : nameOfCell(other, here, there),
      )
    }
    default: {
      const never: never = because
      throw new Error(`Unhandled reason ${String(never)}`)
    }
  }
}

// What pressing one of the two buttons means, which is not the same sentence in both
// directions and is never "here" or "there" on its own.
export function answerSaid(side: Side): string {
  return side === 'here' ? said.keepHere : said.useThere
}

// Everything one difference needs in order to be shown, worked out once.
export type DifferenceShown = {
  readonly key: string
  readonly sentence: string
  readonly rows: ReturnType<typeof whatEachCopyHolds>
  readonly answers: readonly Side[]
}

export function differenceShown(
  question: Question,
  here: Gradebook,
  there: Gradebook,
): DifferenceShown {
  return {
    key: question.key,
    sentence: whyItMustBeAsked(question.because, here, there),
    rows: whatEachCopyHolds(question, here, there),
    answers: question.answers,
  }
}
