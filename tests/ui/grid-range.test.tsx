import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import { createMemoryRepository } from '@/persistence'
import {
  type GradebookStore,
  type GridModel,
  createGradebookStore,
  createUiPrefsStore,
  selectGridModel,
} from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  // Pinned to the period that holds every assignment in the sample class. Left unset, the
  // grid shows the period today falls in, which from 2 November 2026 is an empty Quarter 2.
  const q1 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
    (t) => t.name === 'Quarter 1',
  )
  if (q1 !== undefined)
    prefs.getState().setShared({ range: { start: q1.startDate, end: q1.endDate } })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <GridView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// The same model the grid draws from, so a test's idea of "row 1, column 0" is the grid's.
function model(store: GradebookStore): GridModel {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  return selectGridModel(gb, section.id, {})
}

// The score cells of one grid row. Row 0 is the header and column 0 is the grade column,
// so a model row r is grid row r + 1 and the assignments start after that first cell.
function cellAt(row: number, col: number): HTMLElement {
  const grid = screen.getByRole('grid')
  const tr = within(grid).getAllByRole('row')[row + 1]
  if (tr === undefined) throw new Error(`no row ${String(row)}`)
  const cell = within(tr).getAllByRole('gridcell').slice(1)[col]
  if (cell === undefined) throw new Error(`no cell ${String(row)},${String(col)}`)
  return cell
}

function selectedCount(): number {
  const grid = screen.getByRole('grid')
  return within(grid)
    .getAllByRole('gridcell')
    .filter((c) => c.hasAttribute('data-selected')).length
}

// The rows the frame has marked as holding part of the selection, by their aria-rowindex,
// and the column headings it has marked, by their aria-colindex. The headings are read
// the same way as the selected cells so the two can be compared as sets.
function activeRows(): number[] {
  return Array.from(screen.getByRole('grid').querySelectorAll('[data-active-row]')).map((row) =>
    Number(row.getAttribute('aria-rowindex')),
  )
}

function colIndexes(selector: string): Set<number> {
  return new Set(
    Array.from(screen.getByRole('grid').querySelectorAll(selector)).map((el) =>
      Number(el.getAttribute('aria-colindex')),
    ),
  )
}

function activeCols(): Set<number> {
  return colIndexes("[role='columnheader'][data-active-col]")
}

function selectedCols(): Set<number> {
  return colIndexes("[role='gridcell'][data-selected]")
}

// The score in one cell of the model, or undefined when the cell is empty.
function scoreAt(store: GradebookStore, m: GridModel, row: number, col: number) {
  const student = m.rows[row]?.student
  const assignment = m.columns[col]
  if (student === undefined || assignment === undefined) throw new Error('fixture changed')
  return store.getState().gradebook?.scores[scoreKey(student.id, assignment.id)]
}

