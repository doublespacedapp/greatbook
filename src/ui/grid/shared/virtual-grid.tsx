import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useRef } from 'react'

import {
  type GridBlock,
  type GridGeometry,
  type GridSpan,
  gridWidth,
  leadingWidth,
  stickyOffset,
} from './grid-geometry'

// The frame every grid in the app is drawn in: a scroller, a sticky header, sticky columns
// at the start of each row, and both axes windowed.
//
// One frame rather than five, because the five agreed about more than they disagreed and
// disagreed by accident. Each had its own copy of the scroller shell, the sticky offsets,
// the z stack and the focus ring, and four of the five were plain tables that drew every
// cell they had. Measured over a whole year the behaviors grid drew 201 columns and 4,800
// cells, and the contacts grid 202 and 4,824; the other three are small today and would
// have grown into the same shape the first time somebody widened them.
//
// Both axes, and the column axis is the one that mattered. A grid's rows are the class --
// thirty, and windowing them saves half -- while its columns are a day each over a year.
// The grades grid had windowed rows only, which is why it looked cheap in the measurement
// and would not have stayed cheap: its columns are assignments, and a year has hundreds.
//
// What this does not know about: selection, editing, the clipboard, what a cell is worth
// or what color it is. Those differ between the grids on purpose -- see the notes on each
// grid -- and they are passed in as rendered nodes. This owns where a cell sits and what
// it is called, and nothing else.

type Props<Row, Column> = {
  // What a screen reader calls the whole grid. Every grid names itself after its class.
  label: string
  rows: readonly Row[]
  columns: readonly Column[]
  geometry: GridGeometry
  rowKey: (row: Row, index: number) => string
  columnKey: (column: Column, index: number) => string
  // The corner cells, above the sticky columns. One call per lane, so a grid with three
  // sticky columns is asked three times.
  renderLeadingHeader: (lane: number) => React.ReactNode
  renderColumnHeader: (column: Column, index: number) => React.ReactNode
  // The sticky cells at the start of one row. The first lane is the row header in every
  // grid -- see the role below -- and the rest are ordinary cells.
  renderLeadingCell: (row: Row, rowIndex: number, lane: number) => React.ReactNode
  renderCell: (row: Row, column: Column, at: GridSpan) => React.ReactNode
  // What goes on the cell element itself rather than inside it: what it is called, what
  // pressing it does, the tint it carries, the ring when it is the one under the arrows.
  //
  // A seam rather than a prop each, and the seam is the point. The frame owns where a cell
  // sits and what role it has; the grid owns what the cell is and what it does. Putting
  // the name inside the cell instead is what the four table grids were doing, and it left
  // the accessible name on a span while the cell itself was called nothing.
  cellProps?: (row: Row, column: Column, at: GridSpan) => React.HTMLAttributes<HTMLDivElement>
  // The same seam for a sticky cell at the start of a row. The pointer enters the cell
  // element first, so a hover handler on something nested inside it is one the pointer can
  // cross without the grid hearing -- which is how the roster column stopped explaining
  // itself.
  leadingCellProps?: (
    row: Row,
    rowIndex: number,
    lane: number,
  ) => React.HTMLAttributes<HTMLDivElement>
  // The same seam for a column heading, for the two grids whose columns can be dragged
  // into a new order. The drop target has to be the heading element itself: put on
  // something inside it, the props cover less than the column does and a drop that lands
  // in the gap is a drop the column never hears about.
  columnHeaderProps?: (
    column: Column,
    index: number,
  ) => React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>
  // A row outside the scroller, always in view. Only the grades grid has one: the class
  // average.
  //
  // Outside means outside: the frame draws it and nothing else. Keeping its columns under
  // the ones above is the footer's own business, because only it knows which part of
  // itself may move -- its leading cells are sticky and must not -- and it already hears
  // every scroll through the handler it passes in `scroller`.
  renderFooter?:
    ((window: { columns: readonly Column[]; gap: number }) => React.ReactNode) | undefined
  // Everything the grid itself wants on the scroller: the key handler, the clipboard
  // handlers, the tour anchor. Spread rather than enumerated, because what a grid puts
  // here is the part that differs and a prop per possibility would be a list that grows
  // every time one of them learns something new.
  // What the grid wants on the header row itself, which is the frame's element now: the
  // grades tour points a stop at it.
  headerRowProps?: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>
  scroller?: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>
  // The scroller itself, for a grid that has to put the focus back on it: one whose cells
  // open an editor, since the box that had the keyboard is about to be taken off the
  // screen and the next key would otherwise reach the page.
  scrollerRef?: React.RefObject<HTMLDivElement | null>
  // Drawn inside the scroller ahead of everything else, for something whose events have
  // to reach the handlers in `scroller`: the box that carries a grid's clipboard in WebKit.
  // See clipboard-bridge.tsx.
  inScroller?: React.ReactNode
  // Where the ring is, so the frame can keep it in view.
  //
  // The frame has to do this rather than the grid above it, and windowing is why: a cell
  // that has scrolled out of the window is not in the page at all, so a grid that moved
  // its own ring by focusing the element would be focusing nothing and the next key would
  // go to the document. The frame holds both windows and is the only thing that can bring
  // an index back.
  //
  // It is also why the cells are not tab stops. Behaviors and contacts gave every cell
  // tabIndex={0}, which over a year was 4,800 stops to tab through and a ring that
  // vanished when its cell left the window. One stop on the scroller, arrows inside it:
  // the grid pattern every screen reader already knows, and the one the grades grid was
  // already using.
  focus?: GridSpan | null
  // The cells a teacher has selected, so the frame can mark every row and every column
  // heading the block covers. Left out, the ring's own cell is the block, which is what the
  // grids that select one cell at a time mean.
  //
  // The frame marks rather than the grid, for the reason `focus` is here: a row or a
  // heading that has scrolled out of the window is not in the page, and the frame is the
  // one that draws it back in with its mark still on.
  block?: GridBlock | null
  // A column to bring into view without moving the ring, counted from the first one that
  // scrolls.
  //
  // For dragging a column to a new place. The grip lives in the header, the header is
  // windowed like everything else, and a grip walked past the edge of the window is a
  // grip whose element unmounts -- which ends the move with the keyboard on the page and
  // the column half way. Separate from `focus` because reordering a column is not
  // selecting a cell: moving the ring would collapse a block the teacher had made and
  // change what the next delete acts on.
  //
  // A counter beside it, so asking for the same column twice in a row scrolls twice. The
  // index alone would not: two moves that land on the same place are one value.
  revealColumn?: { index: number; nonce: number } | null
  // How many rows and columns beyond the edge to draw. Higher is smoother to scroll and
  // more to draw; the default is what the grades grid settled on for rows.
  overscan?: number
}

