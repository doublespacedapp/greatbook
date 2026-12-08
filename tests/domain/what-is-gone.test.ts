import { describe, expect, it } from 'vitest'

import { ENTITY_MAPS, type EntityMapName, type Gradebook } from '@/domain/schema'
import { somethingGone } from '@/domain/what-is-gone'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

// Whether a tab the teacher left can still be trusted to be holding names for things that
// exist. Yes unless something was removed, and a mark being cleared is not that.

// The maps whose rows are cells. Said again here on purpose: a map moving into or out of
// this list is a decision, and this is where it has to be made twice.
const cells: readonly EntityMapName[] = ['scores', 'benchmarkResults', 'listEntries', 'lessons']

const rows = (gb: Gradebook, map: EntityMapName): Record<string, unknown> => gb[map]

const withoutFirst = (gb: Gradebook, map: EntityMapName): Gradebook => {
  const [first, ...rest] = Object.entries(rows(gb, map))
  if (first === undefined) throw new Error(`${map} has nothing in it to remove`)
  return { ...gb, [map]: Object.fromEntries(rest) }
}

describe('somethingGone', () => {
  const gb = aGradebookWithSomethingEverywhere()

  it('says no for the same gradebook', () => {
    expect(somethingGone(gb, gb)).toBe(false)
  })

  it('says no when the only change is something added', () => {
    const [id, row] = Object.entries(gb.students)[0] ?? []
    if (id === undefined) throw new Error('no student to copy')
    const more: Gradebook = { ...gb, students: { ...gb.students, another: row } as never }
    expect(somethingGone(gb, more)).toBe(false)
  })

  it('says no when the only change is to a row that is still there', () => {
    const changed: Gradebook = { ...gb, students: { ...gb.students } }
    expect(somethingGone(gb, changed)).toBe(false)
  })

  // Every map, so one added to the gradebook next year is answered for without anybody
  // coming back here: a thing removed says yes, a cell cleared says no.
  it('says yes for a row removed from any map of things, and no for a cell', () => {
    const answered: EntityMapName[] = []
    for (const map of ENTITY_MAPS) {
      expect(somethingGone(gb, withoutFirst(gb, map)), map).toBe(!cells.includes(map))
      answered.push(map)
    }
    expect(answered).toHaveLength(ENTITY_MAPS.length)
  })
})
