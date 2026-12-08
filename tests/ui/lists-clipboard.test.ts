import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { ListId, StudentId } from '@/domain/ids'
import { firstLast } from '@/domain/names'
import type { Gradebook, List, ListInput } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import {
  type ListsModel,
  actions,
  createGradebookStore,
  listAnswer,
  selectListsModel,
} from '@/store'
import {
  blockValues,
  cellText,
  clearPlan,
  fromTsv,
  planFromValues,
  planPaste,
  readCell,
  toTsv,
} from '@/ui/lists/clipboard'
import { single } from '@/ui/grid/selection'

// The sample class keeps four of the seven kinds of column: a set of choices, a yes or no,
// a number, and one naming another child (see fixtures/elementary.ts). Text, date and time
// are not in it, so the three that are missing are added here rather than left uncovered --
// the clipboard has to write and read all seven, and a round trip proven for four of them
// says nothing about the other three.
function setup() {
  const store = createGradebookStore({ repository: createMemoryRepository() })
  store.getState().replace(buildElementaryGradebook())
  return store
}

type Store = ReturnType<typeof setup>

function book(store: Store): Gradebook {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  return gb
}

function sectionId(store: Store) {
  const section = Object.values(book(store).sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  return section.id
}

function model(store: Store): ListsModel {
  return selectListsModel(book(store), sectionId(store))
}

// A column the fixture does not have, so the kinds it leaves out can be exercised.
function addColumn(store: Store, name: string, input: ListInput): ListId {
  let created: ListId | undefined
  store.getState().commit((d, at) => {
    created = actions.addList(d, sectionId(store), name, input, at)
  })
  if (created === undefined) throw new Error('column not added')
  return created
}

function columnNamed(store: Store, name: string): List {
  const list = Object.values(book(store).lists).find((l) => l.name === name)
  if (list === undefined) throw new Error(`no column called ${name}`)
  return list
}

function answerFor(store: Store, listId: ListId, studentId: StudentId) {
  return listAnswer(book(store), listId, studentId)?.value
}

function students(store: Store) {
  return model(store).rows.map((r) => r.student)
}

// Where a column sits in the grid, so a test's idea of a cell is the grid's.
function columnIndex(store: Store, name: string): number {
  const at = model(store).columns.findIndex((l) => l.name === name)
  if (at < 0) throw new Error(`${name} is not in the grid`)
  return at
}

function block(top: number, left: number, bottom: number, right: number) {
  return { anchor: { row: top, col: left }, head: { row: bottom, col: right } }
}

function write(store: Store, listId: ListId, studentId: StudentId, text: string) {
  const read = readCell(book(store), columnById(store, listId), text)
  if ('reason' in read) throw new Error(`fixture text refused: ${read.reason}`)
  store.getState().commit((d, at) => {
    if (read.value === undefined) actions.clearListAnswer(d, listId, studentId, at)
    else actions.setListAnswer(d, listId, studentId, read.value, at)
  })
}

function columnById(store: Store, listId: ListId): List {
  const list = book(store).lists[listId]
  if (list === undefined) throw new Error('no such column')
  return list
}

describe('what one answer puts on the clipboard', () => {
  it('writes nothing at all for a cell with no answer', () => {
    const store = setup()
    expect(cellText(book(store), undefined)).toBe('')
  })

  it('writes a yes or no in the words the app uses', () => {
    const store = setup()
    const slip = columnNamed(store, 'Permission slip')
    const [first] = students(store)
    if (first === undefined) throw new Error('fixture changed')

    write(store, slip.id, first.id, 'Yes')
    expect(cellText(book(store), listAnswer(book(store), slip.id, first.id))).toBe('Yes')
    write(store, slip.id, first.id, 'No')
    expect(cellText(book(store), listAnswer(book(store), slip.id, first.id))).toBe('No')
  })

  it('writes a number without the unit the column carries', () => {
    const store = setup()
    // The star turns column has no unit in the fixture, so one that does is added: the
    // point of the rule is that the unit belongs to the column, and a cell carrying "3
    // points" could not be pasted back as a number.
    const id = addColumn(store, 'Reading minutes', { kind: 'number', unit: 'minutes' })
    const [first] = students(store)
    if (first === undefined) throw new Error('fixture changed')

    write(store, id, first.id, '20')
    expect(cellText(book(store), listAnswer(book(store), id, first.id))).toBe('20')
  })

  it('writes a date and a time in the form it reads back', () => {
    const store = setup()
    const dateId = addColumn(store, 'Form returned', { kind: 'date' })
    const timeId = addColumn(store, 'Bus leaves', { kind: 'time' })
    const [first] = students(store)
    if (first === undefined) throw new Error('fixture changed')

    write(store, dateId, first.id, '2026-09-14')
    write(store, timeId, first.id, '15:20')
    expect(cellText(book(store), listAnswer(book(store), dateId, first.id))).toBe('2026-09-14')
    expect(cellText(book(store), listAnswer(book(store), timeId, first.id))).toBe('15:20')
  })

  // Not commaList, which is what the cell and the grouped view read from. "a, b and c" is
  // for reading; this has to come back as three answers.
  it('joins several answers with a semicolon rather than the reading form', () => {
    const store = setup()
    const id = addColumn(store, 'Clubs', { kind: 'choose', pickMany: true })
    const [first] = students(store)
    if (first === undefined) throw new Error('fixture changed')
    store.getState().commit((d, at) => {
      actions.addListOption(d, id, 'Chess', at)
      actions.addListOption(d, id, 'Choir', at)
      actions.addListOption(d, id, 'Art', at)
    })

    write(store, id, first.id, 'Chess; Choir; Art')
    expect(cellText(book(store), listAnswer(book(store), id, first.id))).toBe('Chess; Choir; Art')
  })
})

describe('reading one pasted cell', () => {
  it('reads an empty cell as emptying the answer rather than refusing it', () => {
    const store = setup()
    const slip = columnNamed(store, 'Permission slip')
    expect(readCell(book(store), slip, '')).toEqual({ value: undefined })
    expect(readCell(book(store), slip, '   ')).toEqual({ value: undefined })
  })

  it('refuses a word where a number belongs rather than writing a silent zero', () => {
    const store = setup()
    const stars = columnNamed(store, 'Star student turns')
    const read = readCell(book(store), stars, 'none')
    expect(read).toHaveProperty('reason')
    if ('reason' in read) expect(read.reason).toContain('takes a number')
  })

  it('refuses anything but the two words a yes-or-no column uses', () => {
    const store = setup()
    const slip = columnNamed(store, 'Permission slip')
    // Case is forgiven, since a spreadsheet is unlikely to agree on capitals.
    expect(readCell(book(store), slip, 'yes')).toEqual({ value: { kind: 'check', checked: true } })
    expect(readCell(book(store), slip, 'TRUE')).toHaveProperty('reason')
  })

  // The decision taken for this: a choice the column does not offer is skipped and said
  // out loud, never created, because one typo in a clipboard would otherwise add a choice
  // to the class for good.
  it('refuses a choice the column does not offer, naming it', () => {
    const store = setup()
    const seating = columnNamed(store, 'Table group')
    const read = readCell(book(store), seating, 'Group 4')
    expect(read).toHaveProperty('reason')
    if ('reason' in read) {
      expect(read.reason).toContain('Group 4')
      expect(read.reason).toContain('Table group')
    }
    // And the column still offers exactly what it did.
    const labels = Object.values(book(store).listOptions)
      .filter((o) => o.listId === seating.id)
      .map((o) => o.label)
    expect(labels).toEqual(['Group 1', 'Group 2', 'Group 3'])
  })

  it('reads a choice the column does offer, whatever the capitals', () => {
    const store = setup()
    const seating = columnNamed(store, 'Table group')
    const read = readCell(book(store), seating, 'group 2')
    expect(read).not.toHaveProperty('reason')
  })

  // A column that takes one answer, handed two. setListAnswer would refuse this silently,
  // so it is caught here or the count would claim a cell it never wrote.
  it('refuses several answers in a column that takes one', () => {
    const store = setup()
    const seating = columnNamed(store, 'Table group')
    const read = readCell(book(store), seating, 'Group 1; Group 2')
    expect(read).toHaveProperty('reason')
    if ('reason' in read) expect(read.reason).toContain('only one answer')
  })

  it('takes several where the column asked for several', () => {
    const store = setup()
    const id = addColumn(store, 'Clubs', { kind: 'choose', pickMany: true })
    store.getState().commit((d, at) => {
      actions.addListOption(d, id, 'Chess', at)
      actions.addListOption(d, id, 'Choir', at)
    })
    const read = readCell(book(store), columnById(store, id), 'Chess; Choir')
    expect(read).not.toHaveProperty('reason')
    if ('value' in read && read.value?.kind === 'choose')
      expect(read.value.optionIds).toHaveLength(2)
  })

  // A label with a comma in it is the reason the separator is a semicolon. Under a comma
  // separator this one answer would arrive as two, and neither would match anything.
  it('keeps a choice whose own label has a comma in it', () => {
    const store = setup()
    const id = addColumn(store, 'Seat', { kind: 'choose', pickMany: false })
    store.getState().commit((d, at) => {
      actions.addListOption(d, id, 'Group 1, window side', at)
    })
    const list = columnById(store, id)
    const read = readCell(book(store), list, 'Group 1, window side')
    expect(read).not.toHaveProperty('reason')
  })

  // Names are the one kind matched strictly, because a name is easy to get slightly wrong
  // and two children can share one.
  it('matches a student name exactly and refuses it written the other way round', () => {
    const store = setup()
    const buddy = columnNamed(store, 'Reading buddy')
    const [, second] = students(store)
    if (second === undefined) throw new Error('fixture changed')
    const asWritten = firstLast(second)

    expect(readCell(book(store), buddy, asWritten)).not.toHaveProperty('reason')
    expect(readCell(book(store), buddy, `${second.lastName}, ${second.firstName}`)).toHaveProperty(
      'reason',
    )
    expect(readCell(book(store), buddy, asWritten.toLowerCase())).toHaveProperty('reason')
  })

  it('reads a date written the way a teacher types one', () => {
    const store = setup()
    const id = addColumn(store, 'Form returned', { kind: 'date' })
    const list = columnById(store, id)

    // Its own ISO output first, which is the round trip that matters most.
    expect(readCell(book(store), list, '2026-09-14')).toEqual({
      value: { kind: 'date', date: '2026-09-14' },
    })
    // And the forgiving forms readWholeDate already understands.
    expect(readCell(book(store), list, '9/14/2026')).toEqual({
      value: { kind: 'date', date: '2026-09-14' },
    })
    expect(readCell(book(store), list, 'Sep 14 2026')).toEqual({
      value: { kind: 'date', date: '2026-09-14' },
    })
    expect(readCell(book(store), list, 'not a date')).toHaveProperty('reason')
  })

  // The case that made the strict form come first: readWholeTime reports no half of the day
  // for a bare "12:30", and composing that as morning would move half past noon to half
  // past midnight.
  it('reads a time on the 24-hour clock without moving it half a day', () => {
    const store = setup()
    const id = addColumn(store, 'Bus leaves', { kind: 'time' })
    const list = columnById(store, id)

    expect(readCell(book(store), list, '15:20')).toEqual({
      value: { kind: 'time', time: '15:20' },
    })
    expect(readCell(book(store), list, '12:30')).toEqual({
      value: { kind: 'time', time: '12:30' },
    })
    expect(readCell(book(store), list, '00:30')).toEqual({
      value: { kind: 'time', time: '00:30' },
    })
    expect(readCell(book(store), list, '9:15pm')).toEqual({
      value: { kind: 'time', time: '21:15' },
    })
    expect(readCell(book(store), list, 'lunchtime')).toHaveProperty('reason')
  })
})

describe('copying a block out and pasting it back', () => {
  it('writes a block as tab-separated rows a spreadsheet can read', () => {
    const store = setup()
    const slip = columnIndex(store, 'Permission slip')
    const [first, second] = students(store)
    if (first === undefined || second === undefined) throw new Error('fixture changed')
    const id = columnNamed(store, 'Permission slip').id
    write(store, id, first.id, 'Yes')
    write(store, id, second.id, 'No')

    expect(toTsv(book(store), model(store), block(0, slip, 1, slip))).toBe('Yes\nNo')
  })

  it('comes back unchanged through the text it wrote', () => {
    const store = setup()
    const seating = columnIndex(store, 'Table group')
    const selection = block(0, seating, 3, seating)
    const before = toTsv(book(store), model(store), selection)

    const plan = planPaste(book(store), model(store), selection, fromTsv(before))
    expect(plan.skipped).toEqual([])
    store.getState().commit((d, at) => {
      for (const w of plan.writes) {
        if (w.value === undefined) actions.clearListAnswer(d, w.listId, w.studentId, at)
        else actions.setListAnswer(d, w.listId, w.studentId, w.value, at)
      }
    })
    expect(toTsv(book(store), model(store), selection)).toBe(before)
  })

  // The gesture the whole feature is for: one answer copied, a column selected, pasted.
  it('fills a whole selected column from a single copied cell', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const seating = columnNamed(store, 'Table group')
    const one = toTsv(book(store), model(store), single({ row: 0, col: seatingCol }))
    expect(one).not.toBe('')

    const target = block(1, seatingCol, 4, seatingCol)
    const plan = planPaste(book(store), model(store), target, fromTsv(one))
    expect(plan.writes).toHaveLength(4)
    expect(plan.skipped).toEqual([])

    const rows = students(store)
    const wanted = answerFor(store, seating.id, rows[0]?.id ?? ('' as StudentId))
    store.getState().commit((d, at) => {
      for (const w of plan.writes) {
        if (w.value === undefined) actions.clearListAnswer(d, w.listId, w.studentId, at)
        else actions.setListAnswer(d, w.listId, w.studentId, w.value, at)
      }
    })
    for (const student of rows.slice(1, 5))
      expect(answerFor(store, seating.id, student.id)).toEqual(wanted)
  })

  it('reports the cells it could not read and still writes the rest', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const plan = planPaste(
      book(store),
      model(store),
      block(0, seatingCol, 2, seatingCol),
      fromTsv('Group 1\nGroup 4\nGroup 2'),
    )
    expect(plan.writes).toHaveLength(2)
    expect(plan.skipped).toHaveLength(1)
    expect(plan.skipped[0]).toContain('Group 4')
  })

  it('writes past nothing: a paste reaching beyond the last student stops there', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const last = model(store).rows.length - 1
    const plan = planPaste(
      book(store),
      model(store),
      single({ row: last, col: seatingCol }),
      fromTsv('Group 1\nGroup 2\nGroup 3'),
    )
    // One cell written and nothing reported, because the rows that fell off the end are not
    // something a teacher can act on.
    expect(plan.writes).toHaveLength(1)
    expect(plan.skipped).toEqual([])
  })
})

