import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { type ListId, listEntryKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook, List } from '@/domain/schema'
import { actions } from '@/store'
import {
  listAnswer,
  selectListGroups,
  selectListOptions,
  selectLists,
  selectListRows,
  selectListsModel,
  selectOptionUseCount,
} from '@/store/selectors'

// The store's side of a class's own columns: the actions, and whether the cache caches.
//
// The document's rules are held in tests/domain/lists.test.ts. What is worth proving here
// is the two things that file cannot see -- that a removal reaches everything it has to, and
// that the memo actually memoizes, since the grid asks for one answer per student per column
// and an unmemoized read would walk the whole answers map each time.

const at = instant('2026-11-01T00:00:00.000Z')

const base = buildElementaryGradebook()
const section = Object.values(base.sections)[0]
if (section === undefined) throw new Error('the elementary fixture has changed shape')

const listNamed = (gb: Gradebook, name: string): List => {
  const found = Object.values(gb.lists).find((l) => l.name === name)
  if (found === undefined) throw new Error(`the fixture has no ${name} list`)
  return found
}

const students = Object.values(base.students)
const first = students[0]
const second = students[1]
if (first === undefined || second === undefined) throw new Error('two students')

const valid = (gb: Gradebook) => {
  const parsed = parseGradebook(gb)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return true
}

describe('writing an answer', () => {
  it('refuses one that does not fit the column', () => {
    const slip = listNamed(base, 'Permission slip')
    let took: boolean | undefined
    const after = produce(base, (d) => {
      took = actions.setListAnswer(d, slip.id, first.id, { kind: 'number', amount: 3 }, at)
    })
    expect(took).toBe(false)
    // Refused rather than written and then complained about: nothing else writes an answer,
    // so the document never holds one of the wrong shape through the app.
    expect(after.listEntries[listEntryKey(slip.id, first.id)]?.value.kind).toBe('check')
  })

  it('stamps the moment it was written', () => {
    const slip = listNamed(base, 'Permission slip')
    const after = produce(base, (d) => {
      actions.setListAnswer(d, slip.id, first.id, { kind: 'check', checked: false }, at)
    })
    expect(after.listEntries[listEntryKey(slip.id, first.id)]?.setAt).toBe(at)
  })

  // Clearing is not answering with nothing, and the difference is the whole reason a check
  // stores a real yes or no rather than existing or not.
  it('clears a cell by taking the row out, not by emptying it', () => {
    const slip = listNamed(base, 'Permission slip')
    const after = produce(base, (d) => {
      actions.clearListAnswer(d, slip.id, first.id, at)
    })
    expect(listAnswer(after, slip.id, first.id)).toBeUndefined()
  })
})

describe('changing what kind of answer a column takes', () => {
  it('clears the answers, and says how many first', () => {
    const slip = listNamed(base, 'Permission slip')
    const before = actions.answersOnList(base, slip.id)
    expect(before).toBeGreaterThan(0)

    const after = produce(base, (d) => {
      actions.setListInput(d, slip.id, { kind: 'number' }, at)
    })
    expect(actions.answersOnList(after, slip.id)).toBe(0)
    valid(after)
  })

  // The payoff for pickMany being a flag rather than a case of the union: a teacher who
  // decides two clubs are allowed does not lose what they had entered.
  it('keeps every answer when only pickMany changes', () => {
    const group = listNamed(base, 'Table group')
    const before = actions.answersOnList(base, group.id)
    const after = produce(base, (d) => {
      actions.setListInput(d, group.id, { kind: 'choose', pickMany: true }, at)
    })
    expect(actions.answersOnList(after, group.id)).toBe(before)
  })

  // Narrowing back to one leaves answers that hold two, which the document would refuse --
  // so it is worth knowing this is not a path the app can take a teacher down. The editor
  // clears on a kind change, and pickMany is the same kind.
  it('keeps the choices, so switching away and back loses nothing', () => {
    const group = listNamed(base, 'Table group')
    const howMany = selectListOptions(base, group.id).length
    const after = produce(base, (d) => {
      actions.setListInput(d, group.id, { kind: 'number' }, at)
    })
    expect(selectListOptions(after, group.id)).toHaveLength(howMany)
  })
})

