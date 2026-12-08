// A block of cells in the grid, held as the two corners a teacher actually moved.
//
// anchor is where the selection started and stays put; head is the end that moves and is
// the one cell that carries the focus ring. Keeping them as they were pressed rather than
// as a normalized rectangle is what lets shift+arrow shrink a selection back through its
// anchor the way a spreadsheet does: with only a rectangle, extending up from the top
// edge and extending down from the bottom edge are the same move and one of them has to
// guess.

export type Cursor = { row: number; col: number }
export type Selection = { anchor: Cursor; head: Cursor }
export type Bounds = { top: number; left: number; bottom: number; right: number }

export function single(at: Cursor): Selection {
  return { anchor: at, head: at }
}

export function bounds(s: Selection): Bounds {
  return {
    top: Math.min(s.anchor.row, s.head.row),
    bottom: Math.max(s.anchor.row, s.head.row),
    left: Math.min(s.anchor.col, s.head.col),
    right: Math.max(s.anchor.col, s.head.col),
  }
}

export function isSingle(s: Selection): boolean {
  return s.anchor.row === s.head.row && s.anchor.col === s.head.col
}

export function contains(s: Selection, row: number, col: number): boolean {
  const b = bounds(s)
  return row >= b.top && row <= b.bottom && col >= b.left && col <= b.right
}

export function height(s: Selection): number {
  const b = bounds(s)
  return b.bottom - b.top + 1
}

export function width(s: Selection): number {
  const b = bounds(s)
  return b.right - b.left + 1
}

// Every cell in the block, row-major, which is the order the clipboard reads and writes
// in and so the order everything that walks a selection uses.
export function cells(s: Selection): Cursor[] {
  const b = bounds(s)
  const out: Cursor[] = []
  for (let row = b.top; row <= b.bottom; row++)
    for (let col = b.left; col <= b.right; col++) out.push({ row, col })
  return out
}

// Pull a selection back inside a grid that has changed shape under it, which happens when
// a filter narrows the columns or a student leaves the roster. Null when there is nothing
// left to select.
export function clampSelection(s: Selection, rows: number, cols: number): Selection | null {
  if (rows === 0 || cols === 0) return null
  const fit = (c: Cursor): Cursor => ({
    row: Math.max(0, Math.min(rows - 1, c.row)),
    col: Math.max(0, Math.min(cols - 1, c.col)),
  })
  return { anchor: fit(s.anchor), head: fit(s.head) }
}

// The whole grid, anchored at the first cell so a following shift+arrow shrinks from the
// far corner rather than jumping.
export function all(rows: number, cols: number): Selection | null {
  if (rows === 0 || cols === 0) return null
  return { anchor: { row: 0, col: 0 }, head: { row: rows - 1, col: cols - 1 } }
}
