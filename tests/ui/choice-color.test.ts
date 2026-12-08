import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook, List, ListEntry } from '@/domain/schema'
import { choiceFill, showsDots } from '@/ui/lists/choice-color'

// Which cells wear their answer's color, and which say it with dots.
//
// The rule follows the column rather than the answer, and that is the whole point of
// testing it apart from a render: a pick-several column whose cells mostly hold one answer
// would otherwise tint most of them and leave the rest, and nothing in a screenshot of the
// sample class would show it, because the sample has no pick-several column.

const gb: Gradebook = buildElementaryGradebook()

function listNamed(name: string): List {
  const found = Object.values(gb.lists).find((l) => l.name === name)
  if (found === undefined) throw new Error(`no column called ${name}`)
  return found
}

function answerOn(list: List): ListEntry {
  const found = Object.values(gb.listEntries).find((e) => e.listId === list.id)
  if (found === undefined) throw new Error(`no answer on ${list.name}`)
  return found
}

describe('the color a cell wears', () => {
  it('tints a one-answer choice with the choice’s own color', () => {
    const seating = listNamed('Table group')
    const entry = answerOn(seating)
    const fill = choiceFill(gb, seating, entry)

    // The stored color, at the strength the other two grids shade a cell with.
    const [only] = entry.value.kind === 'choose' ? entry.value.optionIds : []
    const color = only === undefined ? undefined : gb.listOptions[only]?.color
    expect(color).toBeDefined()
    expect(fill).toBe(`color-mix(in srgb, ${String(color)} 30%, transparent)`)
  })

  it('leaves a cell alone where nothing has been answered', () => {
    expect(choiceFill(gb, listNamed('Table group'), undefined)).toBeUndefined()
  })

  it('leaves alone the kinds that have no color of their own', () => {
    for (const name of ['Permission slip', 'Star student turns', 'Reading buddy']) {
      const list = listNamed(name)
      expect(choiceFill(gb, list, answerOn(list))).toBeUndefined()
      expect(showsDots(list)).toBe(false)
    }
  })

  // The case the sample class cannot show, and the reason the rule reads the column.
  it('gives a pick-several column dots rather than a background', () => {
    const seating = listNamed('Table group')
    const pickSeveral: List = { ...seating, input: { kind: 'choose', pickMany: true } }

    expect(showsDots(pickSeveral)).toBe(true)
    // Even for a child who happens to have picked exactly one.
    expect(choiceFill(gb, pickSeveral, answerOn(seating))).toBeUndefined()
  })

  it('does not tint a cell holding more than one answer', () => {
    const seating = listNamed('Table group')
    const entry = answerOn(seating)
    if (entry.value.kind !== 'choose') throw new Error('that column takes choices')
    const two: ListEntry = {
      ...entry,
      value: { kind: 'choose', optionIds: [...entry.value.optionIds, ...entry.value.optionIds] },
    }

    expect(choiceFill(gb, seating, two)).toBeUndefined()
  })

  it('says nothing for a choice whose color was cleared', () => {
    const seating = listNamed('Table group')
    const entry = answerOn(seating)
    if (entry.value.kind !== 'choose') throw new Error('that column takes choices')
    const [only] = entry.value.optionIds
    if (only === undefined) throw new Error('no choice on that answer')
    const uncolored: Gradebook = {
      ...gb,
      listOptions: {
        ...gb.listOptions,
        [only]: { ...gb.listOptions[only], color: undefined } as (typeof gb.listOptions)[string],
      },
    }

    expect(choiceFill(uncolored, seating, entry)).toBeUndefined()
  })
})
