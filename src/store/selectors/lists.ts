import type { ListId, ListOptionId, SectionId, StudentId } from '@/domain/ids'
import { listEntryKey } from '@/domain/ids'
import type { Gradebook, List, ListCategory, ListEntry, ListOption } from '@/domain/schema'

import { type RosterRow, selectRoster } from './index'
import { memoizeByGradebook } from './memo'

// What the Lists tab reads, memoized by gradebook version.
//
// The cache is the point, the same as it is for the schedule: the grid asks for one answer
// per student per column, so a class of twenty-four with four columns is ninety-six reads
// on every render, and each unmemoized one would walk the whole answers map.

// The columns a class keeps, in the order the teacher dragged them into.
export const selectLists = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): List[] =>
  Object.values(gb.lists)
    .filter((l) => l.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// What a class files its columns under, in the teacher's order, each with how many columns
// are filed under it.
//
// The count rides along for selectContactMethods' reason: the panel shows it on every row
// and uses it to decide whether the row can go, so asking for it separately would be a
// second walk of the columns per row.
export const selectListCategories = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { category: ListCategory; used: number }[] =>
    Object.values(gb.listCategories)
      .filter((c) => c.sectionId === sectionId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((category) => ({
        category,
        used: Object.values(gb.lists).filter((l) => l.categoryId === category.id).length,
      })),
)

// The choices one column offers, in order. Asked for by column rather than by class,
// because that is the list the editor draws and the order the teacher arranges.
export const selectListOptions = memoizeByGradebook((gb: Gradebook, listId: ListId): ListOption[] =>
  Object.values(gb.listOptions)
    .filter((o) => o.listId === listId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// One answer, or nothing where the teacher has not looked.
//
// A plain lookup rather than a memoized one: the key is known from the two ids the caller
// already holds, so there is nothing to compute and nothing a cache would save. That is the
// same reason the compound key exists -- see ListEntryKey.
export function listAnswer(
  gb: Gradebook,
  listId: ListId,
  studentId: StudentId,
): ListEntry | undefined {
  return gb.listEntries[listEntryKey(listId, studentId)]
}

// Everything the grid draws: the students down the side and the columns across the top.
//
// One selector rather than two reads, so the grid takes a single memoized object and its
// rows keep their identity between renders -- the shape selectGridModel already has for the
// marks grid.
export type ListsModel = { rows: RosterRow[]; columns: List[] }

export const selectListsModel = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): ListsModel => ({
    // Active students only, the way the marks grid does it: a child who has left is not
    // somebody a teacher is still arranging seating for.
    rows: selectRoster(gb, sectionId).filter((r) => r.enrollment.status.kind === 'active'),
    columns: selectLists(gb, sectionId),
  }),
)

// One column's students gathered under the answer they hold, which is what the grouped view
// draws and the reason it exists: dragging a name from Group 1 to Group 2 is the gesture a
// teacher doing seating actually wants.
//
// "Not set" is a group of its own rather than an omission, so a teacher can see who they
// have not placed and drag out of it. It comes last, because it is the pile left over.
export type ListGroup = {
  // What this group is. A yes-or-no column has no choices in listOptions, so its two halves
  // are named here rather than left for each caller to work out -- and `unanswered` is a
  // group in its own right rather than an absence, which is what lets the view show who has
  // not been placed and let a name be dragged out of it.
  readonly kind: 'option' | 'yes' | 'no' | 'unanswered'
  // The choice this group is, for the 'option' kind and nothing else.
  readonly option: ListOption | undefined
  readonly students: readonly RosterRow[]
}

export const selectListGroups = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, listId: ListId): readonly ListGroup[] => {
    const list = gb.lists[listId]
    const roster = selectListsModel(gb, sectionId).rows
    if (list === undefined) return []

    // A yes-or-no column groups into two, which are not rows in listOptions -- so the
    // grouped view asks for them and gets them, rather than each caller knowing that a
    // check has no choices.
    if (list.input.kind === 'check') {
      const held = (want: boolean) =>
        roster.filter((r) => {
          const value = listAnswer(gb, listId, r.student.id)?.value
          return value?.kind === 'check' && value.checked === want
        })
      return [
        { kind: 'yes', option: undefined, students: held(true) },
        { kind: 'no', option: undefined, students: held(false) },
        { kind: 'unanswered', option: undefined, students: unanswered(gb, listId, roster) },
      ]
    }

    const groups: ListGroup[] = selectListOptions(gb, listId).map((option) => ({
      kind: 'option',
      option,
      students: roster.filter((r) => {
        const value = listAnswer(gb, listId, r.student.id)?.value
        return value?.kind === 'choose' && value.optionIds.includes(option.id)
      }),
    }))
    return [
      ...groups,
      { kind: 'unanswered', option: undefined, students: unanswered(gb, listId, roster) },
    ]
  },
)