describe('grid range selection', () => {
  it('marks every cell in a shift-extended block, and takes them all back in one undo', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    // Down one row and right one column: a two-by-two block.
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}')
    expect(selectedCount()).toBe(4)
    await user.keyboard('x')

    for (const [row, col] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const)
      expect(scoreAt(gradebook, m, row, col)?.status).toEqual({ kind: 'excused' })

    // Four cells changed, but one keypress is one step: a single undo puts all four back.
    gradebook.getState().undo()
    for (const [row, col] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const)
      expect(scoreAt(gradebook, m, row, col)?.status).not.toEqual({ kind: 'excused' })
    expect(gradebook.getState().history.past).toHaveLength(0)
  })

  it('clears a whole block with Delete as one undo step', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    // Two scores of our own, so there is certainly something to clear.
    await user.click(cellAt(0, 0))
    await user.keyboard('6{Enter}')
    await user.keyboard('7{Enter}')
    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 6 })
    expect(scoreAt(gradebook, m, 1, 0)?.status).toEqual({ kind: 'scored', value: 7 })

    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}{Delete}')
    expect(scoreAt(gradebook, m, 0, 0)).toBeUndefined()
    expect(scoreAt(gradebook, m, 1, 0)).toBeUndefined()

    gradebook.getState().undo()
    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 6 })
    expect(scoreAt(gradebook, m, 1, 0)?.status).toEqual({ kind: 'scored', value: 7 })
  })

  it('selects a block by dragging across it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    // A drag is a press, a move over the cells it covers, and a release.
    fireEvent.mouseDown(cellAt(0, 0), { button: 0 })
    fireEvent.mouseEnter(cellAt(0, 1))
    fireEvent.mouseEnter(cellAt(1, 1))
    fireEvent.mouseUp(window)
    expect(selectedCount()).toBe(4)

    await user.keyboard('x')
    expect(scoreAt(gradebook, m, 1, 1)?.status).toEqual({ kind: 'excused' })
  })

  it('marks every row and every column heading a dragged block covers', () => {
    setup()
    fireEvent.mouseDown(cellAt(0, 0), { button: 0 })
    fireEvent.mouseEnter(cellAt(1, 1))
    fireEvent.mouseUp(window)
    expect(selectedCount()).toBe(4)

    // Model rows 0 and 1 are grid rows 2 and 3, because the header is row one.
    expect(activeRows()).toEqual([2, 3])
    // The headings marked are exactly the columns the selected cells sit in.
    expect(selectedCols().size).toBe(2)
    expect(activeCols()).toEqual(selectedCols())
  })

  it('marks every cell down a selected column, not only the rows the block covers', () => {
    setup()
    fireEvent.mouseDown(cellAt(0, 0), { button: 0 })
    fireEvent.mouseEnter(cellAt(1, 1))
    fireEvent.mouseUp(window)

    const grid = screen.getByRole('grid')
    const rowsDrawn = grid.querySelectorAll("[role='row'][aria-rowindex]").length - 1
    expect(rowsDrawn).toBeGreaterThan(2)
    // Two columns, every drawn row: the column tint runs the whole way down.
    const marked = grid.querySelectorAll("[role='gridcell'][data-active-col]")
    expect(marked.length).toBe(rowsDrawn * 2)
    expect(colIndexes("[role='gridcell'][data-active-col]")).toEqual(selectedCols())
    // A cell in a marked column but outside the block is marked by column alone.
    const below = marked[marked.length - 1]
    expect(below?.closest('[data-active-row]')).toBeNull()
    expect(below?.hasAttribute('data-selected')).toBe(false)
  })

  it('marks one row and one column heading for a single clicked cell', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(cellAt(1, 1))
    expect(activeRows()).toEqual([3])
    expect(activeCols().size).toBe(1)
    expect(activeCols()).toEqual(selectedCols())
  })

  it('takes the marks off the rows and headings a moved selection has left', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(cellAt(0, 0))
    expect(activeRows()).toEqual([2])
    const before = activeCols()

    await user.keyboard('{ArrowDown}{ArrowRight}')
    expect(activeRows()).toEqual([3])
    expect(activeCols().size).toBe(1)
    expect(activeCols()).not.toEqual(before)
    expect(activeCols()).toEqual(selectedCols())
  })

  it('stops extending once the mouse is released', () => {
    setup()
    fireEvent.mouseDown(cellAt(0, 0), { button: 0 })
    fireEvent.mouseEnter(cellAt(1, 0))
    expect(selectedCount()).toBe(2)
    fireEvent.mouseUp(window)

    // Hovering after the release is just a hover.
    fireEvent.mouseEnter(cellAt(3, 1))
    expect(selectedCount()).toBe(2)
  })

  it('stretches to a shift-clicked cell', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}')
    await user.click(cellAt(2, 1))
    await user.keyboard('{/Shift}')
    expect(selectedCount()).toBe(6)
  })

  it('collapses the block when an arrow is pressed without shift', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(selectedCount()).toBe(2)

    await user.keyboard('{ArrowDown}')
    expect(selectedCount()).toBe(1)
  })

  it('shrinks the block back through its anchor', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}')
    expect(selectedCount()).toBe(3)
    // Back up again: the anchor stayed at the top, so the block shrinks rather than
    // flipping to the other side of it.
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(selectedCount()).toBe(2)
  })

  it('selects the whole grid with ctrl+A', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('{Control>}a{/Control}')
    // Only the rows the virtualizer has drawn carry the attribute, so this is a floor
    // rather than rows times columns.
    expect(selectedCount()).toBeGreaterThan(m.columns.length)
  })

  it('makes a whole block late, and clears it again on a second press', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}l')
    expect(scoreAt(gradebook, m, 0, 0)?.late).toBe(true)
    expect(scoreAt(gradebook, m, 1, 0)?.late).toBe(true)

    // Every cell in the block is late now, so pressing it again is the one case that
    // clears rather than sets.
    await user.keyboard('l')
    expect(scoreAt(gradebook, m, 0, 0)?.late).toBe(false)
    expect(scoreAt(gradebook, m, 1, 0)?.late).toBe(false)
  })
})