describe('removing things', () => {
  it('refuses to remove a choice a student holds, and says how many', () => {
    const group = listNamed(base, 'Table group')
    const option = selectListOptions(base, group.id)[0]
    if (option === undefined) throw new Error('the fixture has table groups')
    expect(selectOptionUseCount(base, option.id)).toBeGreaterThan(0)

    let took: boolean | undefined
    const after = produce(base, (d) => {
      took = actions.removeListOption(d, option.id, at)
    })
    expect(took).toBe(false)
    expect(after.listOptions[option.id]).toBeDefined()
  })

  it('removes one nobody holds', () => {
    const group = listNamed(base, 'Table group')
    const spare = produce(base, (d) => {
      actions.addListOption(d, group.id, 'Group 4', at)
    })
    const added = selectListOptions(spare, group.id).find((o) => o.label === 'Group 4')
    if (added === undefined) throw new Error('the choice was added')

    const after = produce(spare, (d) => {
      expect(actions.removeListOption(d, added.id, at)).toBe(true)
    })
    expect(after.listOptions[added.id]).toBeUndefined()
  })

  it('takes a column with its choices and its answers', () => {
    const group = listNamed(base, 'Table group')
    const after = produce(base, (d) => {
      actions.removeList(d, group.id, at)
    })
    expect(after.lists[group.id]).toBeUndefined()
    expect(selectListOptions(after, group.id)).toHaveLength(0)
    expect(Object.values(after.listEntries).filter((e) => e.listId === group.id)).toHaveLength(0)
    valid(after)
  })

  // The case that made the integrity check bite during implementation, and the reason the
  // cascade has two halves: a child leaving takes their own answers, and is struck out of
  // everybody else's rather than taking those rows too.
  it('takes a leaving child answers and strikes them out of the ones that name them', () => {
    const buddy = listNamed(base, 'Reading buddy')
    const pair = Object.values(base.listEntries).find(
      (e) => e.listId === buddy.id && e.value.kind === 'student' && e.value.studentIds.length > 0,
    )
    if (pair?.value.kind !== 'student') throw new Error('a buddy pair')
    const named = pair.value.studentIds[0]
    if (named === undefined) throw new Error('a named buddy')

    const after = produce(base, (d) => {
      actions.removeStudentFromSection(d, section.id, named, at)
    })

    // Their own answers are gone.
    expect(listAnswer(after, buddy.id, named)).toBeUndefined()
    // The answer that named them is still there, holding nobody.
    const left = listAnswer(after, buddy.id, pair.studentId)
    expect(left).toBeDefined()
    expect(left?.value).toEqual({ kind: 'student', studentIds: [] })
    // And the document still opens, which is the thing that was actually at stake.
    valid(after)
  })

  it('takes a class columns with it, and leaves the other class its own', () => {
    // Scoped to the class rather than to the whole document on purpose: the sample
    // gradebook has a second class with columns of its own, and the point of these being
    // per-class is that removing one room leaves the other's alone.
    const otherSection = Object.values(base.sections).find((s) => s.id !== section.id)
    if (otherSection === undefined) throw new Error('the fixture has a second class')
    const otherBefore = selectLists(base, otherSection.id).length
    expect(otherBefore).toBeGreaterThan(0)

    const gone = selectLists(base, section.id).map((l) => l.id)
    const after = produce(base, (d) => {
      actions.removeSection(d, section.id, at)
    })

    expect(selectLists(after, section.id)).toHaveLength(0)
    for (const id of gone) {
      expect(selectListOptions(after, id)).toHaveLength(0)
      expect(Object.values(after.listEntries).filter((e) => e.listId === id)).toHaveLength(0)
    }
    expect(selectLists(after, otherSection.id)).toHaveLength(otherBefore)
    valid(after)
  })
})

