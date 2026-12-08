import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { listEntryKey, newId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import { type Gradebook, type List, type ListValue, answerFits } from '@/domain/schema'

// The rules a class's own columns hold themselves to.
//
// Written against the elementary fixture, which carries four columns, because that is the
// document every screenshot and every other test reads: a case only true of a gradebook
// invented here is a case the app never meets.
//
// What is proved here is the document's own rules. The actions that write an answer are in
// tests/store/lists.test.ts, and what a teacher sees is in tests/ui.

const gb = buildElementaryGradebook()

const listNamed = (name: string): List => {
  const found = Object.values(gb.lists).find((l) => l.name === name)
  if (found === undefined) throw new Error(`the fixture has no ${name} list`)
  return found
}

const tableGroup = listNamed('Table group')
const slip = listNamed('Permission slip')
const buddy = listNamed('Reading buddy')
const students = Object.values(gb.students)
const groups = Object.values(gb.listOptions).filter((o) => o.listId === tableGroup.id)

// A document with one answer replaced, for the checks that are about a single row.
function withAnswer(list: List, studentIndex: number, value: ListValue): Gradebook {
  const student = students[studentIndex]
  if (student === undefined) throw new Error('the fixture has fewer students than that')
  const key = listEntryKey(list.id, student.id)
  return {
    ...gb,
    listEntries: {
      ...gb.listEntries,
      [key]: { key, listId: list.id, studentId: student.id, value, setAt: gb.meta.createdAt },
    },
  }
}

const problems = (doc: unknown): string[] => {
  const parsed = parseGradebook(doc)
  return parsed.isErr() ? parsed.error.issues.map((i) => i.message) : []
}

describe('the sample class carries columns worth reading', () => {
  it('opens, with four kinds between them', () => {
    expect(parseGradebook(gb).isOk()).toBe(true)
    const kinds = Object.values(gb.lists).map((l) => l.input.kind)
    expect(new Set(kinds)).toEqual(new Set(['choose', 'check', 'number', 'student']))
  })

  // A column every student has answered is the case that never catches anything, so the
  // fixture leaves gaps on purpose and this is what holds it to that.
  it('leaves some students unanswered, the ordinary state of a new column', () => {
    const answered = Object.values(gb.listEntries).filter((e) => e.listId === tableGroup.id)
    expect(answered.length).toBeGreaterThan(0)
    expect(answered.length).toBeLessThan(students.length)
  })
})

describe('an answer has to fit the column it is filed under', () => {
  it('refuses a kind the column does not take', () => {
    // A date in a column that takes a yes or no. Not debris from any deletion: no screen
    // could draw this row, which is why it is refused where a dangling choice is not.
    const doc = withAnswer(slip, 0, { kind: 'date', date: '2026-10-16' } as ListValue)
    expect(problems(doc)).toContain('List "Permission slip" has an answer of the wrong kind')
  })

  it('refuses two choices where the column allows one', () => {
    const both = groups.slice(0, 2).map((o) => o.id)
    expect(both).toHaveLength(2)
    const doc = withAnswer(tableGroup, 0, { kind: 'choose', optionIds: both })
    expect(problems(doc)).toContain('List "Table group" allows one answer and has more')
  })

  it('allows two once the column says several may be held', () => {
    const both = groups.slice(0, 2).map((o) => o.id)
    const doc = withAnswer(tableGroup, 0, { kind: 'choose', optionIds: both })
    const several: Gradebook = {
      ...doc,
      lists: {
        ...doc.lists,
        [tableGroup.id]: { ...tableGroup, input: { kind: 'choose', pickMany: true } },
      },
    }
    expect(problems(several)).toEqual([])
  })

  it('refuses a choice belonging to another column', () => {
    // Set up a second column with its own choice, then file that choice under the first.
    const otherId = newId.list('other')
    const otherOptionId = newId.listOption('other-opt')
    const doc = withAnswer(tableGroup, 0, { kind: 'choose', optionIds: [otherOptionId] })
    const crossed: Gradebook = {
      ...doc,
      lists: {
        ...doc.lists,
        [otherId]: { ...tableGroup, id: otherId, name: 'Another column', sortOrder: 99 },
      },
      listOptions: {
        ...doc.listOptions,
        [otherOptionId]: { id: otherOptionId, listId: otherId, label: 'Elsewhere', sortOrder: 0 },
      },
    }
    expect(problems(crossed)).toContain(
      'List "Table group" has an answer naming another list\'s choice',
    )
  })

  // The counterpart of the rule above, and the one that keeps a merge from producing a file
  // that will not open: removing a choice is refused while a student holds it, so the only
  // way to arrive here is two computers disagreeing, and the answer is to draw nothing
  // rather than to refuse the document.
  it('says nothing about a choice that has gone altogether', () => {
    const first = groups[0]
    if (first === undefined) throw new Error('the fixture has table groups')
    const withoutIt: Gradebook = {
      ...gb,
      listOptions: Object.fromEntries(
        Object.entries(gb.listOptions).filter(([id]) => id !== first.id),
      ),
    }
    expect(problems(withoutIt)).toEqual([])
  })

  it('refuses a named student the gradebook does not have', () => {
    const doc = withAnswer(buddy, 0, { kind: 'student', studentIds: [newId.student('ghost')] })
    expect(problems(doc)).toContain('List answer refers to an unknown student')
  })

  it('allows a buddy answer naming nobody, which is what a child leaving leaves behind', () => {
    expect(problems(withAnswer(buddy, 0, { kind: 'student', studentIds: [] }))).toEqual([])
  })
})

describe('an answer is filed under its column and its student', () => {
  it('refuses a key that does not say what the row says', () => {
    const student = students[0]
    const other = students[1]
    if (student === undefined || other === undefined) throw new Error('two students')
    const key = listEntryKey(tableGroup.id, student.id)
    const doc: Gradebook = {
      ...gb,
      listEntries: {
        ...gb.listEntries,
        [key]: {
          key,
          listId: tableGroup.id,
          // The row says one child and the key says another.
          studentId: other.id,
          value: { kind: 'choose', optionIds: [] },
          setAt: gb.meta.createdAt,
        },
      },
    }
    expect(problems(doc)).toContain('List answer key does not match its list and student')
  })

  it('names the column first, so one column of answers sorts together', () => {
    const student = students[0]
    if (student === undefined) throw new Error('a student')
    expect(listEntryKey(tableGroup.id, student.id)).toBe(`${tableGroup.id}:${student.id}`)
  })
})

// answerFits is the one place the pairing rule lives, so it is checked directly as well as
// through the document: the action that writes an answer reads it too, and a rule proved
// only through parsing would not be proved for that caller.
describe('answerFits', () => {
  it('pairs each kind with its own answer and nothing else', () => {
    expect(answerFits({ kind: 'check' }, { kind: 'check', checked: true })).toBe(true)
    expect(answerFits({ kind: 'check' }, { kind: 'number', amount: 1 })).toBe(false)
    expect(answerFits({ kind: 'number' }, { kind: 'number', amount: 1 })).toBe(true)
    expect(answerFits({ kind: 'text', multiline: false }, { kind: 'text', text: 'a' })).toBe(true)
    expect(answerFits({ kind: 'date' }, { kind: 'date', date: '2026-10-16' } as never)).toBe(true)
  })

  it('counts the answers against what the column allows', () => {
    const two = [newId.listOption('a'), newId.listOption('b')]
    expect(
      answerFits({ kind: 'choose', pickMany: false }, { kind: 'choose', optionIds: two }),
    ).toBe(false)
    expect(answerFits({ kind: 'choose', pickMany: true }, { kind: 'choose', optionIds: two })).toBe(
      true,
    )
    const pair = [newId.student('a'), newId.student('b')]
    expect(
      answerFits({ kind: 'student', pickMany: false }, { kind: 'student', studentIds: pair }),
    ).toBe(false)
    expect(
      answerFits({ kind: 'student', pickMany: true }, { kind: 'student', studentIds: pair }),
    ).toBe(true)
  })

  // An empty answer fits a column that allows one, which is what makes a child leaving the
  // roster survivable: withoutTheId can only ever leave the row shorter.
  it('accepts an empty answer whether or not several may be held', () => {
    expect(answerFits({ kind: 'choose', pickMany: false }, { kind: 'choose', optionIds: [] })).toBe(
      true,
    )
    expect(
      answerFits({ kind: 'student', pickMany: false }, { kind: 'student', studentIds: [] }),
    ).toBe(true)
  })
})
