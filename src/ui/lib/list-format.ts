import { commaList, lists as words } from '@/copy'
import { firstLast } from '@/domain/names'
import type { Gradebook, List, ListEntry, ListValue } from '@/domain/schema'

import { formatDate, formatTimeOfDay } from './format'

// What a column's kind is called, for the grid's headings and for the clipboard's sentence
// about a block that will not fit a column.
//
// The two flags make two of the words, which is the one place the flags are user-visible:
// "Choose one" and "Choose several" are what a teacher chose between, so anything saying
// what a column takes has to say back the one they picked rather than the case underneath
// both.
//
// Exhaustive over the input, so a kind added to ListInput fails to compile here until it
// has been given a word.
export function listKindWord(list: List): keyof typeof words.kind {
  switch (list.input.kind) {
    case 'check':
      return 'check'
    case 'choose':
      return list.input.pickMany ? 'chooseSeveral' : 'chooseOne'
    case 'number':
      return 'number'
    case 'text':
      return 'text'
    case 'date':
      return 'date'
    case 'time':
      return 'time'
    case 'student':
      return list.input.pickMany ? 'severalStudents' : 'student'
    default: {
      const never: never = list.input
      throw new Error(`Unhandled column ${String(never)}`)
    }
  }
}

// What one answer says, in one place.
//
// The same discipline `titleOf` keeps for a block, and for the reason the comment there
// gives: the cell, the grouped view, the merge panel and any later summary all have to
// write an answer the same way, and four of them working it out separately is four places
// for it to drift. A teacher who reads "Yes" in a cell and "true" in a question about two
// copies is reading about two different things.
//
// Exhaustive over the answer, so a kind added to ListValue fails to compile here until it
// has been given words.
export function listAnswerText(gb: Gradebook, value: ListValue): string {
  switch (value.kind) {
    case 'check':
      return value.checked ? words.checked : words.unchecked
    case 'choose': {
      // Named through the option rows rather than off the answer, which is the whole point
      // of storing ids: a renamed choice reads as its new name everywhere at once. A choice
      // the column no longer has is left out rather than drawn as a gap, because the only
      // way to hold one is a merge, and an answer that named three groups should not read
      // as two commas.
      const labels = value.optionIds
        .map((id) => gb.listOptions[id]?.label)
        .filter((label): label is string => label !== undefined)
      return labels.length === 0 ? words.notSet : commaList(labels)
    }
    case 'number':
      return String(value.amount)
    case 'text':
      return value.text
    case 'date':
      return formatDate(value.date)
    case 'time':
      return formatTimeOfDay(value.time)
    case 'student': {
      const names = value.studentIds
        .map((id) => {
          const student = gb.students[id]
          return student === undefined ? undefined : firstLast(student)
        })
        .filter((name): name is string => name !== undefined)
      return names.length === 0 ? words.notSet : commaList(names)
    }
    default: {
      const never: never = value
      throw new Error(`Unhandled answer ${String(never)}`)
    }
  }
}

// A number is drawn with its unit where the column carries one, which the answer cannot
// know on its own. Separate from listAnswerText because the merge panel compares answers
// and wants the bare figure, where a cell wants "3 points".
export function listAnswerWithUnit(gb: Gradebook, entry: ListEntry): string {
  const text = listAnswerText(gb, entry.value)
  if (entry.value.kind !== 'number') return text
  const input = gb.lists[entry.listId]?.input
  if (input?.kind !== 'number' || input.unit === undefined) return text
  return `${text} ${input.unit}`
}