describe('duplicating a column', () => {
  it('copies the choices under new ids and repoints the answers onto them', () => {
    const group = listNamed(base, 'Table group')
    let copyId: ListId | undefined
    const after = produce(base, (d) => {
      copyId = actions.duplicateList(d, group.id, { withAnswers: true }, at)
    })
    if (copyId === undefined) throw new Error('the copy was made')

    const copies = selectListOptions(after, copyId)
    expect(copies).toHaveLength(selectListOptions(base, group.id).length)
    // New ids, or the two columns would share choices and an answer would name another
    // column's choice, which the gradebook refuses.
    for (const copy of copies) expect(after.listOptions[copy.id]?.listId).toBe(copyId)
    for (const original of selectListOptions(base, group.id))
      expect(copies.some((c) => c.id === original.id)).toBe(false)

    // Every answer came across, pointing at a choice that belongs to the copy.
    const answers = Object.values(after.listEntries).filter((e) => e.listId === copyId)
    expect(answers).toHaveLength(actions.answersOnList(base, group.id))
    for (const answer of answers) {
      if (answer.value.kind !== 'choose') continue
      for (const id of answer.value.optionIds) expect(after.listOptions[id]?.listId).toBe(copyId)
    }
    valid(after)
  })

  it('can copy the column without the answers', () => {
    const group = listNamed(base, 'Table group')
    let copyId: ListId | undefined
    const after = produce(base, (d) => {
      copyId = actions.duplicateList(d, group.id, { withAnswers: false }, at)
    })
    if (copyId === undefined) throw new Error('the copy was made')
    expect(Object.values(after.listEntries).filter((e) => e.listId === copyId)).toHaveLength(0)
    expect(selectListOptions(after, copyId).length).toBeGreaterThan(0)
  })

  it('names the copy so the two can be told apart', () => {
    const group = listNamed(base, 'Table group')
    let copyId: ListId | undefined
    const after = produce(base, (d) => {
      copyId = actions.duplicateList(d, group.id, { withAnswers: false }, at)
    })
    if (copyId === undefined) throw new Error('the copy was made')
    expect(after.lists[copyId]?.name).toBe('Table group 2')
  })
})

describe('naming a column', () => {
  it('refuses a rename onto a name the class already has', () => {
    const group = listNamed(base, 'Table group')
    let took: boolean | undefined
    const after = produce(base, (d) => {
      took = actions.renameList(d, group.id, 'Permission slip', at)
    })
    expect(took).toBe(false)
    expect(after.lists[group.id]?.name).toBe('Table group')
  })

  // The create-in-place path: naming a column from inside the tab must not end up beside
  // the one the class already has.
  it('finds a column the class already has rather than adding a second', () => {
    const group = listNamed(base, 'Table group')
    let id: ListId | undefined
    produce(base, (d) => {
      id = actions.findOrCreateList(d, section.id, 'table groups', { kind: 'check' }, at)
    })
    expect(id).toBe(group.id)
  })
})