export function VirtualGrid<Row, Column>({
  label,
  rows,
  columns,
  geometry,
  rowKey,
  columnKey,
  renderLeadingHeader,
  renderColumnHeader,
  renderLeadingCell,
  renderCell,
  cellProps,
  leadingCellProps,
  columnHeaderProps,
  headerRowProps,
  renderFooter,
  scroller,
  scrollerRef,
  inScroller,
  focus = null,
  block,
  revealColumn = null,
  overscan = 8,
}: Props<Row, Column>) {
  // What to mark: the block the grid gave, else the ring's cell on its own. Worked out on
  // every render rather than held, because it is a function of two props and nothing else.
  const marked: GridBlock | null =
    block ??
    (focus === null
      ? null
      : { top: focus.row, bottom: focus.row, left: focus.col, right: focus.col })

  const ownRef = useRef<HTMLDivElement>(null)
  // The caller's ref when it gave one, so a grid that refocuses the scroller and the
  // frame that scrolls it are talking about the same element.
  const scrollerEl = scrollerRef ?? ownRef

  const rowWindow = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollerEl.current,
    estimateSize: () => geometry.rowHeight,
    overscan,
    paddingStart: geometry.headerHeight,
    // The header is drawn over the top of the scroller rather than in the flow, so the
    // first row of the window that a teacher can actually see starts this far down. Told
    // separately from paddingStart because the two answer different questions: where a row
    // sits, and where the visible part of the box begins. Without this, scrolling to a row
    // puts it exactly under the header -- see the note on the same line in the column
    // window, where the same arithmetic hid a cell behind the roster.
    scrollPaddingStart: geometry.headerHeight,
    // jsdom lays nothing out, so without a rect nothing is ever inside the window and a
    // test sees an empty grid. The grades grid carried the same line for the same reason.
    initialRect: { width: 1200, height: 640 },
  })

  const columnWindow = useVirtualizer({
    horizontal: true,
    count: columns.length,
    getScrollElement: () => scrollerEl.current,
    estimateSize: () => geometry.columnWidth,
    overscan,
    // The sticky columns are not in this window -- they are always drawn -- so the
    // columns start past them.
    paddingStart: leadingWidth(geometry),
    // And the same width again, for a different reason. The sticky columns sit on top of
    // the scrolled content rather than beside it, so the leftmost pixel a teacher can see
    // is this far into the box. scrollToIndex subtracts this before scrolling; with it at
    // zero it scrolled the wanted column to the left edge of the box, which is underneath
    // the roster and the grade -- the ring vanished and the teacher typed into a cell they
    // could not see. The grid this replaced subtracted the same width by hand.
    scrollPaddingStart: leadingWidth(geometry),
    initialRect: { width: 1200, height: 640 },
  })

  // Bring the ring back into view when it moves. Both axes, because either can have taken
  // it out of the window, and 'auto' so a cell already on screen is left where it is
  // rather than being scrolled to an edge under the teacher.
  //
  // Only when it moves. An effect also runs again when a kept tab comes back onto the
  // screen, with the ring exactly where it was, and following it then would undo the one
  // thing coming back is for: a teacher who chose a cell and scrolled away from it to
  // read something else would be dragged back to the cell.
  const followed = useRef<string | null>(null)
  useEffect(() => {
    const at = focus === null ? null : `${focus.row}:${focus.col}`
    if (followed.current === at) return
    followed.current = at
    if (focus === null) return
    rowWindow.scrollToIndex(focus.row, { align: 'auto' })
    columnWindow.scrollToIndex(focus.col, { align: 'auto' })
    // The windows are recreated on every render, so they are deliberately not dependencies:
    // what this reacts to is the ring moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.row, focus?.col])

  // The same, for a column being moved rather than a cell being pointed at.
  const revealed = useRef<string | null>(null)
  useEffect(() => {
    const which = revealColumn === null ? null : `${revealColumn.index}:${revealColumn.nonce}`
    if (revealed.current === which) return
    revealed.current = which
    if (revealColumn === null) return
    columnWindow.scrollToIndex(revealColumn.index, { align: 'auto' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealColumn?.index, revealColumn?.nonce])

  const started = leadingWidth(geometry)
  const total = gridWidth(geometry, columns.length)
  const shownColumns = columnWindow.getVirtualItems()
  // What the windowed columns sit on top of, so the first one drawn lands where it would
  // have landed if every column before it had been drawn too. A flex row cannot place a
  // child at an offset, so the offset is a box.
  const gap = (shownColumns[0]?.start ?? started) - started

  return (
    <div
      role="grid"
      aria-label={label}
      // The counts are the whole grid's, not the window's: a screen reader is told how
      // many rows there are even though only a screenful is in the page. That is what
      // aria-rowindex on each row below is for, and it is the part a grid that draws
      // everything gets for free and a windowed one has to say out loud.
      // The header, the rows, and the footer when there is one. The footer is drawn
      // outside the scroller but inside this element, so a screen reader counting rows
      // finds it and has to have been told it was coming.
      aria-rowcount={rows.length + 1 + (renderFooter === undefined ? 0 : 1)}
      aria-colcount={columns.length + geometry.leading.length}
      // text-sm is the size every grid drew at as a table. Without it the headers take the
      // page's base size and no longer fit the heights and widths their geometry gives them.
      className="bg-card flex min-h-0 min-w-0 flex-1 flex-col text-sm"
    >
      <div
        ref={scrollerEl}
        role="presentation"
        // Named so tests can give the scroller a size; jsdom lays nothing out.
        data-grid-scroller=""
        className="relative min-h-0 w-full min-w-0 flex-initial overflow-x-auto overflow-y-auto outline-none"
        {...scroller}
      >
        {inScroller}
        <div style={{ width: total, height: rowWindow.getTotalSize(), position: 'relative' }}>
          <div
            role="row"
            aria-rowindex={1}
            // Nothing pressed in the header belongs to the ring below it. Without this, an
            // arrow on a focused grip would move the column and move the ring at once, and
            // typing a letter would start an edit in a cell nobody was looking at.
            onKeyDown={(e) => {
              e.stopPropagation()
            }}
            {...headerRowProps}
            className="bg-card sticky top-0 z-30 flex"
            style={{ height: geometry.headerHeight, width: total }}
          >
            {geometry.leading.map((width, lane) => (
              <div
                key={lane}
                role="columnheader"
                aria-colindex={lane + 1}
                className="bg-card sticky z-40 flex flex-none flex-col justify-end border-r border-b"
                style={{ left: stickyOffset(geometry, lane), width, height: geometry.headerHeight }}
              >
                {renderLeadingHeader(lane)}
              </div>
            ))}
            <div className="flex-none" style={{ width: gap }} />
            {shownColumns.map((item) => {
              const column = columns[item.index]
              if (column === undefined) return null
              const own = columnHeaderProps?.(column, item.index)
              return (
                <div
                  key={columnKey(column, item.index)}
                  role="columnheader"
                  aria-colindex={item.index + geometry.leading.length + 1}
                  data-active-col={
                    marked !== null && marked.left <= item.index && item.index <= marked.right
                      ? ''
                      : undefined
                  }
                  {...own}
                  // relative so the mark's overlay in index.css anchors to the heading.
                  className={`relative flex-none ${own?.className ?? ''}`}
                  style={{
                    width: geometry.columnWidth,
                    height: geometry.headerHeight,
                    ...own?.style,
                  }}
                >
                  {renderColumnHeader(column, item.index)}
                </div>
              )
            })}
          </div>

          {rowWindow.getVirtualItems().map((item) => {
            const row = rows[item.index]
            if (row === undefined) return null
            return (
              <div
                key={rowKey(row, item.index)}
                role="row"
                // Two rather than one, because the header above is row one.
                aria-rowindex={item.index + 2}
                data-active-row={
                  marked !== null && marked.top <= item.index && item.index <= marked.bottom
                    ? ''
                    : undefined
                }
                className="absolute left-0 flex"
                style={{ top: item.start, height: geometry.rowHeight, width: total }}
              >
                {geometry.leading.map((width, lane) => {
                  const own = leadingCellProps?.(row, item.index, lane)
                  return (
                    <div
                      key={lane}
                      // The first sticky column is the child's name, which is what the row
                      // is about; the rest are values like any other cell.
                      role={lane === 0 ? 'rowheader' : 'gridcell'}
                      aria-colindex={lane + 1}
                      {...own}
                      className={`bg-card sticky z-20 flex flex-none items-center border-r border-b ${own?.className ?? ''}`}
                      style={{
                        left: stickyOffset(geometry, lane),
                        width,
                        height: geometry.rowHeight,
                        ...own?.style,
                      }}
                    >
                      {renderLeadingCell(row, item.index, lane)}
                    </div>
                  )
                })}
                <div className="flex-none" style={{ width: gap }} />
                {shownColumns.map((shown) => {
                  const column = columns[shown.index]
                  if (column === undefined) return null
                  const at = { row: item.index, col: shown.index }
                  const own = cellProps?.(row, column, at)
                  return (
                    <div
                      key={columnKey(column, shown.index)}
                      role="gridcell"
                      aria-colindex={shown.index + geometry.leading.length + 1}
                      // The column's mark reaches every cell under its heading, not only
                      // the rows the block covers.
                      data-active-col={
                        marked !== null && marked.left <= shown.index && shown.index <= marked.right
                          ? ''
                          : undefined
                      }
                      {...own}
                      className={`relative flex-none ${own?.className ?? ''}`}
                      style={{
                        width: geometry.columnWidth,
                        height: geometry.rowHeight,
                        ...own?.style,
                      }}
                    >
                      {renderCell(row, column, at)}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      {renderFooter?.({
        columns: shownColumns.flatMap((item) => {
          const column = columns[item.index]
          return column === undefined ? [] : [column]
        }),
        gap,
      })}
    </div>
  )
}
