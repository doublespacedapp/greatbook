import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { type Selection } from '@/ui/grid/selection'
import { useFittedSelection } from '@/ui/grid/shared/use-fitted-selection'

// A block that outlives the grid it was made in.
//
// The two grids that hold a block fit it to the grid while they draw. That is right for
// what is on the screen and not enough on its own: fitting only the drawing leaves the
// held block pointing at rows that are not there, so narrowing the grid and widening it
// again springs the block back to the size it had before -- and a delete after that takes
// cells nobody reselected.
//
// Driven through the hook rather than through a grid, because what is being tested is
// which of the two the grid remembers, and a grid can only be asked what it drew.
function harness(initial: Selection) {
  return renderHook(
    ({ rows, columns }: { rows: number; columns: number }) => {
      const [held, setHeld] = useState<Selection | null>(initial)
      const fitted = useFittedSelection(held, setHeld, rows, columns)
      return { held, fitted, setHeld }
    },
    { initialProps: { rows: 30, columns: 10 } },
  )
}

const block: Selection = { anchor: { row: 0, col: 0 }, head: { row: 29, col: 0 } }

describe('a block in a grid that changes shape', () => {
  it('is left alone while the grid still holds it', () => {
    // What makes the rest worth anything: an unchanged grid must not rewrite the block,
    // or the check below would pass for a hook that simply replaced it every render.
    const { result } = harness(block)

    expect(result.current.fitted).toEqual(block)
    expect(result.current.held).toEqual(block)
  })

  it('is pulled inside a grid that narrowed', () => {
    const { result, rerender } = harness(block)

    rerender({ rows: 10, columns: 10 })

    expect(result.current.fitted?.head).toEqual({ row: 9, col: 0 })
  })

  it('stays pulled in when the grid grows back', () => {
    // The regression. A hook that fitted only what it returned would hand back rows 0 to
    // 29 again here, because the block it kept never changed.
    const { result, rerender } = harness(block)

    rerender({ rows: 10, columns: 10 })
    rerender({ rows: 30, columns: 10 })

    expect(result.current.fitted?.head).toEqual({ row: 9, col: 0 })
    expect(result.current.held?.head).toEqual({ row: 9, col: 0 })
  })

  it('lets go of a block in a grid with nothing left in it', () => {
    const { result, rerender } = harness(block)

    rerender({ rows: 0, columns: 0 })

    expect(result.current.fitted).toBeNull()
    expect(result.current.held).toBeNull()
  })

  it('takes a new block whole', () => {
    // Fitting must not fight the grid setting one: a block made after the shape changed
    // is about the shape it is now.
    const { result, rerender } = harness(block)
    rerender({ rows: 10, columns: 10 })

    const made: Selection = { anchor: { row: 2, col: 1 }, head: { row: 5, col: 3 } }
    act(() => {
      result.current.setHeld(made)
    })

    expect(result.current.fitted).toEqual(made)
  })
})