describe('the grouped view', () => {
  it('gathers each choice with the students holding it, and the rest last', () => {
    const group = listNamed(base, 'Table group')
    const groups = selectListGroups(base, section.id, group.id)
    const last = groups[groups.length - 1]
    expect(last?.kind).toBe('unanswered')
    expect(last?.students.length).toBeGreaterThan(0)
    // Every student appears exactly once across the groups, which is what makes dragging a
    // name between them a move rather than a copy.
    const seen = groups.flatMap((g) => g.students.map((r) => r.student.id))
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen).toHaveLength(selectListsModel(base, section.id).rows.length)
  })

  // The bug this exists for: a column with no choices produces a single "unanswered" group,
  // so a view that flattened the groups showed the students nobody had filled in and left
  // out everyone who had an answer -- the opposite of what the view is for. The whole class
  // appears here, answered or not.
  it('gives every student a row for a column that cannot be grouped', () => {
    const turns = listNamed(base, 'Star student turns')
    const rows = selectListRows(base, section.id, turns.id)
    expect(rows).toHaveLength(selectListsModel(base, section.id).rows.length)
    expect(rows.filter((r) => r.entry !== undefined).length).toBeGreaterThan(0)
    expect(rows.filter((r) => r.entry === undefined).length).toBeGreaterThan(0)
  })

  it('puts the answered first and in order, for a kind that has one', () => {
    const turns = listNamed(base, 'Star student turns')
    const rows = selectListRows(base, section.id, turns.id)
    const amounts = rows
      .map((r) => (r.entry?.value.kind === 'number' ? r.entry.value.amount : undefined))
      .filter((n): n is number => n !== undefined)
    expect([...amounts]).toEqual([...amounts].sort((a, b) => a - b))
    // And every blank sits after every figure, rather than between two of them.
    const firstBlank = rows.findIndex((r) => r.entry === undefined)
    expect(rows.slice(firstBlank).every((r) => r.entry === undefined)).toBe(true)
  })

  it('leaves a column with no natural order in roster order', () => {
    const buddy = listNamed(base, 'Reading buddy')
    const rows = selectListRows(base, section.id, buddy.id)
    expect(rows.map((r) => r.row.student.id)).toEqual(
      selectListsModel(base, section.id).rows.map((r) => r.student.id),
    )
  })

  it('splits a yes-or-no column into yes, no and not asked', () => {
    const slip = listNamed(base, 'Permission slip')
    const groups = selectListGroups(base, section.id, slip.id)
    expect(groups.map((g) => g.kind)).toEqual(['yes', 'no', 'unanswered'])
    for (const g of groups) expect(g.students.length).toBeGreaterThan(0)
  })
})

describe('the cache', () => {
  it('gives the same answer object until the gradebook changes', () => {
    expect(selectListsModel(base, section.id)).toBe(selectListsModel(base, section.id))
    const group = listNamed(base, 'Table group')
    expect(selectListGroups(base, section.id, group.id)).toBe(
      selectListGroups(base, section.id, group.id),
    )
  })

  it('gives a fresh one after any change, even an unrelated one', () => {
    const before = selectListsModel(base, section.id)
    const after = produce(base, (d) => {
      d.meta.updatedAt = at
    })
    expect(selectListsModel(after, section.id)).not.toBe(before)
  })
})

