import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { common, lists as words } from '@/copy'
import type { ListId, StudentId } from '@/domain/ids'
import { lastFirst, nameHover } from '@/domain/names'
import type { List, ListValue } from '@/domain/schema'
import { type ListsModel, actions, listAnswer } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { HoverHint } from '../components/hover-hint'
import { DragHandle } from '../components/reorder'
import {
  type Cursor,
  type Selection,
  all as allCells,
  bounds,
  contains,
  single,
} from '../grid/selection'
import { useClipboardBridge } from '../grid/shared/clipboard-bridge'
import { useFittedSelection } from '../grid/shared/use-fitted-selection'
import { VirtualGrid } from '../grid/shared/virtual-grid'
import type { GridGeometry } from '../grid/shared/grid-geometry'
import { useForgetPlaceOnNewWork } from '../hooks/use-forget-place-on-new-work'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { listKindWord } from '../lib/list-format'
import { choiceFill } from './choice-color'
import { anchor } from '../tour/anchors'
import {
  type ListWrite,
  blockValues,
  clearPlan,
  fromTsv,
  planFromValues,
  planPaste,
  toTsv,
} from './clipboard'
import { type Move, ListCell, nextCheck } from './list-cell'

// One sticky column, the roster. A column is wide because it holds an answer rather than
// a number, and the header carries the column's name and what kind of answer it takes.
const geometry: GridGeometry = {
  rowHeight: 40,
  columnWidth: 200,
  headerHeight: 76,
  leading: [232],
}

type Props = {
  model: ListsModel
  onEditList: (list: List) => void
  // Handed down rather than committed here: the grid writes answers, and which columns a
  // class keeps in which order is its parent's business, the way Setup's panel has it.
  onReorderColumns: (ids: ListId[]) => void
  // Which list an answer was last written in, from a cell, a Delete, a cut or a paste. The
  // parent keeps it, so the grouped view opens on the list the teacher was working in.
  onWrote: (listId: ListId) => void
}

