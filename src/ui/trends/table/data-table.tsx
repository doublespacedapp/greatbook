import { memo, useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ChevronDown, ChevronUp, EyeOff } from 'lucide-react'

import { explore } from '@/copy'
import {
  type CellValue,
  type Dataset,
  type FieldId,
  blank,
  fieldId,
  columnWidths,
  rowLabel,
  textOf,
} from '@/domain/explore'

import { DragHandle } from '../../components/reorder'
import type { Reorder, RowProps } from '../../hooks/use-reorder'
import { Checkbox } from '../../components/ui/checkbox'
import type { Rounding } from '@/domain/schema'

import { fillOf } from './shade'
import type { TableView } from './view'

// The table.
//
// Read-only throughout: a teacher can order it, narrow it, cross it and take it away, and
// cannot change a figure in it. Every number here is entered somewhere else -- a score on
// the grid, a record on the behaviors tab -- and a second place to edit one would be a
// second place for the two to disagree.
//
// Headings are pressed to order by them, which is the app's first sortable header and a
// deliberate departure from the toolbar dropdown every list uses. In the crossed shape the
// columns are the data -- forty assignments wide -- so a dropdown of forty regenerated
// options would be worse than a heading a teacher can simply press.

function SortHeader({
  label,
  numeric,
  sort,
  onSort,
  filter,
  onHide,
  hideLabel,
  grip,
  dropProps,
  pinnedLeft,
}: {
  label: string
  numeric: boolean
  sort: 'asc' | 'desc' | undefined
  // Undefined where there is nothing to order by, which is a heading over no column at all.
  // Then it is a plain heading and carries no aria-sort, rather than claiming to be
  // sortable and doing nothing when pressed.
  onSort: (() => void) | undefined
  // The funnel that narrows this column, where there is something to narrow.
  //
  // On the heading rather than in the rail, because that is where a teacher looks for it
  // and because the heading already says which column it belongs to -- a rail of pickers
  // had to name each one, and a rail of pickers that were mostly narrowing nothing filled
  // the space beside the table with controls doing nothing.
  filter: React.ReactNode
  // Taking this column off the table.
  //
  // On the heading for the same reason the funnel is: a teacher deciding a column is in
  // their way is looking straight at it. Putting it back is offered in the rail instead,
  // because a hidden column has no heading left to press.
  onHide: (() => void) | undefined
  hideLabel: string
  // The grip that drags this column into another place, and the drop target the heading
  // becomes while one is being dragged. Both come from the app's own reorder hook, so a
  // column moves the way a row on every other tab moves, arrow keys included.
  grip: React.ReactNode
  dropProps: Partial<RowProps>
  // How far from the left edge this heading is held while the table scrolls sideways, in
  // pixels. Undefined for every heading but the first, which scroll with their columns.
  pinnedLeft: number | undefined
}) {
  const align = numeric ? 'text-right' : 'text-left'
  // Above the body's pinned cells and level with the corner over the ticks, so the other
  // headings pass underneath it and the rows pass underneath all of them.
  const held = pinnedLeft === undefined ? 'z-10' : 'z-20 border-r'
  const style = pinnedLeft === undefined ? undefined : { left: pinnedLeft }
  const className = `bg-card group/head sticky top-0 ${held} border-b px-2 py-1.5 font-medium data-[over=before]:border-l-primary data-[over=before]:border-l-2 data-[over=after]:border-r-primary data-[over=after]:border-r-2 ${align}`
  if (onSort === undefined)
    return (
      <th scope="col" className={className} style={style}>
        <span className="truncate">{label}</span>
      </th>
    )
  return (
    <th
      scope="col"
      // The one thing a screen reader needs that the arrow only shows: which way this
      // column is pointing, and that it can be pointed the other way.
      aria-sort={sort === undefined ? 'none' : sort === 'asc' ? 'ascending' : 'descending'}
      className={className}
      style={style}
      {...dropProps}
    >
      <span className={'flex items-center gap-0.5 ' + (numeric ? 'justify-end' : 'justify-start')}>
        {grip}
        {/* The label keeps its place against the three controls beside it.

            The columns are laid out to a fixed width now, so the parts of a heading have to
            share it rather than pushing the column wider. Without a floor the label was the
            one that gave way -- it shrank to nothing and the heading came out as icons with
            no name on them. The width itself allows for the controls; see columnWidths. */}
        <button
          type="button"
          onClick={onSort}
          className="hover:text-foreground flex min-w-6 flex-1 items-center gap-1"
        >
          <span className="truncate">{label}</span>
          {sort === 'asc' && <ChevronUp aria-hidden className="size-3 flex-none" />}
          {sort === 'desc' && <ChevronDown aria-hidden className="size-3 flex-none" />}
        </button>
        {filter}
        {onHide !== undefined && (
          <button
            type="button"
            onClick={onHide}
            aria-label={hideLabel}
            // Shown on hover and on focus, so a heading is a heading until a teacher
            // reaches for it. Three controls on every heading at all times would make the
            // table look like a form.
            className="text-muted-foreground hover:text-foreground size-5 flex-none rounded opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100"
          >
            <EyeOff aria-hidden className="size-3" />
          </button>
        )}
      </span>
    </th>
  )
}

