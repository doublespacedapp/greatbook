import { useCallback, useState } from 'react'

import type { GridSpan } from './grid-geometry'

// Where the ring is and how the arrow keys move it: the part every grid in the app had
// written out for itself, five times, in the same shape and with the same clamp.
//
// The grid is one tab stop and the arrows move inside it. That is the standard grid
// pattern, and adopting it everywhere is what windowing forced: behaviors and contacts
// gave every cell its own tab stop, which over a year was 4,800 of them to tab past, and
// a ring held by DOM focus disappears the moment its cell scrolls out of the window. The
// ring is state now, and the frame brings it back into view -- see VirtualGrid's `focus`.
//
// What this does not decide: what Enter does, what a printable character does, whether
// there is a selection behind the ring. Those differ between the grids because what a
// cell holds differs -- a score can be typed, a day cannot -- so they are the caller's.

export type CursorKeys = {
  focus: GridSpan | null
  setFocus: (at: GridSpan | null) => void
  // For the scroller. Handles the arrows and nothing else; anything it does not handle is
  // passed to `rest`, so a grid that types into cells or opens a panel says so there and
  // keeps this one meaning of an arrow key.
  onKeyDown: (e: React.KeyboardEvent) => void
}

// The keys this hook answers by itself. Named because arriving in an untouched grid has
// to tell them apart from every other key: these are satisfied by the ring appearing,
// and the rest are not.
const NAVIGATION = new Set(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'])

export function useGridCursor({
  rows,
  columns,
  rest,
}: {
  rows: number
  columns: number
  // Everything this does not handle, with the ring as it stands. Returning true means the
  // key was used, which is what stops the browser seeing it.
  rest?: (e: React.KeyboardEvent, at: GridSpan) => boolean
}): CursorKeys {
  const [focus, setFocus] = useState<GridSpan | null>(null)

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (rows === 0 || columns === 0) return
      // The first key pressed in an untouched grid puts the ring on the first cell rather
      // than moving a ring that is not there yet.
      const at = focus ?? { row: 0, col: 0 }
      const arriving = focus === null
      if (arriving) setFocus(at)
      // An arrow in an untouched grid has done its work by planting the ring: there is
      // nowhere to move from yet. Anything else has not -- it still has to reach the grid
      // below, because every cell used to be its own tab stop and typing a digit straight
      // after tabbing in started the edit with that digit in it. Returning here instead
      // swallowed the first character a teacher typed.
      if (arriving && NAVIGATION.has(e.key)) {
        e.preventDefault()
        return
      }
      const move = (row: number, col: number) => {
        e.preventDefault()
        setFocus(within({ row, col }, rows, columns))
      }
      switch (e.key) {
        case 'ArrowDown':
          move(at.row + 1, at.col)
          return
        case 'ArrowUp':
          move(at.row - 1, at.col)
          return
        case 'ArrowRight':
          move(at.row, at.col + 1)
          return
        case 'ArrowLeft':
          move(at.row, at.col - 1)
          return
        // The ends of the row and of the grid, which every spreadsheet has and none of
        // these grids had. Cheap to offer once here; a year of columns is a long way to
        // travel one arrow at a time.
        case 'Home':
          move(e.ctrlKey || e.metaKey ? 0 : at.row, 0)
          return
        case 'End':
          move(e.ctrlKey || e.metaKey ? rows - 1 : at.row, columns - 1)
          return
        default:
          break
      }
      if (rest?.(e, at) === true) e.preventDefault()
    },
    [focus, rows, columns, rest],
  )

  return { focus, setFocus, onKeyDown }
}

// Pull a position back inside the grid. Every grid clamped with the same pair of
// Math.min/Math.max against length - 1; this is that, once.
export function within(at: GridSpan, rows: number, columns: number): GridSpan {
  return {
    row: Math.max(0, Math.min(rows - 1, at.row)),
    col: Math.max(0, Math.min(columns - 1, at.col)),
  }
}