describe('putting a copied block back without going through text', () => {
  // What makes copying inside the grid exact: the answer arrives as the same option id it
  // left as, so a renamed choice or two children sharing a name cannot come between them.
  it('carries a choice back by its id rather than its label', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const seating = columnNamed(store, 'Table group')
    const rows = students(store)
    const [first] = rows
    if (first === undefined) throw new Error('fixture changed')

    const held = blockValues(book(store), model(store), single({ row: 0, col: seatingCol }))
    const wanted = answerFor(store, seating.id, first.id)
    expect(wanted).toBeDefined()

    // Rename every choice the column offers. Text would no longer match any of them.
    store.getState().commit((d, at) => {
      for (const option of Object.values(d.listOptions).filter((o) => o.listId === seating.id))
        actions.renameListOption(d, option.id, `Renamed ${option.label}`, at)
    })

    const plan = planFromValues(model(store), block(1, seatingCol, 2, seatingCol), held)
    expect(plan.skipped).toEqual([])
    store.getState().commit((d, at) => {
      for (const w of plan.writes) {
        if (w.value === undefined) actions.clearListAnswer(d, w.listId, w.studentId, at)
        else actions.setListAnswer(d, w.listId, w.studentId, w.value, at)
      }
    })
    for (const student of rows.slice(1, 3))
      expect(answerFor(store, seating.id, student.id)).toEqual(wanted)
  })

  it('refuses a block moved to a column that keeps a different kind of thing', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const starsCol = columnIndex(store, 'Star student turns')
    const held = blockValues(book(store), model(store), single({ row: 0, col: seatingCol }))

    const plan = planFromValues(model(store), single({ row: 0, col: starsCol }), held)
    expect(plan.writes).toEqual([])
    expect(plan.skipped).toHaveLength(1)
  })
})

