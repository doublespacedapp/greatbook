import type { Dispatch, SetStateAction } from 'react'

import { type Selection, clampSelection } from '../selection'

// The block, pulled back inside a grid that changed shape under it -- a filter that
// narrowed the columns, a student who left the roster -- and kept that way.
//
// Two grids hold a block and both need this, so it is written once. What it has to get
// right is that fitting is not only for drawing. A grid that fits while it draws and
// leaves the held block alone shows the right thing and remembers the wrong one: narrow
// the grid with a filter, clear the filter, and the block springs back to the size it had
// before, so a delete after that takes cells nobody reselected.
//
// Adjusted while rendering rather than in an effect. An effect means a render with the
// old block followed by a second with the new, and every read in between -- a key, a
// paste -- sees a block pointing at cells that are not there. Setting state during a
// render of the same component is the supported way to say "this state no longer suits
// what it was derived against": React throws the render away and runs it again before
// anything reaches the screen, so there is no such moment and nothing stale is painted.
//
// It is guarded by an equality check, so the ordinary render -- the one where the grid
// did not change shape -- sets nothing and loops nowhere.
export function useFittedSelection(
  held: Selection | null,
  setHeld: Dispatch<SetStateAction<Selection | null>>,
  rows: number,
  columns: number,
): Selection | null {
  const fitted = held === null ? null : clampSelection(held, rows, columns)
  if (held !== null && !same(held, fitted)) setHeld(fitted)
  return fitted
}

function same(a: Selection, b: Selection | null): boolean {
  return (
    b !== null &&
    a.anchor.row === b.anchor.row &&
    a.anchor.col === b.anchor.col &&
    a.head.row === b.head.row &&
    a.head.col === b.head.col
  )
}
