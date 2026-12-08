import { useCallback, useRef, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'

import { benchmarks, common, present } from '@/copy'
import {
  bandFor,
  bandsFor,
  benchmarkResultFor,
  benchmarkText,
  parseBenchmarkInput,
  scoreText,
} from '@/domain/compute'
import { lastFirst, nameHover } from '@/domain/names'
import type { Benchmark, BenchmarkWindow } from '@/domain/schema'
import { type BenchmarkGridModel, actions } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { useForgetPlaceOnNewWork } from '../hooks/use-forget-place-on-new-work'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { HoverHint } from '../components/hover-hint'
import { useGridCursor, within } from '../grid/shared/grid-cursor'
import type { GridGeometry, GridSpan } from '../grid/shared/grid-geometry'
import { VirtualGrid } from '../grid/shared/virtual-grid'
import { formatDate } from '../lib/format'
import { anchor } from '../tour/anchors'
import { bandFill } from './band-color'

type Props = {
  benchmark: Benchmark
  model: BenchmarkGridModel
  onEditWindow: (window: BenchmarkWindow) => void
}

type Editing = GridSpan & { text: string }

// One sticky column, the roster. The sittings are wider than a day column because each
// carries a label and a date rather than a number. The header is tall enough for a label on
// two lines, the date, and the mark for a sitting with its own ranges under both.
const geometry: GridGeometry = {
  rowHeight: 40,
  columnWidth: 160,
  headerHeight: 88,
  leading: [232],
}

// One test's results: students down the side, one column per sitting across the top, so a
// student's line across the row is their progress through the year.
//
// Keyboard mirrors the grades grid as closely as the shape allows: arrows move, typing
// starts an edit, Enter commits and moves down, Tab commits and moves right, Delete clears
// the result. What a cell shows is the raw score, because that is the number the screener
// handed the teacher; the band it lands in is the color and the hover.
export function BenchmarkGrid({ benchmark, model, onEditWindow }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const [editing, setEditingState] = useState<Editing | null>(null)
  // Mirrors the editing state so the input's blur cannot commit a stale value.
  const editingRef = useRef<Editing | null>(null)
  // The scroller, so that closing an editor can hand the keyboard back. The input the
  // teacher was typing in is about to be taken off the screen, and without this the next
  // arrow or digit reaches the page instead of the grid and they have to tab back in for
  // every score.
  const scrollerRef = useRef<HTMLDivElement>(null)
  const { rows, columns } = model
  // Work the app has not been given yet. See useHoldWhileBusy.
  useHoldWhileBusy(editing !== null)

  const setEditing = (next: Editing | null) => {
    editingRef.current = next
    setEditingState(next)
  }

  const cellText = (at: GridSpan): string => {
    const row = rows[at.row]
    const window = columns[at.col]
    if (row === undefined || window === undefined) return ''
    const result = benchmarkResultFor(gb, row.student.id, window.id)
    return result === undefined ? '' : scoreText(result.score, benchmark.scoreFormat)
  }

  const clearCell = (at: GridSpan) => {
    const row = rows[at.row]
    const window = columns[at.col]
    if (row === undefined || window === undefined) return
    commit((d, when) => {
      actions.applyBenchmarkInput(d, row.student.id, window.id, { kind: 'clear' }, when)
    })
  }

  // Everything the shared cursor does not: opening an edit, and clearing a cell. The
  // arrows and the ends of the row are the same keys they are in every other grid.
  const cursor = useGridCursor({
    rows: rows.length,
    columns: columns.length,
    rest: (e, at) => {
      // The input sits inside the cell, so its keystrokes reach the grid. Without this the
      // second character typed would be read as a fresh start and replace the first.
      if (editing !== null) return false
      if (e.key === 'Enter') {
        setEditing({ ...at, text: cellText(at) })
        return true
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        clearCell(at)
        return true
      }
      // A printable character starts the edit with that character already in it.
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setEditing({ ...at, text: e.key })
        return true
      }
      return false
    },
  })
  const { setFocus } = cursor

  const commitEdit = (at: Editing, then: 'down' | 'right' | 'stay') => {
    const row = rows[at.row]
    const window = columns[at.col]
    setEditing(null)
    if (row === undefined || window === undefined) return
    const bands = bandsFor(benchmark, window)
    const parsed = parseBenchmarkInput(
      at.text,
      bands,
      benchmark.max,
      benchmark.unit,
      benchmark.lowerIsBetter,
      benchmark.scoreFormat,
    )
    if (parsed.isErr()) {
      toast.error(parsed.error.message)
      return
    }
    const input = parsed.value
    commit((d, when) => {
      actions.applyBenchmarkInput(d, row.student.id, window.id, input, when)
    })
    const to =
      then === 'down'
        ? { row: at.row + 1, col: at.col }
        : then === 'right'
          ? { row: at.row, col: at.col + 1 }
          : at
    setFocus(within(to, rows.length, columns.length))
    scrollerRef.current?.focus()
  }

  // And if work did arrive, the rows may not mean what they meant. See the hook.
  useForgetPlaceOnNewWork(
    useCallback(() => {
      setFocus(null)
      editingRef.current = null
      setEditingState(null)
    }, [setFocus]),
  )

  return (
    <VirtualGrid
      label={common.benchmarks}
      rows={rows}
      columns={columns}
      geometry={geometry}
      focus={cursor.focus}
      rowKey={(row) => row.student.id}
      columnKey={(column) => column.id}
      scrollerRef={scrollerRef}
      scroller={{
        tabIndex: 0,
        onKeyDown: cursor.onKeyDown,
        ...anchor('benchmarks-grid'),
      }}
      renderLeadingHeader={() => (
        <span className="truncate px-2 py-1 text-left font-medium">{common.student}</span>
      )}
      renderColumnHeader={(column) => (
        <HoverHint
          hint={benchmarks.gridColumn.hover(
            column.label,
            formatDate(column.givenDate),
            column.bands !== undefined,
          )}
        >
          <span className="bg-card block h-full border-r border-b p-2 text-left align-top">
            <button
              type="button"
              className="hover:text-primary block max-w-full text-left"
              onClick={() => {
                onEditWindow(column)
              }}
            >
              <span className="line-clamp-2 font-medium">{column.label}</span>
              <span className="text-muted-foreground block text-xs">
                {formatDate(column.givenDate)}
              </span>
              {/* Marked, because which ranges a column was scored against is the
                  difference between "at benchmark" and not. The same symbol the list view
                  puts on such a session, so the two views mark it alike. */}
              {column.bands !== undefined && (
                <span className="text-muted-foreground mt-0.5 flex items-center">
                  <SlidersHorizontal className="size-3" aria-hidden />
                  <span className="sr-only">{benchmarks.ownRanges}</span>
                </span>
              )}
            </button>
          </span>
        </HoverHint>
      )}
      renderLeadingCell={(row) => (
        <HoverHint hint={nameHover(row.student)}>
          <span className="block truncate px-2 text-sm">{lastFirst(row.student)}</span>
        </HoverHint>
      )}
      cellProps={(row, column, at) => {
        const result = benchmarkResultFor(gb, row.student.id, column.id)
        const band =
          result === undefined ? undefined : bandFor(bandsFor(benchmark, column), result.score)
        const isEditing = editing !== null && editing.row === at.row && editing.col === at.col
        const isFocused = cursor.focus?.row === at.row && cursor.focus.col === at.col
        return {
          className:
            'relative border-r border-b text-right tabular-nums outline-none ' +
            (isFocused && !isEditing ? 'z-10 shadow-[inset_0_0_0_2px_var(--primary)]' : ''),
          ...(band === undefined ? {} : { style: { background: bandFill(band) } }),
          // Pressing a cell is what puts the ring on it. On the press rather than the
          // click, so the ring is already on this cell by the time a double press opens
          // the editor -- and because without it the ring stayed wherever it was and the
          // score a teacher typed after pressing a cell was written against whichever
          // child the ring had been left on.
          onMouseDown: () => {
            cursor.setFocus(at)
          },
          onDoubleClick: () => {
            setEditing({ ...at, text: cellText(at) })
          },
        }
      }}
      renderCell={(row, column, at) => {
        const result = benchmarkResultFor(gb, row.student.id, column.id)
        const isEditing = editing !== null && editing.row === at.row && editing.col === at.col
        if (isEditing)
          return (
            <input
              autoFocus
              className="h-full w-full bg-transparent px-2 text-right outline-none"
              aria-label={benchmarks.cell.editing(lastFirst(row.student), column.label)}
              value={editing.text}
              onChange={(e) => {
                setEditing({ ...at, text: e.target.value })
              }}
              onKeyDown={(e) => {
                // The grid is one key handler now, so what the editor takes it has to keep.
                e.stopPropagation()
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitEdit({ ...at, text: editing.text }, 'down')
                } else if (e.key === 'Tab') {
                  e.preventDefault()
                  commitEdit({ ...at, text: editing.text }, 'right')
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setEditing(null)
                  setFocus(at)
                  scrollerRef.current?.focus()
                }
              }}
              onBlur={() => {
                // Committing on blur keeps a half-typed score from vanishing.
                const current = editingRef.current
                if (current !== null) commitEdit(current, 'stay')
              }}
            />
          )
        // The score and what the teacher wrote about it, a line each. They were one string
        // joined with a middot, because a native tooltip cannot break a line.
        const hint =
          result === undefined
            ? undefined
            : present([
                benchmarkText(
                  bandsFor(benchmark, column),
                  benchmark.unit,
                  result.score,
                  benchmark.scoreFormat,
                ),
                result.note === '' ? undefined : result.note,
              ])
        return (
          <HoverHint hint={hint}>
            <span className="flex h-full w-full items-center justify-end px-2">
              {result === undefined ? '' : scoreText(result.score, benchmark.scoreFormat)}
              {result?.note !== undefined && (
                <span
                  aria-label={benchmarks.cell.hasNote}
                  className="bg-primary/60 absolute bottom-0.5 left-1 size-1.5 rounded-full"
                />
              )}
            </span>
          </HoverHint>
        )
      }}
    />
  )
}