// Every student and their answer, for the columns that cannot be grouped.
//
// A number, a date, a time or another child's name is different for nearly every student, so
// gathering those into groups would draw one group per child. They are read as a row each
// instead -- and this is the selector for that, because the grouped one is not: for a column
// with no choices it returns a single "unanswered" group, so a view built on it showed only
// the students who had *not* been answered for and silently left out everyone who had.
//
// Ordered by the answer where the kind has an order, which is most of why a teacher opens
// this view: a date column read soonest-first is the paperwork calendar, and a number column
// read low-first is who is next in the rotation. A column of text has no order worth
// imposing, so it stays in roster order.
export type ListRow = { readonly row: RosterRow; readonly entry: ListEntry | undefined }

export const selectListRows = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, listId: ListId): readonly ListRow[] => {
    const rows = selectListsModel(gb, sectionId).rows.map((row) => ({
      row,
      entry: listAnswer(gb, listId, row.student.id),
    }))
    const kind = gb.lists[listId]?.input.kind
    if (kind !== 'number' && kind !== 'date' && kind !== 'time') return rows

    // Answered first, in order, then the ones nobody has filled in. A blank sorting in
    // among the figures would put "not yet" between two real answers.
    return [...rows].sort((a, b) => {
      if (a.entry === undefined || b.entry === undefined)
        return (a.entry === undefined ? 1 : 0) - (b.entry === undefined ? 1 : 0)
      return compareAnswers(a.entry.value, b.entry.value)
    })
  },
)

function compareAnswers(a: ListEntry['value'], b: ListEntry['value']): number {
  if (a.kind === 'number' && b.kind === 'number') return a.amount - b.amount
  // A calendar date is YYYY-MM-DD and a clock time is HH:MM, so both sort as text -- which
  // is the whole reason those two are stored the way they are.
  if (a.kind === 'date' && b.kind === 'date') return a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  if (a.kind === 'time' && b.kind === 'time') return a.time < b.time ? -1 : a.time > b.time ? 1 : 0
  return 0
}

// The students with no answer at all, which is different from an answer holding nothing: a
// buddy column whose named child left says the teacher looked, and the grouped view should
// not quietly file that under the ones they have not.
function unanswered(
  gb: Gradebook,
  listId: ListId,
  roster: readonly RosterRow[],
): readonly RosterRow[] {
  return roster.filter((r) => listAnswer(gb, listId, r.student.id) === undefined)
}

// How many students hold one choice, for the count that stops it being removed.
//
// Memoized where the action's own optionUseCount is not, because the panel asks it once per
// choice on every render while the action asks it once, at the moment of removing.
export const selectOptionUseCount = memoizeByGradebook(
  (gb: Gradebook, optionId: ListOptionId): number =>
    Object.values(gb.listEntries).filter(
      (e) => e.value.kind === 'choose' && e.value.optionIds.includes(optionId),
    ).length,
)

// How many answers one column holds, for the sentence that says what changing its kind
// would clear, and for the count beside a column in Setup.
export const selectListAnswerCount = memoizeByGradebook(
  (gb: Gradebook, listId: ListId): number =>
    Object.values(gb.listEntries).filter((e) => e.listId === listId).length,
)