// Why the figures under a column cannot be pooled, which is not the same reason for each.
//
// Two benchmarks are scored out of different totals; two subjects are each marked out of
// whatever that subject is marked out of. A teacher who reads the reason believes the
// refusal, and a teacher told only "choose one subject" reads it as a control they missed.
//
// Keyed off the column rather than carried on the field, because it is a sentence about
// what the column means and sentences live in copy. A column that gains a rule later and
// has no sentence yet gets the general one rather than nothing.
function whyItCannotPool(id: FieldId): string {
  const why = explore.settleWhy
  if (id === fieldId('benchmark')) return why.benchmark
  if (id === fieldId('sitting')) return why.sitting
  if (id === fieldId('subject')) return why.subject
  return why.other
}

export function DataTable({
  dataset,
  view,
  onSort,
  chosen,
  onChoose,
  choosable,
  renderFilter,
  onHide,
  reorder,
  reorderFrom,
  onSweepFrom,
  onSweepTo,
  shade,
}: {
  dataset: Dataset
  view: TableView
  // Set where the figures are to be colored by their level or their range, and holding the
  // class's rounding, which decides which level a figure on a boundary falls in. Undefined
  // for a plain table, which is what the option starts as.
  shade?: Rounding | undefined
  // Ordering and hiding are reported by which heading was pressed rather than by which
  // field it stands for, because a summary's headings are values and have no field. The view
  // knows which is which; see TableView.heads.
  onSort: (column: number) => void
  chosen: ReadonlySet<string>
  onChoose: (keys: readonly string[], on: boolean) => void
  // Whether rows can be chosen at all. True in both shapes: a summary's line stands for the
  // work that went into it, so choosing one chooses that work and the figures underneath
  // are counted over facts rather than over the cells above them. See TableView.bands.
  choosable: boolean
  // Handed in rather than built here, so this file knows nothing about what a narrowing is
  // and there is one place -- the view -- that knows how one is written down.
  renderFilter: (fieldId: FieldId) => React.ReactNode
  // Taking a column off the table, by which heading was pressed.
  onHide: ((column: number) => void) | undefined
  // Dragging a column into another place.
  reorder: Reorder | undefined
  // Which heading the reorderable columns start at.
  //
  // Zero in the details, where every column is one of the dataset's. One in a summary, where
  // the first heading is the words down the side rather than a column that can be moved --
  // so the hook's list is one shorter than the table's headings and the two would otherwise
  // be off by one, which moves the wrong column.
  reorderFrom: number
  // Sweeping the pointer down the table to choose rows.
  //
  // Whole rows rather than a block of cells. A block was the first attempt and it was two
  // ways of choosing at once: the checkboxes chose rows and a sweep chose cells, and the
  // figures underneath had to say which of the two they were about. A row is the unit this
  // table is made of, so a sweep chooses rows and there is one answer.
  onSweepFrom: (row: number) => void
  onSweepTo: (row: number) => void
}) {
  // Whether the pointer is down and sweeping. Held here rather than by the view, because
  // nothing above this needs to know that a gesture is in progress -- only where it ended.
  const [sweeping, setSweeping] = useState(false)
  // The row the sweep last reached.
  //
  // A pointer crossing one row fires on every cell in it, and each of those was rebuilding
  // the whole view -- narrowing, ordering and laying the table out again -- to arrive at the
  // same answer. The gesture felt heavy for exactly that reason. Only a sweep that has
  // reached a new row is worth telling anyone about.
  const reached = useRef<number | undefined>(undefined)
  // Whether a sweep is in progress, for the rows' handlers to read. The state above is what
  // the gesture's effect follows; this is the same fact where a handler made once can see
  // it at the moment it is called.
  const sweepingNow = useRef(false)
  const scroller = useRef<HTMLDivElement>(null)

  // The latest handlers from the view, which hands them down fresh on every render. Read
  // through a ref so that the object the rows hold can be made once.
  const handlers = useRef({ onChoose, onSweepFrom, onSweepTo })
  useEffect(() => {
    handlers.current = { onChoose, onSweepFrom, onSweepTo }
  })

  // Made once, so every row's props stay the same between renders and a row whose choice
  // did not change is skipped. A fresh object here on every render is what made each step
  // of a sweep redraw every row on screen.
  const [rowApi] = useState<RowApi>(() => ({
    choose: (keys, on) => {
      handlers.current.onChoose(keys, on)
    },
    // A press starts the gesture and tells the view where it began.
    press: (row, extend) => {
      // The press prevents its own default, so the browser does not move the focus here on
      // its own -- and without focus the table cannot hear Ctrl+A.
      scroller.current?.focus()
      sweepingNow.current = true
      setSweeping(true)
      reached.current = row
      if (extend) handlers.current.onSweepTo(row)
      else handlers.current.onSweepFrom(row)
    },
    // A pointer crossing one row fires on every cell in it, and each of those would
    // otherwise rebuild the choice to arrive at the same answer. Only a sweep that has
    // reached a new row is worth acting on.
    reach: (row) => {
      if (!sweepingNow.current || reached.current === row) return
      reached.current = row
      handlers.current.onSweepTo(row)
    },
  }))
  const { table } = view
  const virtualizer = useVirtualizer({
    count: table.body.length,
    getScrollElement: () => scroller.current,
    // Every row is the same height, so this is exact rather than an estimate and the
    // scrollbar never shifts as rows come into view.
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    // jsdom reports every element as nothing by nothing, so without this a test would see
    // one row and every count assertion would quietly pass over an empty table. The grid
    // gives its virtualizer the same treatment, for the same reason.
    initialRect: { width: 1200, height: 640 },
  })

  // A sweep is a gesture, not a hover: it is followed on the window and ends when the
  // pointer comes up, wherever that is.
  //
  // It used to end when the pointer left the table, which broke the two things a sweep is
  // most often used for. Dragging past the last row -- the natural way to ask for
  // "everything from here down" -- stopped the selection at the edge instead of running on,
  // and letting go anywhere outside the table left the gesture looking cancelled.
  //
  // The table also scrolls itself while the pointer is at an edge, which is what the score
  // grid does by bringing the moving end of a selection into view. Here the rows are
  // virtualized and all the same height, so the row under the pointer is arithmetic rather
  // than a lookup, and it goes on being worked out while the pointer is outside the table
  // entirely -- clamped to the first and last row, because past the end of a table is a
  // request for the end of it.
  const rows = table.body.length
  // The latest way to report where the sweep has reached, held apart from the gesture that
  // reports it.
  //
  // The view hands this down as a fresh function on every render, and a sweep changes what
  // is chosen, so depending on it directly tore the gesture down and built it again several
  // times a second. Each rebuild started over from "the pointer has not moved yet", which is
  // why scrolling at an edge stuttered and then stopped as soon as the hand went still.
  const sweepTo = useRef(onSweepTo)
  useEffect(() => {
    sweepTo.current = onSweepTo
  })
  useEffect(() => {
    if (!sweeping) return
    const el = scroller.current
    if (el === null) return
    let at = 0
    let frame = 0
    // Nothing happens until the pointer has actually moved. The press has already chosen
    // its row, and acting on a position nobody has reported yet would take the selection to
    // the top of the table the instant a teacher pressed anywhere in it.
    let moved = false

    // Where the pointer is, as a row. Clamped, so outside the table reads as the nearest
    // edge of it rather than as no row at all.
    const rowUnder = (): number => {
      const box = el.getBoundingClientRect()
      const head = el.querySelector('thead')?.getBoundingClientRect().height ?? 0
      const into = at - box.top - head + el.scrollTop
      return Math.min(Math.max(Math.floor(into / ROW_HEIGHT), 0), Math.max(rows - 1, 0))
    }

    const tick = () => {
      if (!moved) {
        frame = requestAnimationFrame(tick)
        return
      }
      const box = el.getBoundingClientRect()
      const head = el.querySelector('thead')?.getBoundingClientRect().height ?? 0
      // How far past each edge the pointer is, counting the last strip inside the table as
      // already past it: a teacher holding the pointer on the final visible row is asking
      // for the ones under it, and waiting until they leave the table would mean the
      // scrolling only started once they could no longer see where they were.
      const above = box.top + head + EDGE - at
      const below = at - (box.bottom - EDGE)
      const by = above > 0 ? -above : below > 0 ? below : 0
      // A row a frame at the very edge, and less the closer the pointer is to the middle of
      // the strip, so the speed follows the hand rather than jumping.
      if (by !== 0) el.scrollTop += Math.sign(by) * Math.min(Math.abs(by), ROW_HEIGHT)
      const row = rowUnder()
      if (row !== reached.current) {
        reached.current = row
        sweepTo.current(row)
      }
      frame = requestAnimationFrame(tick)
    }

    const follow = (e: PointerEvent) => {
      at = e.clientY
      moved = true
    }
    const stop = () => {
      sweepingNow.current = false
      setSweeping(false)
    }
    window.addEventListener('pointermove', follow)
    window.addEventListener('pointerup', stop)
    // So a gesture the browser takes over -- a window losing focus, a context menu -- does
    // not leave the table selecting rows nobody is pointing at.
    window.addEventListener('pointercancel', stop)
    frame = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      cancelAnimationFrame(frame)
    }
  }, [sweeping, rows])

  // Nothing at all to draw: no dataset has been resolved yet, or the pivot has no fields to
  // work with. There are no headings to keep in that case, so a line of prose is all there
  // is to say.
  //
  // A summary waiting on a column names it and says why, rather than reading as a class with
  // nothing in it. That is the difference between a teacher pressing on and a teacher
  // deciding the tab is broken.
  if (table.head.length === 0)
    return (
      <p className="text-muted-foreground p-4 text-sm">
        {view.unsettled === undefined
          ? explore.nothing
          : explore.settleFirst(view.unsettled.label, whyItCannotPool(view.unsettled.id))}
      </p>
    )

  // A table narrowed down to nothing keeps its headings.
  //
  // It used to return the same line of prose, which took the headings with it -- and the
  // funnels live on the headings, so narrowing a column until nothing was left destroyed the
  // control that had just done it. A teacher who filtered too hard could only undo it from
  // the rail, if they worked out that was where to look.
  const empty = table.body.length === 0

  const everyShown = view.bands.length > 0 && view.bands.every((b) => chosen.has(b.key))
  const someShown = view.bands.some((b) => chosen.has(b.key))

  const widths = columnWidths(table)
  const total = widths.reduce((sum, w) => sum + w, 0)
  // Where the first column is held while the rest scroll sideways: against the left edge,
  // or against the ticks where there are any.
  //
  // The first column is what every other cell in a row is about -- the child, or the group
  // a summary's line stands for -- and a table forty assignments wide scrolled it out of
  // sight, leaving a screen of marks with no names beside them. Every other grid in the app
  // keeps its names in view. In the details it is whichever column the teacher has dragged
  // to the front.
  const pinnedLeft = choosable ? TICKS : 0
  // Which rows to draw, with a floor under whatever the virtualizer offers.
  //
  // jsdom measures every element as nothing by nothing, so the virtualizer sees no room and
  // offers a single row -- and a test counting rows then passes over a table that is not
  // really there. The floor keeps the table real in a test and costs nothing in a browser,
  // where a viewport always asks for more rows than this.
  const asked = virtualizer.getVirtualItems()
  const floor = Math.min(ROWS_AT_LEAST, table.body.length)
  const shownRows =
    asked.length >= floor
      ? asked
      : Array.from({ length: floor }, (_, i) => ({
          index: i,
          start: i * ROW_HEIGHT,
          end: (i + 1) * ROW_HEIGHT,
        }))
  const before = shownRows[0]?.start ?? 0
  const after = Math.max(
    0,
    virtualizer.getTotalSize() - (shownRows[shownRows.length - 1]?.end ?? before),
  )

  return (
    // The scroller belongs to the table, because the virtualizer has to measure it.
    //
    // Columns are as wide as what is in them, with the slack left at the window edge rather
    // than shared out: stretching every column to fill the pane made a column of
    // two-character counts as wide as a column of assignment titles, and the eye had to
    // travel the width of the screen between a name and its mark.
    <div
      ref={scroller}
      // Focusable so the table can answer a keystroke, which is what Ctrl+A needs. The
      // score grid's container is focusable for the same reason, and a press inside puts
      // the focus here -- see RowApi.press, since the press prevents its own default and
      // would otherwise leave the focus wherever it was.
      tabIndex={choosable ? 0 : undefined}
      onKeyDown={
        choosable
          ? (e) => {
              // Every row shown, which is what the tick in the corner of the headings does.
              // Not every row in the dataset: a teacher who has narrowed the table to one
              // child and pressed Ctrl+A is asking for that child's rows, and handing them
              // the whole class would be answering a question they did not ask.
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                onChoose(
                  view.bands.map((b) => b.key),
                  true,
                )
                e.preventDefault()
              }
            }
          : undefined
      }
      className="h-full overflow-auto focus-visible:outline-none"
      // So a heading's control reached with the keyboard is brought out from under the held
      // column rather than left behind it. The score grid's scroller does the same.
      style={{
        scrollPaddingLeft: `calc(${String(widths[0] ?? 0)}ch + ${String(pinnedLeft)}px)`,
      }}
    >
      <table
        style={{ width: `calc(${String(total)}ch + ${String(choosable ? TICKS : 0)}px)` }}
        className="table-fixed border-separate border-spacing-0 text-xs whitespace-nowrap select-none"
      >
        {/* Named after what it is showing, because what it is showing changes. Read out
          rather than drawn, the way every other table on this tab carries a caption. */}
        <caption className="sr-only">{table.caption}</caption>
        {/* The widths, decided by the content and then held.

          A fixed layout is what lets the rows be virtualized: with only the rows near the
          viewport in the table, a browser sizing columns from what it can see would change
          them on every scroll. So the widths are worked out once from the content and the
          browser is told to keep them. */}
        <colgroup>
          {choosable && <col style={{ width: TICKS }} />}
          {widths.map((width, at) => (
            <col key={at} style={{ width: `${String(width)}ch` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {/* A fixed width on the ticks, so the column cannot re-measure itself as they come
              and go. With every column sized to its content it was doing exactly that
              mid-sweep, which reads as the table shifting under the pointer. */}
            {choosable && (
              <th scope="col" className="bg-card sticky top-0 left-0 z-20 w-8 border-b px-2 py-1.5">
                <Checkbox
                  aria-label={explore.chooseEvery}
                  checked={everyShown ? true : someShown ? 'indeterminate' : false}
                  onCheckedChange={(on) => {
                    onChoose(
                      view.bands.map((b) => b.key),
                      on === true,
                    )
                  }}
                />
              </th>
            )}
            {table.head.map((heading, at) => {
              const head = view.heads[at]
              return (
                <SortHeader
                  key={`${heading}-${String(at)}`}
                  label={heading}
                  numeric={table.numeric[at] ?? false}
                  sort={head?.sort}
                  onSort={
                    head?.canSort === true
                      ? () => {
                          onSort(at)
                        }
                      : undefined
                  }
                  filter={head?.filterField === undefined ? null : renderFilter(head.filterField)}
                  hideLabel={explore.hideColumn(heading)}
                  onHide={
                    head?.canHide === true && onHide !== undefined
                      ? () => {
                          onHide(at)
                        }
                      : undefined
                  }
                  grip={
                    reorder === undefined || at < reorderFrom ? null : (
                      <DragHandle {...reorder.handle(at - reorderFrom, heading)} />
                    )
                  }
                  dropProps={
                    reorder === undefined || at < reorderFrom ? {} : reorder.row(at - reorderFrom)
                  }
                  pinnedLeft={at === 0 ? pinnedLeft : undefined}
                />
              )
            })}
          </tr>
        </thead>
        <tbody>
          {empty && (
            <tr>
              <td
                colSpan={table.head.length + (choosable ? 1 : 0)}
                className="text-muted-foreground px-2 py-3"
              >
                {explore.nothing}
              </td>
            </tr>
          )}
          {/* Only the rows near the viewport, with the rest of the height standing in for
            them above and below.

            A term of scores is four hundred rows and ten columns, and putting four thousand
            cells in the page made every pointer move over the table something the browser
            had to think about. The gesture that showed it up was sweeping a selection, but
            the weight was there all along. */}
          {before > 0 && <tr style={{ height: before }} aria-hidden />}
          {shownRows.map(({ index: at }) => {
            const cells = table.body[at]
            const band = view.bands[at]
            if (cells === undefined) return null
            // What the tick is named after. One fact has a sentence describing it; a
            // summary's line is already named by the words in its first cell, which is the
            // heading it was grouped under.
            const name =
              band === undefined
                ? ''
                : explore.chooseRow(
                    band.rows.length === 1 &&
                      band.rows[0] !== undefined &&
                      view.matrix === undefined
                      ? rowLabel(dataset, band.rows[0])
                      : textOf(cells[0] ?? blank),
                  )
            return (
              <TableRow
                key={choosable && band !== undefined ? band.key : `row-${String(at)}`}
                at={at}
                cells={cells}
                numeric={table.numeric}
                rowKey={band?.key}
                label={name}
                selected={band !== undefined && chosen.has(band.key)}
                choosable={choosable}
                heading={view.matrix !== undefined}
                shade={shade}
                api={rowApi}
              />
            )
          })}
          {after > 0 && <tr style={{ height: after }} aria-hidden />}
        </tbody>
      </table>
    </div>
  )
}

// One row of the table, as its own component.
//
// Its own component so that choosing rows stays cheap. A sweep down a term of scores
// changes which rows are chosen a few at a time, and with every row inlined in the table
// React redrew all four hundred of them on each step of the gesture -- which is what made
// dragging feel heavy. A row whose props have not changed is skipped.
//
// Everything it takes is therefore either a value that only changes for the rows that
// actually changed, or a handler the table holds steady between renders -- and it is
// wrapped in memo, which is the part that does the skipping.
const TableRow = memo(function TableRow({
  at,
  cells,
  numeric,
  rowKey,
  label,
  selected,
  choosable,
  heading,
  shade,
  api,
}: {
  at: number
  cells: readonly CellValue[]
  numeric: readonly boolean[]
  rowKey: string | undefined
  label: string
  selected: boolean
  choosable: boolean
  // Whether the first cell names the row. True in a summary, where it holds the group the
  // line stands for; false in the details, where the first column is one fact among several
  // and can be dragged somewhere else.
  heading: boolean
  shade: Rounding | undefined
  api: RowApi
}) {
  return (
    // Exactly as tall as the virtualizer was told, rather than as tall as its words happen
    // to be. The spacers above and below the drawn rows are counted in whole ROW_HEIGHTs, so
    // a row that measured a fraction less once it was chosen made the table's total height
    // fall by a fraction -- which moved the scrollbar and everything under it while a
    // selection was being swept.
    <tr className="group" style={{ height: ROW_HEIGHT }}>
      {choosable && (
        <td className="bg-card group-hover:bg-accent sticky left-0 z-10 w-8 border-b px-2 py-1">
          {rowKey !== undefined && (
            <Checkbox
              // Named after what is in the row rather than its position, because its
              // position is exactly what ordering changes.
              aria-label={label}
              checked={selected}
              onCheckedChange={(on) => {
                api.choose([rowKey], on === true)
              }}
            />
          )}
        </td>
      )}
      {cells.map((cell, column) => {
        // The first column is held in place, so it is drawn on a solid ground: everything
        // else in the row passes underneath it. The tint a chosen row carries is mixed onto
        // the card here rather than laid over it, because a see-through cell would show the
        // marks scrolling behind the name.
        const pinned = column === 0
        const Cell = pinned && heading ? 'th' : 'td'
        // The level's or the range's color behind a figure, where the teacher has asked
        // for it. Not on a chosen row, whose own tint has to stay readable as "chosen", and
        // not on the held column, which has to stay solid.
        const fill = shade === undefined || selected || pinned ? undefined : fillOf(cell, shade)
        return (
          <Cell
            key={column}
            scope={pinned && heading ? 'row' : undefined}
            style={
              pinned
                ? { left: choosable ? TICKS : 0 }
                : fill !== undefined
                  ? { background: fill }
                  : undefined
            }
            // Press to choose this row, sweep to take in the rows passed over, and
            // shift-press to reach from the one already anchored to this one.
            //
            // The default is prevented so the browser does not start selecting the page's own
            // text underneath the gesture, which reads as two selections fighting each other.
            onPointerDown={
              choosable
                ? (e) => {
                    e.preventDefault()
                    api.press(at, e.shiftKey)
                  }
                : undefined
            }
            onPointerEnter={
              choosable
                ? () => {
                    api.reach(at)
                  }
                : undefined
            }
            className={
              'group-hover:bg-accent border-b px-2 py-1 ' +
              (pinned ? 'sticky z-10 border-r text-left font-normal ' : '') +
              // Every other column on a grey ground, so the eye can follow one column down a
              // table forty assignments wide. Columns rather than rows, because the rows are
              // already separated by a rule and it is the horizontal distance that loses
              // people.
              //
              // A chosen row wins over the banding rather than being striped by it. Both are
              // background colors, so whichever Tailwind ordered last would otherwise decide,
              // and half the cells of a chosen row came out grey.
              (selected
                ? pinned
                  ? 'bg-[color-mix(in_srgb,var(--primary)_15%,var(--card))] '
                  : 'bg-primary/15 '
                : pinned
                  ? 'bg-card '
                  : column % 2 === 1
                    ? 'bg-muted '
                    : '') +
              (numeric[column] === true ? 'text-right tabular-nums' : '')
            }
          >
            {textOf(cell)}
          </Cell>
        )
      })}
    </tr>
  )
})

// What a row can ask the table to do. One object, made once, so a row's props stay the
// same between renders and React can skip the rows that have not changed.
type RowApi = {
  choose: (keys: readonly string[], on: boolean) => void
  press: (row: number, extend: boolean) => void
  reach: (row: number) => void
}

// Every row is this tall, which is what makes the virtualizer exact rather than
// approximate: there is no measuring, and the scrollbar never shifts as rows arrive.
const ROW_HEIGHT = 34
// How wide the column of ticks is, in pixels. The rest of the columns are measured in ch,
// which is the width of a digit in whatever font the table is set in -- a guess at the
// pixels came out a third too narrow, because this app's root is 20px rather than 16.
const TICKS = 36

// The fewest rows the table draws, whatever the virtualizer thinks it has room for.
const ROWS_AT_LEAST = 30

// How near an edge the pointer has to be, in pixels, before a sweep starts scrolling the
// table after it. A row and a bit: enough that the strip is reachable without aiming, and
// not so much that a sweep across the middle of a short table starts moving on its own.
const EDGE = 40
