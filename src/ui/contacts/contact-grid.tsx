import { useCallback } from 'react'

import { common, contacts } from '@/copy'
import { type CalendarDate, weekdayOf } from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import { lastFirst, nameHover } from '@/domain/names'
import type { ContactGridModel } from '@/store'

import { HoverHint } from '../components/hover-hint'
import { useGridCursor } from '../grid/shared/grid-cursor'
import type { GridGeometry, GridSpan } from '../grid/shared/grid-geometry'
import { VirtualGrid } from '../grid/shared/virtual-grid'
import { useForgetPlaceOnNewWork } from '../hooks/use-forget-place-on-new-work'
import { formatDate, formatFullDate } from '../lib/format'
import { anchor } from '../tour/anchors'

type Props = {
  model: ContactGridModel
  onOpenDay: (studentId: StudentId, date: CalendarDate) => void
}

// The single tint a filled cell is painted with. One color rather than the behaviors
// grid's two, because a contact has no kind: it happened or it did not.
//
// Drawn from the app's own primary rather than from the band palette the other two grids
// share, so a contacted day reads as something the teacher did rather than as a mark the
// child was given.
const CELL_FILL = 'color-mix(in srgb, var(--primary) 22%, transparent)'

// Name, last contacted, total. The three sticky columns, by width, in the order they sit
// in; the frame chains their offsets. They used to be Tailwind classes with the offsets
// written out by hand -- left-52 and then left-76 -- which is two numbers that had to be
// kept in step with two widths somewhere else.
const geometry: GridGeometry = {
  rowHeight: 36,
  columnWidth: 44,
  headerHeight: 44,
  leading: [208, 96, 80],
}

// A term at a glance: students down the side, one column per day across the top, so a row
// read left to right is who was rung and when.
//
// A cell holds a count, not the records themselves. What was said is a sentence, and a
// sentence does not fit in a column narrow enough to show a whole term at once; the cell
// says a family was reached that day, and opens it.
export function ContactGrid({ model, onOpenDay }: Props) {
  const { rows, columns } = model

  const open = (at: GridSpan) => {
    const row = rows[at.row]
    const column = columns[at.col]
    if (row === undefined || column === undefined) return
    onOpenDay(row.student.id, column.date)
  }

  // Arrows and the ends of the row come from the shared cursor. Enter opens the day, which
  // is the one key that means something particular here: nothing types into a cell,
  // because a contact needs a method chosen from a list and there is no character that
  // stands for one.
  const cursor = useGridCursor({
    rows: rows.length,
    columns: columns.length,
    rest: (e, at) => {
      if (e.key !== 'Enter' && e.key !== ' ') return false
      open(at)
      return true
    },
  })

  // Nothing is typed into this grid, so there is no work to hold. The ring still has to be
  // let go of when the rows may have changed under it, because a row that means a
  // different child is a row that opens the wrong child's day. See the hook.
  const { setFocus } = cursor
  useForgetPlaceOnNewWork(
    useCallback(() => {
      setFocus(null)
    }, [setFocus]),
  )

  return (
    <VirtualGrid
      label={common.contacts}
      rows={rows}
      columns={columns}
      geometry={geometry}
      focus={cursor.focus}
      rowKey={(row) => row.student.id}
      columnKey={(column) => column.date}
      scroller={{
        tabIndex: 0,
        onKeyDown: cursor.onKeyDown,
        ...anchor('contacts-grid'),
      }}
      renderLeadingHeader={(lane) => (
        <span className="truncate px-2 py-1 text-left font-medium">
          {/* Last is the column this tab exists for: it is the one place a teacher can
              see, in a single glance down, which families they have not reached. It reads
              across the whole year rather than the period on show, because a family rung
              in September has been rung. */}
          {lane === 0 ? common.student : lane === 1 ? contacts.grid.last : contacts.grid.total}
        </span>
      )}
      renderColumnHeader={(column) => (
        // No element of its own, so the header cell the frame drew keeps its width.
        <HoverHint hint={formatFullDate(column.date)}>
          <span
            className={
              'flex h-full flex-col justify-end border-r pb-1 text-center ' +
              (column.isFirstOfWeek ? 'border-l-foreground/25 border-l' : '')
            }
          >
            {/* The behaviors grid's two-line header, at its off-scale size and for its
                reason: two lines have to fit in a 44px column, and the weekday initial
                has to stay quieter than the date under it. */}
            <span className="text-muted-foreground block text-[0.6rem] leading-tight">
              {weekdayInitial(column.date)}
            </span>
            <span className="block text-xs tabular-nums">{dayNumber(column.date)}</span>
          </span>
        </HoverHint>
      )}
      renderLeadingCell={(row, _rowIndex, lane) => {
        if (lane === 0)
          return (
            <HoverHint hint={nameHover(row.student)}>
              <span className="block truncate px-2 text-sm">{lastFirst(row.student)}</span>
            </HoverHint>
          )
        if (lane === 1)
          return row.lastContact === undefined ? (
            // Said in words rather than left blank. An empty cell reads as "nothing to
            // show here"; this is a fact about the year so far.
            <span className="text-muted-foreground px-2 text-xs">{contacts.grid.never}</span>
          ) : (
            <span className="px-2 text-xs tabular-nums">{formatDate(row.lastContact)}</span>
          )
        return (
          <span className="text-muted-foreground w-full px-2 text-right text-xs tabular-nums">
            {row.total === 0 ? <span className="opacity-40">0</span> : row.total}
          </span>
        )
      }}
      // The name and the press go on the cell itself, not on a span inside it: the cell is
      // what a screen reader lands on and what a test finds by its name.
      cellProps={(row, column, at) => {
        const count = row.cells[at.col] ?? 0
        const focused = cursor.focus?.row === at.row && cursor.focus.col === at.col
        return {
          'aria-label': contacts.grid.cell(
            lastFirst(row.student),
            formatFullDate(column.date),
            count,
          ),
          ...(count > 0 ? { style: { background: CELL_FILL } } : {}),
          className:
            'flex cursor-pointer items-center justify-center border-r border-b outline-none ' +
            (column.isFirstOfWeek ? 'border-l-foreground/25 border-l ' : '') +
            (focused ? 'z-10 shadow-[inset_0_0_0_2px_var(--primary)]' : ''),
          onClick: () => {
            cursor.setFocus(at)
            open(at)
          },
        }
      }}
      renderCell={(row, _column, at) => {
        const count = row.cells[at.col] ?? 0
        if (count === 0) return null
        // One contact is a dot, for the behaviors grid's reason: a "1" in every filled
        // cell turns a term into arithmetic, and a dot leaves the numbers free to mean
        // "more than once that day".
        return count === 1 ? (
          <span className="bg-foreground/70 size-1.5 rounded-full" />
        ) : (
          <span className="text-xs font-medium tabular-nums">{count}</span>
        )
      }}
    />
  )
}

function weekdayInitial(date: CalendarDate): string {
  return contacts.grid.weekdayInitial(weekdayOf(date))
}

function dayNumber(date: CalendarDate): string {
  return String(Number(date.slice(8, 10)))
}