// Every column at once: students down the side, one column per list across the top, so a
// student's line across the row is everything the class keeps about them.
//
// Drawn in the shared frame, with both axes windowed like every other grid. It was a plain
// table on the grounds that a class is one row per student and a handful of columns; the
// columns are what changed that -- a class that keeps twenty things about each child has
// twenty, and the frame costs nothing to use.
//
// Driven from the keyboard the way the marks grid is, and for the reason a teacher gave:
// the answers in a column repeat, so putting one answer into twenty cells has to be a few
// keystrokes rather than twenty trips with the mouse. Arrows move a ring, shift stretches
// it into a block, Enter opens a cell and Tab goes across, and a block copies, cuts and
// pastes. The whole table is one stop on the way through the page and its cells are walked
// with the arrows -- which is why the pencil in each cell and the yes-or-no button are not
// stops of their own. See EditAction's tabIndex.
//
// Only one cell is open at a time, which the table owns rather than each cell. A check
// answers on a single press and never opens at all -- see ListCell -- so what is tracked
// here is only the typed kinds.
export function ListsGrid({ model, onEditList, onReorderColumns, onWrote }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const containerRef = useRef<HTMLDivElement>(null)
  const bridge = useClipboardBridge(containerRef)
  const [held, setSelection] = useState<Selection | null>(null)
  // The open cell, and what was typed to open it when it was opened by typing: the editor
  // starts on that character in place of the answer that was there.
  const [editing, setEditing] = useState<(Cursor & { typed?: string }) | null>(null)
  const { rows, columns } = model

  // The same move Setup's panel makes, from the screen the teacher is already on. Both
  // write sortOrder, so the two surfaces stay in step without either knowing about the
  // other.
  //
  // Where a column being moved has got to, so the frame can keep it on screen. See
  // VirtualGrid's revealColumn.
  const [movedColumn, setMovedColumn] = useState<{ index: number; nonce: number } | null>(null)
  const order = useReorder(
    columns.map((c) => c.id),
    (ids) => {
      onReorderColumns(ids as ListId[])
    },
    {
      axis: 'column',
      onMoved: (index) => {
        setMovedColumn((was) => ({ index, nonce: (was?.nonce ?? 0) + 1 }))
      },
    },
  )

  // The block, pulled back inside a grid that may have changed shape under it -- a column
  // added or removed, a student leaving the roster.
  //
  // Fitted while rendering rather than in an effect, and kept fitted. See the hook.
  const selection = useFittedSelection(held, setSelection, rows.length, columns.length)
  const focus = selection?.head ?? null

  // What the last copy or cut took, as the answers themselves rather than as text.
  //
  // This is what makes copying inside the grid exact. The clipboard carries text, because
  // that is what crosses to a spreadsheet, but a choice and a student are stored as ids
  // whose text is a label or a name -- and matching that text back is where a renamed
  // choice or two children sharing a name would go wrong. So the values are kept here and
  // the text is kept beside them; a paste whose text is the text this wrote is the app's
  // own copy coming home, and the values are used instead of being read back.
  //
  // A ref rather than a second clipboard format on purpose: whether a browser preserves a
  // private mime type through a real copy and paste is not something this can find out,
  // and a mechanism that works in a test and not in the app would be worse than none.
  const copied = useRef<{ text: string; block: (ListValue | undefined)[][] } | null>(null)

  // Whether a press is still down, so that moving onto another cell stretches the block
  // rather than doing nothing. A ref rather than state: it changes on every cell the
  // pointer crosses, and redrawing the table for each one would make the drag stutter.
  const dragging = useRef(false)

  // A half-typed answer holds off taking up another device's copy. See the hook.
  useHoldWhileBusy(editing !== null)
  // And if work arrived anyway, the rows may no longer mean what they meant. The block goes
  // as well as the open cell: a row that is now a different child would take the next
  // Delete or paste, which is the whole reason the hook exists.
  useForgetPlaceOnNewWork(
    useCallback(() => {
      setEditing(null)
      setSelection(null)
    }, []),
  )

  const clamp = useCallback(
    (at: Cursor): Cursor => ({
      row: Math.max(0, Math.min(rows.length - 1, at.row)),
      col: Math.max(0, Math.min(columns.length - 1, at.col)),
    }),
    [rows.length, columns.length],
  )

  // Bringing the ring into view is the frame's now. This grid used to ask the browser to
  // scroll to the focused element, which was right while it drew every cell and is wrong
  // twice over now that both axes are windowed: the element is not in the page at all
  // once it leaves the window, and scrollIntoView knows nothing about the roster column
  // sitting on top of the content, so where it did find the cell it put it underneath.
  // See VirtualGrid's focus.

  const moveFocus = useCallback(
    (at: Cursor) => {
      if (rows.length === 0 || columns.length === 0) return
      setSelection(single(clamp(at)))
    },
    [clamp, rows.length, columns.length],
  )

  // Move the far end of the block, keeping the anchor where it was. With nothing selected
  // yet there is no anchor to keep, so this is the same as moving.
  const extendFocus = useCallback(
    (at: Cursor) => {
      if (rows.length === 0 || columns.length === 0) return
      const next = clamp(at)
      setSelection((current) =>
        current === null ? single(next) : { anchor: current.anchor, head: next },
      )
    },
    [clamp, rows.length, columns.length],
  )

  // A drag ends wherever the button is let go, which is often outside the grid -- off the
  // bottom of a long class, or over the page around it. Watched on the window rather than
  // on the table for exactly that reason: a mouseup the table never sees would otherwise
  // leave the drag armed, and the next cell the pointer crossed would stretch the block
  // without anything being pressed.
  useEffect(() => {
    const stop = () => {
      dragging.current = false
    }
    window.addEventListener('mouseup', stop)
    return () => {
      window.removeEventListener('mouseup', stop)
    }
  }, [])

  // A whole block's worth of answers as one undo step. Nothing to write is no commit at
  // all, so a Delete over cells that were already empty does not put a step on the history
  // that appears to do nothing.
  const applyWrites = (writes: ListWrite[]) => {
    if (writes.length === 0) return
    commit((d, at) => {
      for (const w of writes) {
        if (w.value === undefined) actions.clearListAnswer(d, w.listId, w.studentId, at)
        else actions.setListAnswer(d, w.listId, w.studentId, w.value, at)
      }
    })
    const last = writes.at(-1)
    if (last !== undefined) onWrote(last.listId)
  }

  // What a paste landed, said after the fact rather than asked first, like every other
  // change here: it has happened and one Ctrl+Z takes the whole of it back.
  const report = (plan: { writes: ListWrite[]; skipped: string[] }) => {
    applyWrites(plan.writes)
    const first = plan.skipped[0]
    if (plan.writes.length === 0 && first === undefined) return
    if (plan.writes.length === 0 && first !== undefined) {
      toast.error(words.clipboard.nothingToPaste)
      return
    }
    const pasted = words.clipboard.pasted(plan.writes.length)
    if (first === undefined) toast.success(pasted)
    else toast.warning(`${pasted} ${words.clipboard.skipped(plan.skipped.length, first)}`)
  }

  // The same three-state cycle the cell's own button runs, through the one function that
  // decides it, so the ring and the mouse cannot come to disagree about what No turns into.
  const cycleCheck = (list: List, studentId: StudentId) => {
    applyWrites([
      { listId: list.id, studentId, value: nextCheck(listAnswer(gb, list.id, studentId)) },
    ])
  }

  const startEdit = (at: Cursor, typed?: string) => {
    if (rows[at.row] === undefined || columns[at.col] === undefined) return
    // Editing is always one cell, so opening a cell collapses the block onto it. That is
    // what a spreadsheet does when you start typing over a selection.
    setSelection(single(at))
    setEditing(typed === undefined ? at : { ...at, typed })
  }

  // Where the ring goes when an editor finishes, and the focus with it: the box that had
  // the keyboard is about to be taken off the screen, so without this the next key would
  // reach the page rather than the grid.
  const finishEdit = (at: Cursor, then: Move) => {
    setEditing(null)
    containerRef.current?.focus()
    if (then === 'down') moveFocus({ row: at.row + 1, col: at.col })
    if (then === 'right') moveFocus({ row: at.row, col: at.col + 1 })
  }

  const onCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    const text = toTsv(gb, model, selection)
    e.clipboardData.setData('text/plain', text)
    copied.current = { text, block: blockValues(gb, model, selection) }
    e.preventDefault()
  }

  const onCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    const text = toTsv(gb, model, selection)
    e.clipboardData.setData('text/plain', text)
    copied.current = { text, block: blockValues(gb, model, selection) }
    applyWrites(clearPlan(gb, model, selection))
    e.preventDefault()
  }

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    // This grid's own copy, coming back. Put in as the answers it took rather than read out
    // of the text, which is what makes moving a column of seating groups exact.
    const held = copied.current
    if (held !== null && held.text === text) {
      report(planFromValues(model, selection, held.block))
      return
    }
    const cells = fromTsv(text)
    if (cells.length === 0) return
    report(planPaste(gb, model, selection, cells))
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null) return
    // Copy, cut and paste still arrive as clipboard events on the container, which is what
    // lets them reach the real clipboard. This only makes WebKit send them. See the bridge.
    bridge.onKeyDown(e, selection !== null)
    // Ctrl+A before the modifier guard below sends every other chord to the browser.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      const everything = allCells(rows.length, columns.length)
      if (everything === null) return
      setSelection(everything)
      e.preventDefault()
      return
    }
    if (selection === null || focus === null) {
      // Tab with nothing selected is how a teacher leaves the grid again, so it is left to
      // the browser rather than taken to mean the first cell.
      if (e.key === 'Tab') return
      if (rows.length > 0 && columns.length > 0) {
        moveFocus({ row: 0, col: 0 })
        e.preventDefault()
      }
      return
    }
    const row = rows[focus.row]
    const list = columns[focus.col]
    if (row === undefined || list === undefined) return

    // Arrows either move the block or stretch it, which is the whole of what shift means in
    // a spreadsheet.
    const go = (to: Cursor) => {
      if (e.shiftKey) extendFocus(to)
      else moveFocus(to)
    }
    switch (e.key) {
      case 'ArrowDown':
        go({ row: focus.row + 1, col: focus.col })
        break
      case 'ArrowUp':
        go({ row: focus.row - 1, col: focus.col })
        break
      case 'ArrowRight':
        go({ row: focus.row, col: focus.col + 1 })
        break
      case 'ArrowLeft':
        go({ row: focus.row, col: focus.col - 1 })
        break
      case 'Tab': {
        // Tab keeps its own meaning: it walks one cell at a time whether or not shift is
        // held, because shift+Tab already means backwards. Past either end of a row it is
        // left to the browser, which is how the teacher gets out of the grid.
        const next = focus.col + (e.shiftKey ? -1 : 1)
        if (next < 0 || next >= columns.length) return
        moveFocus({ row: focus.row, col: next })
        break
      }
      case 'Enter':
      case 'F2':
        // A yes-or-no column has no editor to open, so Enter is the press its button takes
        // and the ring stays where it is. Every other kind opens.
        if (list.input.kind === 'check') cycleCheck(list, row.student.id)
        else startEdit(focus)
        break
      case ' ':
        // Space answers a check too, since that is what a button does, and does nothing
        // anywhere else rather than scrolling the page out from under the ring.
        if (list.input.kind === 'check') cycleCheck(list, row.student.id)
        break
      case 'Delete':
      case 'Backspace':
        applyWrites(clearPlan(gb, model, selection))
        break
      case 'Escape':
        setSelection(null)
        containerRef.current?.blur()
        break
      default: {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        // Typing over a cell opens it on what was typed, for the two kinds that take typing.
        // The pickers cannot: a letter is not one of a set of choices, and a column of
        // children's names is not something a character stands for.
        //
        // The character is carried in, and replaces the answer that was there. It used to
        // open the box on the old answer and drop the key, so a teacher who pressed a cell
        // and typed 12 got a box that had lost the 1.
        //
        // A number column starts on what a number can start with. A letter there would open
        // a box holding something that cannot be saved.
        if (e.key.length !== 1) return
        if (list.input.kind === 'text') startEdit(focus, e.key)
        else if (list.input.kind === 'number' && /[0-9.-]/.test(e.key)) startEdit(focus, e.key)
        else return
      }
    }
    e.preventDefault()
  }

  return (
    <VirtualGrid
      label={common.lists}
      rows={rows}
      columns={columns}
      geometry={geometry}
      focus={focus}
      block={selection === null ? null : bounds(selection)}
      revealColumn={movedColumn}
      scrollerRef={containerRef}
      inScroller={bridge.element}
      rowKey={(row) => row.student.id}
      columnKey={(column) => column.id}
      scroller={{
        // Named so tests can find the scroller, as the marks grid's is.
        'data-lists-scroller': '',
        tabIndex: 0,
        onKeyDown,
        onCopy,
        onCut,
        onPaste,
        ...anchor('lists-grid'),
      }}
      renderLeadingHeader={() => (
        <span className="truncate px-2 py-1 text-left font-medium">{common.student}</span>
      )}
      columnHeaderProps={(_list, i) => ({ ...order.row(i) })}
      renderColumnHeader={(list, i) => (
        <span
          className="data-[over=after]:border-r-primary data-[over=before]:border-l-primary bg-card block h-full border-r border-b p-2 text-left align-top data-[over=after]:border-r-2 data-[over=before]:border-l-2"
          // The column's own color, drawn the way the grades grid draws an assignment's: a
          // 3px band along the top and the faintest tint under it. The color was settable
          // in the editor and shown nowhere, which made it read as a setting that did not
          // work.
          style={
            list.color === undefined
              ? undefined
              : {
                  borderTop: `3px solid ${list.color}`,
                  background: `color-mix(in srgb, ${list.color} 12%, var(--card))`,
                }
          }
        >
          {/* The grip sits outside the hint, not inside it: a tooltip trigger wrapping the
              drag source swallows the press.

              Out of the flow and shown on hover, so a column keeps the whole of its width
              for its name. In the flow it took a grip's worth off every heading, and the
              names here are long enough that the ones that mattered were the ones that
              lost a word.

              Opacity rather than hidden, and revealed by focus as well as by hover: it
              stays in the tab order either way, so a teacher working from the keyboard can
              still reach it and see where they are. */}
          <span className="group/head relative block">
            <DragHandle
              className="bg-card/80 absolute -top-0.5 right-0 z-10 rounded opacity-0 transition-opacity group-hover/head:opacity-100 focus-visible:opacity-100"
              {...order.handle(i, list.name)}
            />
            <HoverHint hint={list.note}>
              <button
                type="button"
                className="hover:text-primary block max-w-full text-left"
                onClick={() => {
                  onEditList(list)
                }}
              >
                <span className="line-clamp-2 font-medium">
                  {list.symbol === undefined ? list.name : `${list.symbol} ${list.name}`}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {words.kind[listKindWord(list)]}
                </span>
              </button>
            </HoverHint>
          </span>
        </span>
      )}
      renderLeadingCell={(row) => (
        <HoverHint hint={nameHover(row.student)}>
          <span className="block truncate px-2 text-sm">{lastFirst(row.student)}</span>
        </HoverHint>
      )}
      cellProps={(row, list, at) => {
        const open = editing?.row === at.row && editing.col === at.col
        const focused = focus?.row === at.row && focus.col === at.col
        const selected = selection !== null && contains(selection, at.row, at.col)
        const fill = open
          ? undefined
          : choiceFill(gb, list, listAnswer(gb, list.id, row.student.id))
        return {
          'aria-selected': selected,
          ...(focused ? { 'data-focused': '' } : {}),
          ...(selected ? { 'data-selected': '' } : {}),
          // select-none so dragging across the grid stretches the block rather than
          // highlighting the answers as text.
          className:
            'relative flex items-center border-r border-b select-none' +
            (focused ? ' z-10 shadow-[inset_0_0_0_2px_var(--primary)]' : ''),
          // The answer's own color, on the cell rather than on what is drawn inside it. A
          // row is as tall as its tallest cell and this one centers what it holds, so a
          // colored block of its own height left a pale strip above and below that read as
          // a border round the answer. Dropped while the cell is open, because an editor
          // brings its own surface.
          ...(fill === undefined ? {} : { style: { background: fill } }),
          // The press moves the ring without taking the focus off the scroller, which is
          // what keeps the next key coming here. It does not stop the click, so the pencil
          // and the yes-or-no button still answer to a mouse.
          //
          // An open cell is left entirely alone. Everything inside an editor is reached by
          // pressing it -- a box to type in, a choice in a list, the Done button -- and
          // holding the focus on the scroller would mean the teacher's typing went to the
          // grid instead of to the box they clicked.
          onMouseDown: (e: React.MouseEvent) => {
            if (open || e.button !== 0) return
            e.preventDefault()
            // Shift stretches to here from wherever the block was anchored; a plain press
            // starts a new one and arms a drag.
            if (e.shiftKey) extendFocus(at)
            else {
              dragging.current = true
              moveFocus(at)
            }
            containerRef.current?.focus()
          },
          // Dragging across the grid stretches the block to wherever the pointer has
          // reached, which is how a teacher selects a column without holding shift. Only
          // while a press is down: without that check, merely moving the pointer over the
          // grid would drag the block around.
          onMouseEnter: () => {
            if (dragging.current) extendFocus(at)
          },
          // A double press opens a cell as a shortcut for anybody who expects a spreadsheet
          // to work that way. The press on the cell itself is gone: the pencil is what
          // opens one now, and a cell that also opened on any press would put a popover on
          // the screen every time a teacher clicked to read a row.
          onDoubleClick: () => {
            setEditing(at)
          },
        }
      }}
      renderCell={(row, list, at) => {
        const open = editing?.row === at.row && editing.col === at.col
        const focused = focus?.row === at.row && focus.col === at.col
        const selected = selection !== null && contains(selection, at.row, at.col)
        return (
          <>
            {/* The block's tint, as an overlay rather than a background, because a column
                carries its own color. The ring cell is left clear: its ring already says
                where it is, and tinting it too would hide which end of the block moves. */}
            {selected && !focused && (
              <span className="bg-primary/12 pointer-events-none absolute inset-0" />
            )}
            <ListCell
              list={list}
              studentId={row.student.id}
              editing={open}
              {...(open && editing.typed !== undefined ? { typed: editing.typed } : {})}
              commitOnTab
              onWrote={() => {
                onWrote(list.id)
              }}
              onEdit={() => {
                setEditing(at)
              }}
              onDone={(then) => {
                finishEdit(at, then ?? 'stay')
              }}
            />
          </>
        )
      }}
    />
  )
}