// What a class files its columns under.
//
// The rules the panel leans on but cannot prove: that a near-duplicate name is refused, that
// a category in use will not go, and that a column removed leaves its category standing.
describe('filing a column under a category', () => {
  const room12 = Object.values(base.sections).find((s) => s.id !== section.id)
  if (room12 === undefined) throw new Error('the elementary fixture has two classes')

  const categoryNamed = (gb: Gradebook, name: string) => {
    const found = Object.values(gb.listCategories).find((c) => c.name === name)
    if (found === undefined) throw new Error(`the fixture has no ${name} category`)
    return found
  }

  it('trims the name and refuses an empty one', () => {
    let made: string | undefined
    const after = produce(base, (d) => {
      made = actions.addListCategory(d, section.id, '  Field trips  ', at)
    })
    expect(made).toBeDefined()
    expect(made === undefined ? undefined : after.listCategories[made]?.name).toBe('Field trips')

    let empty: string | undefined
    produce(base, (d) => {
      empty = actions.addListCategory(d, section.id, '   ', at)
    })
    expect(empty).toBeUndefined()
  })

  it('refuses a name the class already has, however it is capitalized', () => {
    let made: string | undefined
    const after = produce(base, (d) => {
      made = actions.addListCategory(d, section.id, 'seating charts', at)
    })
    expect(made).toBeUndefined()
    expect(
      Object.values(after.listCategories).filter((c) => c.sectionId === section.id),
    ).toHaveLength(2)
  })

  it('lets another class keep a category of the same name', () => {
    let made: string | undefined
    produce(base, (d) => {
      made = actions.addListCategory(d, room12.id, 'Seating charts', at)
    })
    expect(made).toBeDefined()
  })

  it('finds the one it has rather than making a second', () => {
    const existing = categoryNamed(base, 'Seating charts')
    let found: string | undefined
    const after = produce(base, (d) => {
      found = actions.findOrCreateListCategory(d, section.id, 'seating chart', at)
    })
    expect(found).toBe(existing.id)
    expect(Object.keys(after.listCategories)).toHaveLength(Object.keys(base.listCategories).length)
  })

  it('refuses a rename onto a name the class already has', () => {
    const paperwork = categoryNamed(base, 'Paperwork')
    let took: boolean | undefined
    const after = produce(base, (d) => {
      took = actions.renameListCategory(d, paperwork.id, 'Seating charts', at)
    })
    expect(took).toBe(false)
    expect(after.listCategories[paperwork.id]?.name).toBe('Paperwork')
  })

  it('files a column, and clears it again', () => {
    const turns = listNamed(base, 'Star student turns')
    const paperwork = categoryNamed(base, 'Paperwork')

    const filed = produce(base, (d) => {
      actions.setListCategory(d, turns.id, paperwork.id, at)
    })
    expect(filed.lists[turns.id]?.categoryId).toBe(paperwork.id)
    expect(valid(filed)).toBe(true)

    const cleared = produce(filed, (d) => {
      actions.setListCategory(d, turns.id, undefined, at)
    })
    expect(cleared.lists[turns.id]?.categoryId).toBeUndefined()
  })

  it('ignores a category the gradebook does not have, or one from another class', () => {
    const turns = listNamed(base, 'Star student turns')
    let elsewhere: string | undefined
    const seeded = produce(base, (d) => {
      elsewhere = actions.addListCategory(d, room12.id, 'Another room', at)
    })
    if (elsewhere === undefined) throw new Error('the other class took a category')

    const foreign = produce(seeded, (d) => {
      actions.setListCategory(d, turns.id, elsewhere as never, at)
    })
    expect(foreign.lists[turns.id]?.categoryId).toBeUndefined()

    const missing = produce(base, (d) => {
      actions.setListCategory(d, turns.id, 'no-such-category' as never, at)
    })
    expect(missing.lists[turns.id]?.categoryId).toBeUndefined()
  })

  it('refuses to remove one a column is filed under, and allows it once freed', () => {
    const seating = categoryNamed(base, 'Seating charts')
    const tableGroup = listNamed(base, 'Table group')

    let held: boolean | undefined
    const stillThere = produce(base, (d) => {
      held = actions.removeListCategory(d, seating.id, at)
    })
    expect(held).toBe(false)
    expect(stillThere.listCategories[seating.id]).toBeDefined()

    const freed = produce(base, (d) => {
      actions.setListCategory(d, tableGroup.id, undefined, at)
    })
    let took: boolean | undefined
    const gone = produce(freed, (d) => {
      took = actions.removeListCategory(d, seating.id, at)
    })
    expect(took).toBe(true)
    expect(gone.listCategories[seating.id]).toBeUndefined()
  })

  // The negative that stops a cascade being added here by accident later: a category is not
  // a part of the column, it is a word the class keeps.
  it('leaves the category standing when the column it held goes', () => {
    const tableGroup = listNamed(base, 'Table group')
    const seating = categoryNamed(base, 'Seating charts')
    const after = produce(base, (d) => {
      actions.removeList(d, tableGroup.id, at)
    })
    expect(after.listCategories[seating.id]).toBeDefined()
    expect(valid(after)).toBe(true)
  })

  it('writes the order the teacher dragged them into', () => {
    const seating = categoryNamed(base, 'Seating charts')
    const paperwork = categoryNamed(base, 'Paperwork')
    const after = produce(base, (d) => {
      actions.reorderListCategories(d, section.id, [paperwork.id, seating.id], at)
    })
    expect(after.listCategories[paperwork.id]?.sortOrder).toBe(0)
    expect(after.listCategories[seating.id]?.sortOrder).toBe(1)
  })

  it('takes the categories with the class they belong to', () => {
    const after = produce(base, (d) => {
      actions.removeListsForSection(d, section.id)
    })
    expect(Object.values(after.listCategories).filter((c) => c.sectionId === section.id)).toEqual(
      [],
    )
  })
})