describe('emptying a block', () => {
  it('writes only the cells that hold something', () => {
    const store = setup()
    const seatingCol = columnIndex(store, 'Table group')
    const seating = columnNamed(store, 'Table group')
    const rows = students(store)

    const answered = rows
      .slice(0, 8)
      .filter((s) => answerFor(store, seating.id, s.id) !== undefined).length
    const writes = clearPlan(book(store), model(store), block(0, seatingCol, 7, seatingCol))
    expect(writes).toHaveLength(answered)
    expect(writes.every((w) => w.value === undefined)).toBe(true)
  })

  it('has nothing to write over a column that was already blank', () => {
    const store = setup()
    const id = addColumn(store, 'Bus leaves', { kind: 'time' })
    const at = columnIndex(store, 'Bus leaves')
    expect(columnById(store, id).name).toBe('Bus leaves')
    expect(clearPlan(book(store), model(store), block(0, at, 5, at))).toEqual([])
  })
})

// A text column can be multiline -- it is edited in a real textarea -- so an answer can
// hold a newline. Sharing the marks grid's reader meant such an answer was read back as
// two rows, and every child below it took the answer above.
describe('an answer that holds a newline, a tab or a quote', () => {
  it('round trips without shifting answers onto other children', () => {
    const store = setup()
    const id = addColumn(store, 'Conference notes', { kind: 'text', multiline: true })
    const at = columnIndex(store, 'Conference notes')
    const [first, second] = students(store)
    if (first === undefined || second === undefined) throw new Error('fixture changed')

    const note = 'Met with mother.\nWill retest Friday.'
    write(store, id, first.id, note)
    write(store, id, second.id, 'Doing fine.')

    const sel = block(0, at, 1, at)
    const cells = fromTsv(toTsv(book(store), model(store), sel))
    // Two cells went out, so two rows come back -- not three.
    expect(cells).toEqual([[note], ['Doing fine.']])
  })

  it('keeps a tab and a quote as the characters they are', () => {
    const store = setup()
    const id = addColumn(store, 'Remarks', { kind: 'text', multiline: true })
    const at = columnIndex(store, 'Remarks')
    const [first] = students(store)
    if (first === undefined) throw new Error('fixture changed')

    const said = 'She said "ready"\tand meant it'
    write(store, id, first.id, said)
    const cells = fromTsv(toTsv(book(store), model(store), block(0, at, 0, at)))
    expect(cells).toEqual([[said]])
  })

  // What a spreadsheet puts on the clipboard for a multi-line cell. Before the reader
  // understood quoting this could not be pasted in at all.
  it('reads a quoted cell the way a spreadsheet writes one', () => {
    expect(fromTsv('"one\ntwo"\tplain')).toEqual([['one\ntwo', 'plain']])
    expect(fromTsv('"say ""hi"""')).toEqual([['say "hi"']])
  })

  // The ordinary cells are the overwhelming majority and must be untouched, including a
  // quote a teacher typed in the middle of an answer.
  it('leaves a cell that needs no quoting exactly as it was', () => {
    expect(toTsvOf('Yes')).toBe('Yes')
    expect(fromTsv('7\t8\n9\t10')).toEqual([
      ['7', '8'],
      ['9', '10'],
    ])
    expect(fromTsv('')).toEqual([])
    expect(fromTsv('a\t\tc')).toEqual([['a', '', 'c']])
    expect(fromTsv('she said "hi"')).toEqual([['she said "hi"']])
  })
})

// One cell's text as toTsv would write it, so the quoting can be checked on its own.
function toTsvOf(text: string): string {
  const store = setup()
  const id = addColumn(store, 'Probe', { kind: 'text', multiline: true })
  const at = columnIndex(store, 'Probe')
  const [first] = students(store)
  if (first === undefined) throw new Error('fixture changed')
  write(store, id, first.id, text)
  return toTsv(book(store), model(store), block(0, at, 0, at))
}
