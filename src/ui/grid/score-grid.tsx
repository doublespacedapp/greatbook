import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageSquare } from 'lucide-react'
import { toast } from 'sonner'

import { common, grid } from '@/copy'
import { lateDeduction, parseScoreInput } from '@/domain/compute'
import { type AssignmentId, scoreKey } from '@/domain/ids'
import { lastFirst, nameHover } from '@/domain/names'
import type { Assignment, Section } from '@/domain/schema'
import { type GridModel, type HeaderColor, actions, selectTerms } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DragHandle } from '../components/reorder'
import { Button } from '../components/ui/button'
import { useReorder } from '../hooks/use-reorder'
import { useForgetPlaceOnNewWork } from '../hooks/use-forget-place-on-new-work'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { type ResolvedGradeFilters, rangeLabel } from '../lib/date-range'
import { editableScoreText, hasScoreHover, scoreHover } from '../lib/score-format'
import { standardName, standardShort } from '../lib/standard-text'
import { anchor } from '../tour/anchors'
import { CELL_W, Cell, ROW_H, cellClassName, scoreLook } from './cell'
import { type CellRect, type HintContent, CellHints } from './cell-hints'
import { type CellMenuTarget, CellMenu, CommentDialog } from './cell-menu'
import {
  type PasteWrite,
  clearPlan,
  fromTsv,
  markPlan,
  nextLate,
  planPaste,
  toTsv,
} from './clipboard'
import { GradeCell, HeaderCell, SummaryCell } from './grid-cells'
import {
  type Cursor,
  type Selection,
  all as allCells,
  bounds,
  contains,
  isSingle,
  single,
} from './selection'

import { GRADE_W, HEAD_H, NAME_W } from './grid-geometry'
import { useClipboardBridge } from './shared/clipboard-bridge'
import type { GridGeometry } from './shared/grid-geometry'
import { useFittedSelection } from './shared/use-fitted-selection'
import { VirtualGrid } from './shared/virtual-grid'

type Focus = Cursor
type Editing = Focus & { text: string }

type Props = {
  section: Section
  model: GridModel
  filters: ResolvedGradeFilters
  headerColor: HeaderColor
  shadeByPerformance: boolean
  cellHints: boolean
  onEditAssignment: (assignment: Assignment) => void
  // Where in the toolbar the Comment button is drawn. The button lives here because the
  // cell it acts on does; the toolbar only gives it a place.
  commentSlot?: HTMLElement | null
}

// How long a teacher has to stay on a cell before it explains itself. Long enough that
// entering a column of scores never raises the panel at all, short enough that stopping
// to think about one brings it up.
const HINT_DELAY_MS = 500

