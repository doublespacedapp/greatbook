import { useCallback } from 'react'

import { behaviors, common } from '@/copy'
import { type CalendarDate, weekdayOf } from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import { lastFirst, nameHover } from '@/domain/names'
import type { BehaviorGridModel } from '@/store'

import { HoverHint } from '../components/hover-hint'
import type { GridGeometry, GridSpan } from '../grid/shared/grid-geometry'
import { useGridCursor } from '../grid/shared/grid-cursor'
import { VirtualGrid } from '../grid/shared/virtual-grid'
import { useForgetPlaceOnNewWork } from '../hooks/use-forget-place-on-new-work'
import { formatFullDate } from '../lib/format'
import { anchor } from '../tour/anchors'
import { cellFill, kindStroke } from './kind-color'

type Props = {
  model: BehaviorGridModel
  onOpenDay: (studentId: StudentId, date: CalendarDate) => void
}

// Name and total. The contacts grid is this grid with one more sticky column; both are
// laid out by the frame, which chains the offsets.
const geometry: GridGeometry = {
  rowHeight: 36,
  columnWidth: 44,
  headerHeight: 44,
  leading: [208, 80],
}

// A term at a glance: students down the side, one column per day across the top, so a row
// read left to right is how a child's term has gone.
//
// A cell holds a count and a color, not the records themselves. What happened is a
// sentence, and a sentence does not fit in a column narrow enough to show a whole term at
// once; the cell says that something happened and of what kind, and opens the day.
export function BehaviorGrid({ model, onOpenDay }: Props) {
  const { rows, columns } = model

  const open = (at: GridSpan) => {
    const row = rows[at.row]
    const column = columns[at.col]
    if (row === undefined || column === undefined) return
    onOpenDay(row.student.id, column.date)
  }

  // Arrows and the ends of the row come from the shared cursor. Enter opens the day, which
  // is the one key that means anything particular here: nothing types into a cell, because
  // a record needs a behavior chosen from a list and there is no character that stands for
  // one.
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
  // let go of, because a row that means a different child is a row that opens the wrong
  // child's day. See the hook.
  const { setFocus } = cursor
  useForgetPlaceOnNewWork(
    useCallback(() => {
      setFocus(null)
    }, [setFocus]),
  )

  return (
    <VirtualGrid
      label={common.behaviors}
      rows={rows}
      columns={columns}
      geometry={geometry}
      focus={cursor.focus}
      rowKey={(row) => row.student.id}
      columnKey={(column) => column.date}
      scroller={{
        tabIndex: 0,
        onKeyDown: cursor.onKeyDown,
        ...anchor('behaviors-grid'),
      }}
      renderLeadingHeader={(lane) => (
        // The total sits beside the name and sticky with it, the way the grades grid keeps
        // the course grade beside the roster: the row's total is what a teacher reads
        // first, and scrolling into November should not take it off the screen.
        <span className="truncate px-2 py-1 text-left font-medium">
          {lane === 0 ? common.student : behaviors.grid.total}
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
            {/* The one size in the app off the scale, and deliberately: two lines have to
                fit in a 44px column header, and the weekday initial has to stay quieter
                than the date under it. text-xs for both makes them compete. */}
            <span className="text-muted-foreground block text-[0.6rem] leading-tight">
              {weekdayInitial(column.date)}
            </span>
            <span className="block text-xs tabular-nums">{dayNumber(column.date)}</span>
          </span>
        </HoverHint>
      )}
      renderLeadingCell={(row, _rowIndex, lane) =>
        lane === 0 ? (
          <HoverHint hint={nameHover(row.student)}>
            <span className="block truncate px-2 text-sm">{lastFirst(row.student)}</span>
          </HoverHint>
        ) : (
          <span className="text-muted-foreground w-full px-2 text-right text-xs tabular-nums">
            <RowTotal interfering={row.interfering} desired={row.desired} />
          </span>
        )
      }
      // The name and the press go on the cell itself rather than on a span inside it: the
      // cell is what a screen reader lands on and what a test finds by its name.
      cellProps={(row, column, at) => {
        const cell = row.cells[at.col] ?? { records: 0, interfering: 0, desired: 0 }
        const focused = cursor.focus?.row === at.row && cursor.focus.col === at.col
        return {
          'aria-label': cellLabel(lastFirst(row.student), column.date, cell),
          style: { background: cellFill(cell.interfering, cell.desired) },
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
        // How many things happened, which a record naming several behaviors adds one to.
        // The two kind counts that paint the cell need not add up to it.
        const total = row.cells[at.col]?.records ?? 0
        if (total === 0) return null
        // One record is a dot. A "1" in every cell across a term turns the busy days into
        // arithmetic; a dot leaves the numbers free to mean "more than usual".
        return total === 1 ? (
          <span className="bg-foreground/70 size-1.5 rounded-full" />
        ) : (
          <span className="text-xs font-medium tabular-nums">{total}</span>
        )
      }}
    />
  )
}

function RowTotal({ interfering, desired }: { interfering: number; desired: number }) {
  if (interfering === 0 && desired === 0) return <span className="opacity-40">0</span>
  return (
    <span className="flex items-center justify-end gap-1.5">
      {interfering > 0 && <Count n={interfering} kind="interfering" />}
      {desired > 0 && <Count n={desired} kind="desired" />}
    </span>
  )
}

function Count({ n, kind }: { n: number; kind: 'interfering' | 'desired' }) {
  return (
    <span className="flex items-center gap-0.5">
      <span
        className="inline-block size-1.5 rounded-full"
        style={{ background: kindStroke[kind] }}
      />
      {n}
    </span>
  )
}

function weekdayInitial(date: CalendarDate): string {
  return behaviors.grid.weekdayInitial(weekdayOf(date))
}

function dayNumber(date: CalendarDate): string {
  return String(Number(date.slice(8, 10)))
}

function cellLabel(
  name: string,
  date: CalendarDate,
  cell: { interfering: number; desired: number },
): string {
  return behaviors.grid.cell(name, formatFullDate(date), cell.interfering, cell.desired)
}
