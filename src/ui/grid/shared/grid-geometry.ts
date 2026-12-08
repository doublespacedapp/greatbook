// How big a grid's parts are, and where its sticky columns sit.
//
// Its own file rather than part of virtual-grid.tsx, because a file that exports both a
// component and the helpers beside it cannot be hot-reloaded as either.
//
// Plain numbers rather than rem, which is the call the grades grid's geometry already
// made and wrote down: a windowed grid works out where a row lands in pixels, so its
// sizes have to be pixels too. They are sized for the 20px root font set in
// src/index.css; change them together.

export type GridGeometry = {
  rowHeight: number
  columnWidth: number
  headerHeight: number
  // The sticky columns at the start of every row, by width, in the order they sit in. The
  // first is the roster in all five grids; grades adds the course grade, behaviors a
  // total, contacts a last-contacted date and a total.
  //
  // A list rather than a count and a width, because they are not all the same width and
  // chaining their offsets by hand is what contacts was doing -- left-52 and then left-76,
  // two numbers that had to be kept in step with two widths somewhere else.
  leading: readonly number[]
}

// Where a cell is, by position rather than by id. Every grid held this already and every
// one of them clamped it the same way; see `within` in grid-cursor.ts.
export type GridSpan = { row: number; col: number }

// A rectangle of cells by position, inclusive at every edge. The same shape as `Bounds` in
// ../selection.ts, so a grid that holds a selection passes `bounds(selection)` through.
export type GridBlock = { top: number; left: number; bottom: number; right: number }

// How far into a row the columns start: past every sticky column.
export function leadingWidth(geometry: GridGeometry): number {
  return geometry.leading.reduce((total, width) => total + width, 0)
}

export function gridWidth(geometry: GridGeometry, columns: number): number {
  return leadingWidth(geometry) + columns * geometry.columnWidth
}

// Where one sticky column starts: past the ones before it.
export function stickyOffset(geometry: GridGeometry, lane: number): number {
  let left = 0
  for (let i = 0; i < lane; i += 1) left += geometry.leading[i] ?? 0
  return left
}