// The spreadsheet. Rows are virtualized; the name and grade columns and the header
// row stay put while the rest scrolls. Keyboard: arrows move, typing starts an edit,
// Enter commits and moves down, Tab commits and moves right, M/X/L mark missing,
// excused, late; Delete clears. Right-click a cell for the same as a menu.
//
// A block of cells can be selected as well as a single one -- shift with the arrows,
// shift+click, or click and drag, and Ctrl+A for the lot -- and then Delete, M, X and L
// act on the whole block, as do Ctrl+C, Ctrl+X and Ctrl+V. Whatever the block, one
// keypress is one undo step: every cell it touches goes into a single commit, so a paste
// over thirty scores comes back with one Ctrl+Z rather than thirty.
export function ScoreGrid({
  section,
  model,
  filters,
  headerColor,
  shadeByPerformance,
  cellHints,
  onEditAssignment,
  commentSlot,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const terms = selectTerms(gb, section.id)
  const containerRef = useRef<HTMLDivElement>(null)
  const bridge = useClipboardBridge(containerRef)
  const footerRef = useRef<HTMLDivElement>(null)
  const [held, setSelection] = useState<Selection | null>(null)
  const [editing, setEditingState] = useState<Editing | null>(null)
  const [menu, setMenu] = useState<CellMenuTarget | null>(null)
  const [commenting, setCommenting] = useState<CellMenuTarget | null>(null)
  // A mark being typed is work the app has not been given yet, so nothing is taken up
  // from another computer until it has been.
  useHoldWhileBusy(editing !== null || commenting !== null)
  // And if work did arrive, the rows may not mean what they meant. See the hook.
  useForgetPlaceOnNewWork(
    useCallback(() => {
      setSelection(null)
      setEditingState(null)
      setMenu(null)
      setCommenting(null)
    }, []),
  )
  // Where the panel is pointing and what it is saying, and null while there is nothing to
  // explain. Set on a timer rather than with the pointer or the focus, so moving down a
  // column never raises it.
  // The cell under the ring, which carries the controls, and the cell under the pointer,
  // which carries whatever is already marked on it. Two panels, because a teacher reads one
  // while pointing at the other.
  const [ringHint, setRingHint] = useState<{
    rect: CellRect
    content: HintContent | undefined
  } | null>(null)
  const [hoverHint, setHoverHint] = useState<{ rect: CellRect; content: HintContent } | null>(null)
  const ringTimer = useRef<number | undefined>(undefined)
  const hoverTimer = useRef<number | undefined>(undefined)
  // What the pointer is resting on, and a way to ask again what should be said about it.
  //
  // A function rather than the words, because the words go stale. A teacher types a score
  // into the cell their pointer is already on and presses Enter: the pointer never moves,
  // so no mouseenter fires, and a remembered sentence would go on describing the mark that
  // was there before. Asked again after every change -- see the effect below -- the panel
  // says what the cell says.
  //
  // This was hidden until the grid moved onto the shared frame. Opening a cell for editing
  // used to replace its element, so the pointer landed on a new one and the hover was
  // taken again by accident; now the cell stays put and only its contents change.
  const hoverRef = useRef<{ el: HTMLElement; describe: () => HintContent | undefined } | null>(null)
  // The gradebook as it is now, for a description asked long after it was handed over.
  const gbRef = useRef(gb)
  // True between mousedown on a cell and the next mouseup anywhere, which is what turns
  // a move of the mouse across cells into a block rather than a series of clicks.
  const draggingRef = useRef(false)
  const { rows, columns } = model

  // The block, pulled back inside a grid that changed shape under it, and kept that way.
  // See the hook: fitting only while drawing shows the right block and remembers the
  // wrong one.
  const selection = useFittedSelection(held, setSelection, rows.length, columns.length)
  // The moving end of the block: the cell with the ring, and the one every key that acts
  // on a single cell still acts on.
  const focus = selection?.head ?? null
  // Mirrors the editing state so the input's blur cannot commit a stale value.
  const editingRef = useRef<Editing | null>(null)
  const setEditing = (next: Editing | null) => {
    editingRef.current = next
    setEditingState(next)
  }

  // The order the columns are drawn in, which is the teacher's own. The same hook every
  // reorderable list uses, turned sideways -- see use-reorder.
  //
  // The ids handed back are only the columns the filters left on screen, and applyOrder
  // renumbers exactly the rows it is given, so work filtered out keeps the place it had.
  //
  // Where a column being moved has got to, so the frame can keep it on screen. See
  // VirtualGrid's revealColumn: the columns are windowed, and a grip walked off the edge
  // of the window is a grip that unmounts mid-move.
  const [movedColumn, setMovedColumn] = useState<{ index: number; nonce: number } | null>(null)
  const columnOrder = useReorder(
    columns.map((c) => c.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderAssignments(d, section.id, ids as AssignmentId[], at)
      })
    },
    {
      axis: 'column',
      onMoved: (index) => {
        setMovedColumn((was) => ({ index, nonce: (was?.nonce ?? 0) + 1 }))
      },
    },
  )

  const policy = section.gradingPolicy
  const masteryScale =
    policy.masteryScaleId === undefined ? undefined : gb.scales[policy.masteryScaleId]
  // In Standards mode the summary column only means something for one standard. A rollup
  // is one standard's, so two chosen leave nothing for the column to show and it goes --
  // which is what it already does when none is chosen.
  const filteredStandard =
    filters.standardIds.length === 1 ? gb.standards[filters.standardIds[0] ?? ''] : undefined
  const showLevelColumn = filteredStandard !== undefined
  const showGradeColumn = !policy.standardsMode || showLevelColumn

  const clamp = useCallback(
    (f: Focus): Focus => ({
      row: Math.max(0, Math.min(rows.length - 1, f.row)),
      col: Math.max(0, Math.min(columns.length - 1, f.col)),
    }),
    [rows.length, columns.length],
  )

  // Shift the class average's columns to match the scroller's. It sits outside the
  // scroller so that it is always in view, which means nothing moves it but this.
  const syncFooter = useCallback((scrollLeft: number) => {
    if (footerRef.current !== null)
      footerRef.current.style.transform = `translateX(${String(-scrollLeft)}px)`
  }, [])

  // And once on the way in. The handler above only runs when someone scrolls, so a grid
  // that mounts already scrolled -- a column revealed, a width remeasured -- drew the
  // average's columns out of line with the ones above until the teacher moved it.
  useEffect(() => {
    syncFooter(containerRef.current?.scrollLeft ?? 0)
  })

  // Bringing the moving end into view is the frame's, which holds both windows and is
  // the only thing that can scroll to an index that is not in the page. This grid used to
  // work the horizontal half out by arithmetic over its own geometry; see VirtualGrid.

  // Move to one cell, collapsing any block.
  const moveFocus = useCallback(
    (f: Focus) => {
      if (rows.length === 0 || columns.length === 0) return
      const next = clamp(f)
      setSelection(single(next))
    },
    [clamp, columns.length, rows.length],
  )

  // Move the far end of the block, keeping the anchor where it was. With nothing selected
  // yet there is no anchor to keep, so this is the same as moving.
  const extendFocus = useCallback(
    (f: Focus) => {
      if (rows.length === 0 || columns.length === 0) return
      const next = clamp(f)
      setSelection((current) =>
        current === null ? single(next) : { anchor: current.anchor, head: next },
      )
    },
    [clamp, columns.length, rows.length],
  )

  // The hint panel: raised once a teacher has stayed on a cell, and taken down the moment
  // anything moves.
  //
  // The wait is the whole point. Entering a column of scores lands on thirty cells in a
  // few seconds, and a panel that appeared under each of them would be a flicker rather
  // than help; one that waits appears only for the cell someone has stopped at.
  //
  // Scrolling counts as moving. The panel is anchored to where the cell was on the screen
  // rather than to the cell itself, so rather than follow the grid it starts the wait
  // again -- which is also what a teacher scrolling actually wants, since they are
  // looking for a cell rather than reading about the one they left.
  const focusRow = focus?.row ?? null
  const focusCol = focus?.col ?? null
  const isEditingCell = editing !== null
  // Whether a menu or the comment dialog is open over the grid. A boolean so the
  // schedulers below keep primitive dependencies.
  const covered = menu !== null || commenting !== null

  // What the cell under the ring lost for arriving late, if anything.
  //
  // The panel is where a docked score says what it earned, so this is the one thing in it
  // that is not about what the cell will accept -- which is why it is also the one thing
  // that shows when the editor hints are switched off. A teacher who turned those off
  // asked not to be told which keys do what; they did not ask to be shown a number with no
  // way to find out where it came from.
  //
  // Not while the box is open: the editor is showing the value that was typed, so there is
  // nothing to reconcile and the panel goes back to listing what may be typed into it.
  const ringStudent = focusRow === null ? undefined : rows[focusRow]?.student
  const ringAssignment = focusCol === null ? undefined : columns[focusCol]
  const ringScore =
    ringStudent === undefined || ringAssignment === undefined
      ? undefined
      : gb.scores[scoreKey(ringStudent.id, ringAssignment.id)]
  const ringDeduction =
    ringStudent === undefined || ringAssignment === undefined || isEditingCell
      ? undefined
      : lateDeduction(
          gb.scores[scoreKey(ringStudent.id, ringAssignment.id)],
          ringAssignment,
          policy.latePenalty,
        )
  // What the panel says about the cell under the ring when the pointer is nowhere.
  //
  // The same thing the pointer resting on that cell would have said, built the same way --
  // see the score cell's onHover below. A teacher who clicks a cell and then takes their
  // hand off the mouse has not stopped looking at it, and the panel used to answer about a
  // cell nobody was on any more and then go quiet: the marks, the percent and the late line
  // all left the moment the pointer did, leaving the keys behind on their own.
  const focusHover =
    ringAssignment === undefined || ringStudent === undefined || isEditingCell
      ? undefined
      : scoreHover(
          gb.scores[scoreKey(ringStudent.id, ringAssignment.id)],
          ringAssignment,
          gb.scales,
          policy.rounding,
          ringDeduction,
        )
  const focusContent: HintContent | undefined =
    focusHover === undefined || !hasScoreHover(focusHover)
      ? undefined
      : { kind: 'score', hover: focusHover }
  // Whether there is a docked score to explain, which is a narrower question than whether
  // there is anything to say. It gates the panel appearing at all for a teacher who turned
  // the editor hints off: they asked not to be told which keys do what, and a number docked
  // for lateness is the one thing they did not ask to be shown without an explanation. Read
  // off the deduction rather than off focusContent, so widening what the panel says above
  // does not quietly widen what that preference lets through.
  const hasBreakdown = ringDeduction !== undefined
  // Held in a ref and read when the timer fires, rather than closed over.
  //
  // scoreHover builds a fresh object every render, so depending on it gave scheduleHint a
  // new identity every render; the effect below then re-ran, its cleanup cleared the timer
  // it had just set, and the panel flashed on and off every dwell instead of opening. Every
  // dependency scheduleHint keeps is a primitive for that reason.
  const focusContentRef = useRef<HintContent | undefined>(undefined)
  // Written after the render rather than during it. Both are read by a timer half a second
  // later, so an effect is early enough, and a ref written while drawing is the thing the
  // compiler refuses.
  useEffect(() => {
    focusContentRef.current = focusContent
    gbRef.current = gb
  })

  // Measured from the element rather than worked out from the grid's geometry: the row is
  // virtualized and the name column is sticky, so the element already knows where it landed
  // and nothing here has to reconstruct it.
  const rectOf = (el: Element): CellRect => {
    const box = el.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  }

  // The ring's panel, and the pointer's, raised and taken down separately.
  //
  // They were one surface that switched between the two, which meant a teacher could see
  // the controls for the cell they had clicked or the marks on the cell they were pointing
  // at, never both -- and comparing one child's score against the cell you are about to
  // type into is the ordinary reason to be pointing at another cell at all. So the ring
  // keeps its own panel wherever the pointer goes, and the pointer raises a second one over
  // whatever it is resting on.
  //
  // Separately raised as well as separately drawn: the ring's panel must not blink every
  // time the pointer crosses a cell, and the pointer's must not linger over a cell it has
  // already left.
  const scheduleRingHint = useCallback(() => {
    window.clearTimeout(ringTimer.current)
    // Cleared the moment the ring moves rather than left to follow along behind it, so
    // arrowing down a column never drags a panel down the screen after the cursor.
    setRingHint(null)
    // The keys are the teacher's preference; a docked score explains itself either way.
    if ((!cellHints && !hasBreakdown) || focusRow === null || focusCol === null) return
    ringTimer.current = window.setTimeout(() => {
      // Nothing while a block is being dragged out, or under an open menu or comment
      // dialog: the first would flicker a panel across every cell the drag crosses, the
      // second would put two surfaces over one cell, and the third would draw the panel
      // over the dialog's text box.
      if (draggingRef.current || covered) return
      // Scoped to the container, never the document. The tour puts a second grid on the
      // screen over the teacher's own, and both carry these marks.
      const el = containerRef.current?.querySelector(
        isEditingCell ? '[data-editing]' : '[data-focused]',
      )
      if (el === null || el === undefined) return
      setRingHint({ rect: rectOf(el), content: focusContentRef.current })
    }, HINT_DELAY_MS)
  }, [cellHints, hasBreakdown, focusRow, focusCol, isEditingCell, covered])

  const scheduleHoverHint = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    // Same value when nothing was showing, which React bails out of, so moving across the
    // grid with no panel up costs no renders.
    setHoverHint(null)
    if (hoverRef.current === null) return
    hoverTimer.current = window.setTimeout(() => {
      if (draggingRef.current || covered) return
      const resting = hoverRef.current
      // Only while the thing it names is still on the screen. Opening a cell for editing
      // replaces its div with the box, so a pointer resting on that cell leaves this
      // holding an element React has since unmounted -- and a detached element measures
      // 0x0 at the origin, which threw the panel into the top left corner of the window.
      if (resting?.el.isConnected !== true) return
      // The pointer resting on the very cell the ring is already describing: one panel
      // rather than two stacked over one cell, and the ring's is the one that says more.
      if (resting.el.hasAttribute('data-focused') || resting.el.hasAttribute('data-editing')) return
      const said = resting.describe()
      // Nothing to say about it any more -- a score cleared while the pointer rested on it.
      if (said === undefined) return
      setHoverHint({ rect: rectOf(resting.el), content: said })
    }, HINT_DELAY_MS)
  }, [covered])

  const scheduleHint = useCallback(() => {
    scheduleRingHint()
    scheduleHoverHint()
  }, [scheduleRingHint, scheduleHoverHint])

  // What the pointer is resting on, and what the panel should say about it.
  //
  // A ref rather than state, and the element itself rather than a row and column: moving
  // across a class with two hundred assignments crosses hundreds of cells, and a state
  // update on each would re-render the whole grid every time. Nothing is read until the
  // dwell timer fires.
  const noteHover = useCallback(
    (el: HTMLElement, describe: () => HintContent | undefined) => {
      if (draggingRef.current) return
      // The question, not the answer. An ungraded cell with no comment has nothing to say
      // about itself, and what keeps a blank card from opening over it is that the timer
      // asks and gives up when the answer is empty -- see scheduleHoverHint. Remembering
      // the question rather than the words is also what keeps the card honest when the
      // cell changes under a resting pointer.
      hoverRef.current = { el, describe }
      // Only the pointer's own panel. The ring's stays exactly where it is, which is what
      // lets a teacher point at one cell while still reading the controls for another.
      scheduleHoverHint()
    },
    [scheduleHoverHint],
  )

  // The cells around the scores hand over words; the score cells hand over a score.
  const noteLines = useCallback(
    (el: HTMLElement, lines: readonly string[]) => {
      noteHover(el, () => (lines.length === 0 ? undefined : { kind: 'lines', lines }))
    },
    [noteHover],
  )

  const clearHover = useCallback(() => {
    if (hoverRef.current === null) return
    hoverRef.current = null
    scheduleHoverHint()
  }, [scheduleHoverHint])

  // Re-armed whenever what the panels would say changes, and on the way out of the grid.
  //
  // A tick later rather than during the effect, which is what the compiler asks for and
  // what is honest here: scheduling starts by clearing whatever is up, and a setState
  // during an effect is the cascading render the rule is about. Nothing is lost by the
  // delay -- both panels are on a half-second dwell already -- and the handlers that move
  // the pointer or the ring still clear immediately, because they call this directly.
  useEffect(() => {
    const soon = window.setTimeout(scheduleHint, 0)
    return () => {
      window.clearTimeout(soon)
      window.clearTimeout(ringTimer.current)
      window.clearTimeout(hoverTimer.current)
    }
  }, [scheduleHint])

  // A change under a resting pointer is a panel that has to be asked again. Without this
  // a score typed into the cell the pointer is already on left the panel reading the mark
  // that was there before, because nothing moved and so no hover was reported.
  useEffect(() => {
    if (hoverRef.current !== null) scheduleHoverHint()
  }, [gb, scheduleHoverHint])

  // A drag ends wherever the mouse is let go, which is often outside the grid.
  useEffect(() => {
    const stop = () => {
      draggingRef.current = false
    }
    window.addEventListener('mouseup', stop)
    return () => {
      window.removeEventListener('mouseup', stop)
    }
  }, [])

  const commitEdit = (edit: Editing, then: 'down' | 'right' | 'stay'): boolean => {
    const row = rows[edit.row]
    const assignment = columns[edit.col]
    if (row === undefined || assignment === undefined) return true
    const parsed = parseScoreInput(edit.text, assignment, gb.scales)
    if (parsed.isErr()) {
      toast.error(parsed.error.message)
      return false
    }
    const input = parsed.value
    commit((d, at) => {
      actions.applyScoreInput(d, row.student.id, assignment.id, input, at)
    })
    setEditing(null)
    containerRef.current?.focus()
    if (then === 'down') moveFocus({ row: edit.row + 1, col: edit.col })
    if (then === 'right') moveFocus({ row: edit.row, col: edit.col + 1 })
    return true
  }

  // Editing is always one cell, so opening the editor collapses the block onto it. That
  // is what a spreadsheet does when you start typing over a selection, and it keeps the
  // promise the editor makes: what is on screen is the cell being changed.
  const startEdit = (f: Focus, text: string) => {
    if (rows[f.row] === undefined || columns[f.col] === undefined) return
    setSelection(single(f))
    setEditing({ ...f, text })
  }

  // Apply a whole block's worth of score changes as one undo step. Nothing to write is
  // no commit at all, so a Delete over cells that were already empty does not put a step
  // on the history that appears to do nothing.
  const applyWrites = (writes: PasteWrite[]) => {
    if (writes.length === 0) return
    commit((d, at) => {
      for (const w of writes) actions.applyScoreInput(d, w.studentId, w.assignmentId, w.input, at)
    })
  }

  // Copy, cut and paste arrive as clipboard events rather than as Ctrl chords in the
  // keydown handler. That is deliberate: a real ClipboardEvent carries the system
  // clipboard with it, so this works with no permission prompt and with no asynchronous
  // read, and Shift+Insert and the browser's own right-click menu come along for free.
  //
  // Each one steps aside while the cell editor is open. The editor is an input inside
  // this container, and a teacher who is half way through typing a score and hits Ctrl+V
  // means the box, not the block.
  const onCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    e.clipboardData.setData('text/plain', toTsv(model, selection, gb.scores))
    e.preventDefault()
  }

  const onCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    e.clipboardData.setData('text/plain', toTsv(model, selection, gb.scores))
    applyWrites(clearPlan(model, selection))
    e.preventDefault()
  }

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || selection === null) return
    e.preventDefault()
    const cells = fromTsv(e.clipboardData.getData('text/plain'))
    if (cells.length === 0) return
    const plan = planPaste(model, selection, cells, gb.scales)
    applyWrites(plan.writes)
    const first = plan.skipped[0]
    if (plan.writes.length === 0 && first === undefined) return
    if (plan.writes.length === 0 && first !== undefined) {
      toast.error(grid.clipboard.nothingToPaste)
      return
    }
    const pasted = grid.clipboard.pasted(plan.writes.length)
    if (first === undefined) toast.success(pasted)
    else toast.warning(`${pasted} ${grid.clipboard.skipped(plan.skipped.length, first)}`)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null) return
    // Copy, cut and paste still arrive as clipboard events on the container, which is what
    // lets them reach the real clipboard. This only makes WebKit send them. See the bridge.
    bridge.onKeyDown(e, selection !== null)
    // Ctrl+A before anything else, and before the modifier guard below sends every other
    // chord to the browser.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      const everything = allCells(rows.length, columns.length)
      if (everything === null) return
      setSelection(everything)
      e.preventDefault()
      return
    }
    if (selection === null || focus === null) {
      if (e.key === 'Tab') return
      if (rows.length > 0 && columns.length > 0) {
        moveFocus({ row: 0, col: 0 })
        e.preventDefault()
      }
      return
    }
    const row = rows[focus.row]
    const assignment = columns[focus.col]
    if (row === undefined || assignment === undefined) return
    // One cell or the whole block, by the same path: with a single cell selected these
    // plans come back one write long, so there is no separate case for it.
    const mark = (text: string) => {
      applyWrites(markPlan(model, selection, text, gb.scales))
    }
    const currentText = () =>
      editableScoreText(gb.scores[scoreKey(row.student.id, assignment.id)], assignment)
    // Arrows either move the block or stretch it, which is the whole of what shift means
    // in a spreadsheet.
    const go = (to: Focus) => {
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
      case 'Tab':
        // Tab keeps its own meaning: it walks one cell at a time whether or not shift is
        // held, because shift+Tab already means backwards.
        moveFocus({ row: focus.row, col: focus.col + (e.shiftKey ? -1 : 1) })
        break
      case 'Enter':
      case 'F2':
        startEdit(focus, currentText())
        break
      case 'Delete':
      case 'Backspace':
        applyWrites(clearPlan(model, selection))
        break
      case 'Escape':
        setSelection(null)
        containerRef.current?.blur()
        break
      default: {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const key = e.key.toLowerCase()
        // Missing is offered per column, so a block spanning a mastery-level assignment
        // marks the columns that have a missing code and leaves that one alone rather
        // than refusing the whole block. markPlan does that filtering itself; the check
        // here is only so a single mastery-level cell still does nothing at all.
        if (key === 'm' && !(isSingle(selection) && assignment.scoreType.kind === 'masteryLevel'))
          mark('m')
        else if (key === 'x') mark('x')
        else if (key === 'l') {
          const { cells, late } = nextLate(model, selection, gb.scores)
          if (cells.length === 0) return
          commit((d, at) => {
            for (const c of cells) actions.setLate(d, c.studentId, c.assignmentId, late, at)
          })
        } else if (e.key.length === 1) startEdit(focus, e.key)
        else return
      }
    }
    e.preventDefault()
  }

  // The column the hint panel is describing, which is also what decides which forms it
  // offers: every way of scoring accepts a different set.
  const hintAssignment = focusCol === null ? undefined : columns[focusCol]

  // Two sticky columns, or one in standards mode where the grade column goes. Built per
  // render rather than held as a constant, because which columns are sticky is a thing
  // the filters change.
  const geometry: GridGeometry = {
    rowHeight: ROW_H,
    columnWidth: CELL_W,
    headerHeight: HEAD_H,
    leading: showGradeColumn ? [NAME_W, GRADE_W] : [NAME_W],
  }
  const stickyHead = `flex h-full w-full flex-col justify-end border-r border-b border-b-input bg-card px-2.5 pb-1.5`

  return (
    <>
      <VirtualGrid
        label={grid.cell.ariaLabel(section.name)}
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
          tabIndex: 0,
          onKeyDown,
          // The pointer left the grid, so whatever it was resting on is no longer under it.
          onMouseLeave: clearHover,
          onCopy,
          onCut,
          onPaste,
          onMouseDown: () => {
            containerRef.current?.focus()
          },
          onScroll: (e: React.UIEvent<HTMLDivElement>) => {
            // The class average sits outside the scroller so it is always visible; keep
            // its columns lined up with the ones above.
            syncFooter(e.currentTarget.scrollLeft)
            scheduleHint()
          },
          ...anchor('grid-body'),
        }}
        headerRowProps={{ ...anchor('grid-header-row') }}
        renderLeadingHeader={(lane) =>
          lane === 0 ? (
            <div className={stickyHead} {...anchor('grid-student-column')}>
              <span className="text-sm font-semibold">{common.student}</span>
              <span className="text-muted-foreground text-xs">
                {grid.header.studentCount(rows.length)}
              </span>
            </div>
          ) : (
            <div className={`${stickyHead} border-r-input`} {...anchor('grid-grade-column')}>
              <span className="text-sm font-semibold">
                {showLevelColumn ? grid.header.level : grid.header.grade}
              </span>
              {/* What the number covers, under the word Grade. It names the dates now
                  rather than the grading period, because the dates are what the column
                  was worked out over -- and a custom range has no period to name. */}
              <span
                className="text-muted-foreground truncate text-xs"
                onMouseEnter={(e) => {
                  noteLines(e.currentTarget, [
                    showLevelColumn
                      ? standardName(filteredStandard)
                      : rangeLabel(filters.range, terms),
                  ])
                }}
              >
                {showLevelColumn
                  ? standardShort(filteredStandard)
                  : rangeLabel(filters.range, terms)}
              </span>
            </div>
          )
        }
        // The drop target is the heading element the frame drew: props put on something
        // inside it cover less than the column does, and a drop in the gap is never heard.
        columnHeaderProps={(_column, i) => ({ ...columnOrder.row(i) })}
        renderColumnHeader={(column, i) => (
          <HeaderCell
            assignment={column}
            headerColor={headerColor}
            onEdit={() => {
              onEditAssignment(column)
            }}
            onHover={noteLines}
            grip={
              <DragHandle
                className="bg-card/80 absolute -top-0.5 right-0 z-10 rounded opacity-0 transition-opacity group-hover/head:opacity-100 focus-visible:opacity-100"
                {...columnOrder.handle(i, column.title)}
              />
            }
          />
        )}
        // The roster column explains itself on the cell rather than on a span inside it:
        // the pointer enters the cell first, and a handler nested inside is one it can
        // cross without the grid hearing.
        leadingCellProps={(row, _rowIndex, lane) =>
          lane === 0
            ? {
                className: 'truncate px-2.5 text-sm',
                onMouseEnter: (e: React.MouseEvent<HTMLDivElement>) => {
                  noteLines(e.currentTarget, [nameHover(row.student)])
                },
              }
            : {}
        }
        renderLeadingCell={(row, _rowIndex, lane) =>
          lane === 0 ? (
            lastFirst(row.student)
          ) : (
            <GradeCell
              studentId={row.student.id}
              section={section}
              filters={filters}
              levelOnly={showLevelColumn}
              onHover={noteLines}
            />
          )
        }
        // Everything the cell element carries: what it looks like, where the ring is, and
        // every press it answers. The marks inside it are the Cell in renderCell.
        //
        // Here rather than inside the cell, and the drag is why: the pointer enters the
        // cell element first, so a mouseenter handler on something nested inside it is one
        // the drag can cross without hearing. That is how the other four grids do it too.
        cellProps={(row, column, at) => {
          const isFocused = focus?.row === at.row && focus.col === at.col
          const isSelected = selection !== null && contains(selection, at.row, at.col)
          const isEditing = editing?.row === at.row && editing.col === at.col
          const score = gb.scores[scoreKey(row.student.id, column.id)]
          if (isEditing)
            return {
              // Named so the hint panel can find the open box the way it finds the ring,
              // since this cell carries no data-focused of its own.
              'data-editing': '',
              className:
                'relative z-10 flex items-center border-r border-b shadow-[inset_0_0_0_2px_var(--primary)]',
            }
          const look = scoreLook({
            score,
            assignment: column,
            scales: gb.scales,
            masteryScale,
            rounding: policy.rounding,
            latePenalty: policy.latePenalty,
            shadeByPerformance,
          })
          return {
            ...(isFocused ? { 'data-focused': '' } : {}),
            ...(isSelected ? { 'data-selected': '' } : {}),
            className: cellClassName(look, isFocused),
            ...(look.background === undefined ? {} : { style: { background: look.background } }),
            onMouseDown: (e: React.MouseEvent) => {
              if (e.button === 0) e.preventDefault()
              // Shift+click stretches to here from wherever the block was anchored; a
              // plain press starts a new one and arms a drag.
              if (e.shiftKey) extendFocus(at)
              else {
                draggingRef.current = true
                moveFocus(at)
              }
            },
            onMouseEnter: (e: React.MouseEvent<HTMLDivElement>) => {
              noteHover(e.currentTarget, () => {
                // Read again rather than closed over: the pointer can rest on a cell
                // while its score changes underneath it, which is what a teacher typing
                // into the cell they are pointing at does. See hoverRef.
                const now = gbRef.current.scores[scoreKey(row.student.id, column.id)]
                const said = scoreHover(
                  now,
                  column,
                  gbRef.current.scales,
                  policy.rounding,
                  lateDeduction(now, column, policy.latePenalty),
                )
                return hasScoreHover(said) ? { kind: 'score', hover: said } : undefined
              })
              if (draggingRef.current) extendFocus(at)
            },
            onDoubleClick: () => {
              startEdit(at, editableScoreText(score, column))
            },
            onContextMenu: (e: React.MouseEvent) => {
              e.preventDefault()
              moveFocus(at)
              setMenu({
                studentId: row.student.id,
                assignmentId: column.id,
                studentName: lastFirst(row.student),
                assignmentTitle: column.title,
                score,
                x: e.clientX,
                y: e.clientY,
              })
            },
          }
        }}
        renderCell={(row, column, at) => {
          const isFocused = focus?.row === at.row && focus.col === at.col
          const isSelected = selection !== null && contains(selection, at.row, at.col)
          const isEditing = editing?.row === at.row && editing.col === at.col
          const score = gb.scores[scoreKey(row.student.id, column.id)]
          if (isEditing)
            return (
              <input
                autoFocus
                aria-label={grid.cell.editing(lastFirst(row.student), column.title)}
                className="bg-card h-full w-full px-2.5 text-right text-sm tabular-nums outline-none"
                value={editing.text}
                onChange={(e) => {
                  setEditing({ ...editing, text: e.target.value })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitEdit(editing, 'down')
                  } else if (e.key === 'Tab') {
                    e.preventDefault()
                    commitEdit(editing, 'right')
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    setEditing(null)
                    containerRef.current?.focus()
                  }
                  e.stopPropagation()
                }}
                onBlur={() => {
                  // Committing on blur keeps a half-typed score from vanishing.
                  const current = editingRef.current
                  if (current !== null) commitEdit(current, 'stay')
                }}
              />
            )
          return (
            <Cell
              score={score}
              text={
                scoreLook({
                  score,
                  assignment: column,
                  scales: gb.scales,
                  masteryScale,
                  rounding: policy.rounding,
                  latePenalty: policy.latePenalty,
                  shadeByPerformance,
                }).text
              }
              focused={isFocused}
              selected={isSelected}
            />
          )
        }}
        renderFooter={({ columns: visibleColumns, gap }) => (
          /* The class average, outside the scrolling area so it is always in view. Its
             columns are shifted to match the horizontal scroll above.

             bg-muted rather than bg-card, which is what the header, the body rows and the
             grid itself all are: on card the only thing separating this row from the last
             student was its top rule, and a teacher testing the build said it did not read
             as anything. Muted says it is a different kind of row before the words do.

             Full ROW_H and the body's text size, for the same reason -- at 34px and
             text-xs it read as a caption that had slipped under the grid rather than as
             its last line. */
          <div
            role="row"
            className="border-t-input bg-muted text-muted-foreground flex flex-none border-t-2"
            style={{ height: ROW_H }}
            // Its own, because this row is outside the scroller and so never sees the
            // scroller's mouseleave.
            onMouseLeave={clearHover}
            {...anchor('grid-class-average')}
          >
            {/* border-r on both of these because the two vertical rules run down the whole
                grid, through the header and every body row, and stopping them one row
                short is what made this row look out of line with the columns above it. */}
            <div
              role="rowheader"
              className="flex flex-none items-center border-r px-2.5 text-sm font-semibold"
              style={{ width: NAME_W }}
            >
              {grid.header.classAverage}
            </div>
            {showGradeColumn && (
              <div className="border-r-input flex-none border-r" style={{ width: GRADE_W }} />
            )}
            {/* The same gutter the scroller reserves. index.css gives scrollbar-gutter to
                the overflow-y utilities and deliberately not to overflow-hidden, so without
                this the strip here is a scrollbar wider than the one above and the two
                disagreed at the right-hand edge. */}
            {/* flex here, and flex-none on the strip inside it, so that the strip is as
                tall as the row rather than as tall as its text. Without it the figures
                collapsed to the height of a line and sat at the top of the row while the
                label beside them centered, which is a figure that does not line up with
                its own label. flex-none because the strip is wider than what shows and a
                flex item would otherwise be shrunk to fit, taking every column out of line
                with the grid. */}
            <div
              className="flex min-w-0 flex-1 overflow-hidden"
              style={{ scrollbarGutter: 'stable' }}
            >
              <div
                ref={footerRef}
                className="flex flex-none"
                style={{ width: columns.length * CELL_W }}
              >
                <div className="flex-none" style={{ width: gap }} />
                {visibleColumns.map((a) => (
                  <SummaryCell key={a.id} assignment={a} onHover={noteLines} />
                ))}
              </div>
            </div>
          </div>
        )}
      />
      <CellMenu
        target={menu}
        onClose={() => {
          setMenu(null)
        }}
        onComment={setCommenting}
      />
      {commenting !== null && (
        <CommentDialog
          key={scoreKey(commenting.studentId, commenting.assignmentId)}
          target={commenting}
          onClose={() => {
            setCommenting(null)
          }}
        />
      )}
      {/* The visible way to the same dialog, drawn in the toolbar's slot. It acts on the
          cell under the ring and is switched off, not absent, when that cell has no mark
          to hang a comment on -- the same condition the menu item answers to. */}
      {commentSlot != null &&
        createPortal(
          <Button
            variant="outline"
            size="sm"
            disabled={ringScore === undefined}
            onClick={() => {
              if (ringStudent === undefined || ringAssignment === undefined) return
              setCommenting({
                studentId: ringStudent.id,
                assignmentId: ringAssignment.id,
                studentName: lastFirst(ringStudent),
                assignmentTitle: ringAssignment.title,
                score: ringScore,
                x: 0,
                y: 0,
              })
            }}
          >
            <MessageSquare />
            {ringScore?.comment === undefined
              ? grid.cellMenu.addComment
              : grid.cellMenu.editComment}
          </Button>,
          commentSlot,
        )}
      {/* The ring's panel: what the cell a teacher has clicked holds, and what it will
          take. Stays under that cell wherever the pointer wanders. */}
      <CellHints
        rect={ringHint?.rect ?? null}
        content={ringHint?.content}
        assignment={hintAssignment}
        scales={gb.scales}
        editing={isEditingCell}
        showKeys={cellHints}
        // The same condition the M key answers to, so the panel never names a mark the
        // cell in front of the teacher would decline.
        allowMissing={
          !(
            selection !== null &&
            isSingle(selection) &&
            hintAssignment?.scoreType.kind === 'masteryLevel'
          )
        }
      />
      {/* The pointer's panel: what is already marked on whatever it is resting on, and
          nothing else. Rendered without a guard on there being a selection, because resting
          on a cell explains it before anything has been clicked.

          Never the keys. Those are about the cell under the ring, so answering with them
          here -- or worse, with what the box open over a third cell will accept -- is an
          answer to a question nobody asked. */}
      <CellHints
        rect={hoverHint?.rect ?? null}
        content={hoverHint?.content}
        assignment={undefined}
        scales={gb.scales}
        editing={false}
        showKeys={false}
        allowMissing
      />
    </>
  )
}
