import { describe, expect, it } from 'vitest'

import {
  all,
  bounds,
  cells,
  clampSelection,
  contains,
  height,
  isSingle,
  single,
  width,
} from '@/ui/grid/selection'

describe('grid selection', () => {
  it('normalizes a block dragged up and to the left', () => {
    const dragged = { anchor: { row: 4, col: 6 }, head: { row: 1, col: 2 } }
    expect(bounds(dragged)).toEqual({ top: 1, left: 2, bottom: 4, right: 6 })
    expect(height(dragged)).toBe(4)
    expect(width(dragged)).toBe(5)
  })

  it('reads a block row by row, which is the order the clipboard uses', () => {
    const s = { anchor: { row: 1, col: 1 }, head: { row: 2, col: 2 } }
    expect(cells(s)).toEqual([
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ])
  })

  it('is a single cell until it is extended', () => {
    expect(isSingle(single({ row: 3, col: 3 }))).toBe(true)
    expect(cells(single({ row: 3, col: 3 }))).toEqual([{ row: 3, col: 3 }])
    expect(isSingle({ anchor: { row: 3, col: 3 }, head: { row: 3, col: 4 } })).toBe(false)
  })

  it('knows which cells are inside it whichever way it was dragged', () => {
    const up = { anchor: { row: 4, col: 4 }, head: { row: 2, col: 2 } }
    expect(contains(up, 3, 3)).toBe(true)
    expect(contains(up, 2, 4)).toBe(true)
    expect(contains(up, 1, 3)).toBe(false)
    expect(contains(up, 3, 5)).toBe(false)
  })

  it('comes back inside a grid that shrank under it', () => {
    const s = { anchor: { row: 9, col: 9 }, head: { row: 2, col: 1 } }
    expect(clampSelection(s, 4, 3)).toEqual({
      anchor: { row: 3, col: 2 },
      head: { row: 2, col: 1 },
    })
  })

  it('has nothing to select when the grid is empty', () => {
    const s = single({ row: 0, col: 0 })
    expect(clampSelection(s, 0, 3)).toBeNull()
    expect(clampSelection(s, 4, 0)).toBeNull()
    expect(all(0, 0)).toBeNull()
  })

  it('selects everything anchored at the first cell', () => {
    expect(all(3, 2)).toEqual({ anchor: { row: 0, col: 0 }, head: { row: 2, col: 1 } })
  })
})
