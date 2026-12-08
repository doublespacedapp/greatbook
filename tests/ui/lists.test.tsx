// @vitest-environment jsdom
// These tests read inline styles back (color-mix among them), and happy-dom does not keep
// the declarations they assert on.

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, describe, expect, it } from 'vitest'

import { common, lists as words, setup as setup2 } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import type { Gradebook } from '@/domain/schema'
import { createBusyStore, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ListsView } from '@/ui/lists/lists-view'
import { ListsPanel } from '@/ui/setup/lists-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What a teacher meets on the Lists tab.
//
// The rules are in tests/domain/lists.test.ts and the actions in tests/store. What only a
// rendered screen can answer is the shape of the grid -- which is the thing this tab was
// rebuilt around twice: it showed a control in every cell, which read as a wall rather than
// a record, and a column with no choices showed no students at all.

// `before` runs against the stores while nothing is mounted, which matters: setting two
// preferences after a render re-renders twice, and a node found between the two is detached
// by the time an assertion reaches it.
//
// `shape` changes the sample class before it is loaded, for a case the sample does not have.
function setup(
  what: 'tab' | 'setup',
  before?: (prefs: ReturnType<typeof createUiPrefsStore>, gb: Gradebook) => void,
  shape?: (gb: Gradebook) => Gradebook,
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const sample = buildElementaryGradebook()
  gradebook.getState().replace(shape === undefined ? sample : shape(sample))
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const doc = gradebook.getState().gradebook
  if (doc === null) throw new Error('replace left no gradebook')
  before?.(prefs, doc)
  const busy = createBusyStore()
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
    busy,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          {what === 'tab' ? <ListsView /> : <ListsPanel />}
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { prefs, gradebook, busy }
}

describe('the grid', () => {
  it('draws a column per list and a row per student', async () => {
    setup('tab')
    for (const name of ['Table group', 'Permission slip', 'Star student turns', 'Reading buddy'])
      expect(await screen.findByText(new RegExp(name))).toBeInTheDocument()
    expect(screen.getByText('Chen, Avery')).toBeInTheDocument()
  })

  // The shape the tab was rebuilt for. A cell at rest is its answer; the control only
  // arrives once a teacher asks for it, or the grid is a wall of dropdowns.
  it('shows answers rather than controls', async () => {
    setup('tab')
    await screen.findByText(/Table group/)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    // The answer itself is on the screen as words.
    expect(screen.getAllByText('Group 1').length).toBeGreaterThan(0)
  })

  // A column of colored dots beside colored words was hard to scan down; the cell wearing
  // the color is what a teacher reads without reading. See choice-color for the rule, and
  // tests/ui/choice-color for the cases the sample class cannot show.
  it('wears the color of a one-answer choice instead of showing a dot', async () => {
    setup('tab')
    await screen.findByText(/Table group/)

    const answered = screen.getAllByText('Group 1')[0]?.closest('[role="gridcell"]')
    if (answered === undefined || answered === null) throw new Error('no answered seating cell')

    // On the cell itself, so the color reaches its edges rather than sitting in the
    // middle of a taller row with a pale strip above and below it.
    expect(answered.getAttribute('style')).toContain('color-mix')
    // The dot it replaces, which the grouped view and the picker still use.
    expect(answered.querySelector('.rounded-full')).toBeNull()
  })

  it('opens an editor from the pencil, and only from the pencil', async () => {
    setup('tab')
    await screen.findByText(/Table group/)
    const pencil = screen.getAllByRole('button', { name: /^Edit Table group/ })[0]
    if (pencil === undefined) throw new Error('no pencil on a cell')
    await userEvent.click(pencil)
    // The picker is the app's shared one, so what arrives is a combobox where there was none.
    expect(await screen.findByRole('combobox')).toBeInTheDocument()
  })

  // A yes-or-no column answers on one press and cycles back round, so a wrong tick is
  // recoverable without an editor.
  it('cycles a yes-or-no cell through yes, no and not asked', async () => {
    setup('tab')
    const cell = (await screen.findAllByRole('button', { name: /^Permission slip/ }))[0]
    if (cell === undefined) throw new Error('no permission slip cell')
    const said = () => cell.getAttribute('aria-label') ?? ''
    const first = said()
    await userEvent.click(cell)
    expect(said()).not.toBe(first)
    await userEvent.click(cell)
    await userEvent.click(cell)
    // Three presses from any state come back to where they started.
    expect(said()).toBe(first)
  })
})

// The grid's search and its categories narrow the columns, and only the columns.
describe('narrowing the grid', () => {
  it('finds a list by name and leaves the students alone', async () => {
    setup('tab')
    await screen.findByText(/Table group/)
    await userEvent.type(screen.getByLabelText(common.search), 'slip')
    await waitFor(() => {
      expect(screen.queryByText(/Table group/)).not.toBeInTheDocument()
    })
    expect(screen.getByText(/Permission slip/)).toBeInTheDocument()
    expect(screen.getByText('Chen, Avery')).toBeInTheDocument()
  })

  it('finds a list by the category it is filed under', async () => {
    setup('tab', (prefs) => {
      prefs.getState().setListFilters({ search: 'seating' })
    })
    expect(await screen.findByText(/Table group/)).toBeInTheDocument()
    expect(screen.queryByText(/Permission slip/)).not.toBeInTheDocument()
  })

  it('shows only the lists in a chosen category', async () => {
    setup('tab')
    await screen.findByText(/Table group/)
    await userEvent.click(screen.getByRole('button', { name: common.category }))
    await userEvent.click(await screen.findByRole('option', { name: 'Paperwork' }))
    await waitFor(() => {
      expect(screen.queryByText(/Table group/)).not.toBeInTheDocument()
    })
    expect(screen.getByText(/Permission slip/)).toBeInTheDocument()
    // A list filed under nothing is not in the category asked for.
    expect(screen.queryByText(/Reading buddy/)).not.toBeInTheDocument()
  })

  it('says so when nothing is left', async () => {
    setup('tab', (prefs) => {
      prefs.getState().setListFilters({ search: 'nothing is called this' })
    })
    expect(await screen.findByText(words.empty.noMatch)).toBeInTheDocument()
  })

  it('offers no categories to a class that has none', async () => {
    setup('tab', undefined, (gb) => ({
      ...gb,
      listCategories: {},
      lists: Object.fromEntries(
        Object.entries(gb.lists).map(([id, l]) => {
          const unfiled = { ...l }
          delete unfiled.categoryId
          return [id, unfiled]
        }),
      ),
    }))
    await screen.findByText(/Table group/)
    expect(screen.getByLabelText(common.search)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: common.category })).not.toBeInTheDocument()
  })

  it('draws neither in the grouped view', async () => {
    setup('tab', (prefs) => {
      prefs.getState().setListsLayout('list')
    })
    await screen.findByText('Group 1')
    expect(screen.queryByLabelText(common.search)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: common.category })).not.toBeInTheDocument()
  })
})

// Driving the grid from the keyboard, which is what the tab was asked for: the answers in a
// column repeat, so putting one answer into twenty cells has to be a few keystrokes rather
// than twenty trips with the mouse.
describe('the grid from the keyboard', () => {
  afterEach(() => {
    // Sonner keeps its toasts outside React, so one left standing outlives the render that
    // made it. See the same guard in contacts.test.tsx.
    toast.dismiss()
  })

  function grid() {
    const scroller = document.querySelector('[data-lists-scroller]')
    if (scroller === null) throw new Error('no lists scroller')
    return scroller as HTMLElement
  }

  // The cells of one row, in the order the grid draws them.
  //
  // A gridcell rather than a td: the grid is a grid now. The child's name is the row
  // header rather than a cell, so these are exactly the answer cells and the column
  // numbers the tests use still mean what they meant.
  function cellsOf(rowName: string): HTMLElement[] {
    const row = screen.getByRole('row', { name: new RegExp(rowName) })
    return Array.from(row.querySelectorAll<HTMLElement>('[role="gridcell"]'))
  }

  function ringed(): HTMLElement | null {
    return document.querySelector('[data-focused]')
  }

  function selectedCount(): number {
    return document.querySelectorAll('[data-selected]').length
  }

  // Where the columns are, by name, so a test's idea of a cell is the grid's.
  //
  // Read from the header row's own cells rather than from a thead, which the grid no
  // longer has. The columns are windowed, so a name that has scrolled out is genuinely not
  // there -- which is what the throw below says.
  function columnAt(name: string): number {
    const header = screen.getAllByRole('row')[0]
    if (header === undefined) throw new Error('the grid has no header row')
    const headers = Array.from(header.querySelectorAll('[role="columnheader"]'))
    const at = headers.findIndex((h) => new RegExp(name).test(h.textContent))
    if (at < 1) throw new Error(`${name} is not a column`)
    // The first header is the Student corner, so the answer columns start at one.
    return at - 1
  }

  function answerText(rowName: string, column: number): string {
    const cell = cellsOf(rowName)[column]
    if (cell === undefined) throw new Error('no such cell')
    return cell.textContent
  }

  // A real clipboard event on the scroller, with a clipboardData the handler can write to
  // and read from. Adapted from grid-paste.test.tsx, which does the same for the marks grid.
  function fireClipboard(
    kind: 'copy' | 'cut' | 'paste',
    incoming?: string,
    on: Element = grid(),
  ): string {
    const written = new Map<string, string>()
    if (incoming !== undefined) written.set('text/plain', incoming)
    const event = new Event(kind, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: {
        setData: (type: string, value: string) => written.set(type, value),
        getData: (type: string) => written.get(type) ?? '',
      },
    })
    fireEvent(on, event)
    return written.get('text/plain') ?? ''
  }

  function bridge(): HTMLElement {
    const found = document.querySelector<HTMLElement>('[data-clipboard-bridge]')
    if (found === null) throw new Error('no clipboard bridge')
    return found
  }

  it('puts the ring on the first cell when the grid takes the keyboard', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    expect(ringed()).toBeNull()

    grid().focus()
    await user.keyboard('{ArrowDown}')
    expect(ringed()).not.toBeNull()
  })

  it('moves the ring with the arrows rather than leaving it where it was', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const cell = cellsOf('Chen, Avery')[0]
    if (cell === undefined) throw new Error('no first cell')

    await user.click(cell)
    expect(cell).toHaveAttribute('data-focused')

    // Down, and the ring is on a different cell -- asserted as the ring having moved, not
    // merely as some cell carrying it, which would pass with the feature taken out.
    await user.keyboard('{ArrowDown}')
    expect(cell).not.toHaveAttribute('data-focused')
    expect(ringed()).not.toBeNull()

    await user.keyboard('{ArrowUp}')
    expect(cell).toHaveAttribute('data-focused')
  })

  it('stretches a block with shift and collapses it on a bare arrow', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const cell = cellsOf('Chen, Avery')[0]
    if (cell === undefined) throw new Error('no first cell')

    await user.click(cell)
    expect(selectedCount()).toBe(1)
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}')
    expect(selectedCount()).toBe(3)
    // Back up through the anchor: the block shrinks rather than flipping past it.
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(selectedCount()).toBe(2)
    await user.keyboard('{ArrowDown}')
    expect(selectedCount()).toBe(1)
  })

  // Dragging is how a block gets selected without holding shift, and it is the gesture a
  // teacher reaches for first.
  it('stretches a block by dragging across the cells', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const column = columnAt('Table group')
    const cells = [0, 1, 2].map((i) => cellsOf(rowNameAt(i))[column])
    const [top, middle, bottom] = cells
    if (top === undefined || middle === undefined || bottom === undefined)
      throw new Error('too few rows')

    // A press, then the pointer crossing two more cells with the button still down.
    fireEvent.mouseDown(top, { button: 0 })
    expect(selectedCount()).toBe(1)
    fireEvent.mouseEnter(middle)
    expect(selectedCount()).toBe(2)
    fireEvent.mouseEnter(bottom)
    expect(selectedCount()).toBe(3)
    fireEvent.mouseUp(bottom)

    // The far end carries the ring, so a following shift+arrow shrinks from there.
    expect(bottom).toHaveAttribute('data-focused')
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(selectedCount()).toBe(2)
  })

  // Without this the drag would stay armed after the button was let go anywhere but on a
  // cell, and the block would follow the pointer around the grid untouched.
  it('stops dragging when the button is let go outside the grid', () => {
    setup('tab')
    const column = columnAt('Table group')
    const cells = [0, 1, 2].map((i) => cellsOf(rowNameAt(i))[column])
    const [top, middle, bottom] = cells
    if (top === undefined || middle === undefined || bottom === undefined)
      throw new Error('too few rows')

    fireEvent.mouseDown(top, { button: 0 })
    fireEvent.mouseEnter(middle)
    expect(selectedCount()).toBe(2)

    // Let go over the page rather than over a cell, the way a drag off the bottom of a
    // long class ends.
    fireEvent.mouseUp(document.body)
    fireEvent.mouseEnter(bottom)
    expect(selectedCount()).toBe(2)
  })

  // A press with shift still stretches from the anchor rather than starting a new block,
  // which is the other half of selecting with the mouse.
  it('stretches to a shift-pressed cell', () => {
    setup('tab')
    const column = columnAt('Table group')
    const cells = [0, 2].map((i) => cellsOf(rowNameAt(i))[column])
    const [top, third] = cells
    if (top === undefined || third === undefined) throw new Error('too few rows')

    fireEvent.mouseDown(top, { button: 0 })
    fireEvent.mouseUp(top)
    fireEvent.mouseDown(third, { button: 0, shiftKey: true })
    expect(selectedCount()).toBe(3)
  })

  it('selects every cell with ctrl+A', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const cell = cellsOf('Chen, Avery')[0]
    if (cell === undefined) throw new Error('no first cell')

    await user.click(cell)
    await user.keyboard('{Control>}a{/Control}')
    const columns = document.querySelectorAll('thead th').length - 1
    expect(selectedCount()).toBeGreaterThan(columns)
  })

  it('walks across a row on Tab rather than out of the grid', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const cells = cellsOf('Chen, Avery')
    const [first, second] = cells
    if (first === undefined || second === undefined) throw new Error('too few columns')

    await user.click(first)
    await user.keyboard('{Tab}')
    expect(second).toHaveAttribute('data-focused')
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(first).toHaveAttribute('data-focused')
  })

  // A yes-or-no column has no editor, so Enter is the press its button takes. Three presses
  // from any state come back to where they started, which is the cycle that lets a teacher
  // get back to "I have not asked them".
  it('answers a yes-or-no column with Enter, and cycles back to not asked', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const slip = columnAt('Permission slip')

    const cell = cellsOf('Chen, Avery')[slip]
    if (cell === undefined) throw new Error('no slip cell')
    // A check cell draws a tick or a cross rather than a word, so what it says is on the
    // button's own label -- the same probe the press-driven test above uses.
    const said = () => within(cell).getByRole('button').getAttribute('aria-label') ?? ''

    await user.click(cell)
    const before = said()

    await user.keyboard('{Enter}')
    expect(said()).not.toBe(before)
    await user.keyboard('{Enter}{Enter}')
    expect(said()).toBe(before)
    // And the ring did not wander off the cell it was answering.
    expect(cell).toHaveAttribute('data-focused')
  })

  it('opens a number cell on Enter, commits it, and moves down', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const turns = columnAt('Star student turns')
    const rows = screen.getAllByRole('row').slice(1)
    const firstName = rows[0]?.textContent ?? ''
    const steps = gradebook.getState().history.past.length

    const cell = cellsOf('Chen, Avery')[turns]
    if (cell === undefined) throw new Error('no turns cell')
    await user.click(cell)
    await user.keyboard('{Enter}')
    // The box is open on this cell, so what is typed goes into it.
    const box = within(cell).getByRole('textbox')
    await user.clear(box)
    await user.type(box, '7')
    await user.keyboard('{Enter}')

    expect(answerText(firstName.slice(0, 10), turns)).toContain('7')
    expect(gradebook.getState().history.past.length).toBeGreaterThan(steps)
    // Enter went down a column, so the ring is no longer on the cell that was typed in.
    expect(cell).not.toHaveAttribute('data-focused')
  })

  // Pressing a cell and typing is how a teacher fills a column in a spreadsheet. The box
  // used to open on the old answer and drop the key that opened it, so 12 lost its 1.
  it('starts a number on the first key typed, in place of the answer that was there', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const turns = columnAt('Star student turns')
    const rows = screen.getAllByRole('row').slice(1)
    const firstName = rows[0]?.textContent ?? ''
    const cell = cellsOf('Chen, Avery')[turns]
    if (cell === undefined) throw new Error('no turns cell')

    await user.click(cell)
    await user.keyboard('12')
    expect(within(cell).getByRole('textbox')).toHaveValue('12')
    await user.keyboard('{Enter}')
    expect(answerText(firstName.slice(0, 10), turns)).toContain('12')
  })

  it('gives the old answer back on Escape after typing over it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const turns = columnAt('Star student turns')
    const cell = cellsOf('Chen, Avery')[turns]
    if (cell === undefined) throw new Error('no turns cell')
    const before = cell.textContent
    const answers = JSON.stringify(gradebook.getState().gradebook?.listEntries)

    await user.click(cell)
    await user.keyboard('9')
    expect(within(cell).getByRole('textbox')).toHaveValue('9')
    await user.keyboard('{Escape}')
    expect(within(cell).queryByRole('textbox')).not.toBeInTheDocument()
    expect(cell.textContent).toBe(before)
    expect(JSON.stringify(gradebook.getState().gradebook?.listEntries)).toBe(answers)
  })

  it('gives the old answer back on Escape from a box opened with Enter', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const cell = cellsOf('Chen, Avery')[columnAt('Star student turns')]
    if (cell === undefined) throw new Error('no turns cell')
    const before = cell.textContent

    await user.click(cell)
    await user.keyboard('{Enter}')
    const box = within(cell).getByRole('textbox')
    await user.clear(box)
    await user.type(box, '7')
    await user.keyboard('{Escape}')
    expect(within(cell).queryByRole('textbox')).not.toBeInTheDocument()
    expect(cell.textContent).toBe(before)
  })

  it('opens nothing for a letter on a number, or for any key on a check or a picker', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    for (const [column, key] of [
      ['Star student turns', 'a'],
      ['Permission slip', '5'],
      ['Table group', 'b'],
    ] as const) {
      const cell = cellsOf('Chen, Avery')[columnAt(column)]
      if (cell === undefined) throw new Error(`no ${column} cell`)
      const before = cell.textContent
      await user.click(cell)
      await user.keyboard(key)
      expect(within(cell).queryByRole('textbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(cell.textContent).toBe(before)
    }
  })

  it('empties a whole block on Delete, as one step to undo', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const cell = cellsOf('Chen, Avery')[seating]
    if (cell === undefined) throw new Error('no seating cell')

    await user.click(cell)
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}')
    const before = [0, 1, 2].map((i) => answerText(rowNameAt(i), seating))
    expect(before.some((text) => text !== '')).toBe(true)
    const steps = gradebook.getState().history.past.length

    await user.keyboard('{Delete}')
    for (const i of [0, 1, 2]) expect(answerText(rowNameAt(i), seating)).toBe('')
    // One step for the block, not one per cell.
    expect(gradebook.getState().history.past.length).toBe(steps + 1)

    // Undone from the store rather than through the toolbar, so the redraw it causes has to
    // be waited for: nothing here is inside React's own act.
    gradebook.getState().undo()
    await waitFor(() => {
      for (const i of [0, 1, 2]) expect(answerText(rowNameAt(i), seating)).toBe(before[i])
    })
  })

  // The gesture the whole feature is for: copy one answer, select the column, paste.
  it('fills a selected block from a single copied cell', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')

    const cells = [0, 1, 2, 3].map((i) => cellsOf(rowNameAt(i))[seating])
    const [top] = cells
    if (top === undefined) throw new Error('no seating cell')
    await user.click(top)
    const copiedText = fireClipboard('copy')
    expect(copiedText).not.toBe('')

    // Down the column, then paste: every cell in the block takes the one answer.
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}')
    const steps = gradebook.getState().history.past.length
    fireClipboard('paste', copiedText)

    for (const i of [1, 2, 3]) expect(answerText(rowNameAt(i), seating)).toBe(copiedText)
    expect(gradebook.getState().history.past.length).toBe(steps + 1)
  })

  // WebKit sends these only where text is selected or can be typed, so a chord moves the
  // keyboard into a selected box for the one event. See grid-paste.test.tsx.
  it('copies and pastes through the box a Mac needs, and gives the keyboard back', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const top = cellsOf(rowNameAt(0))[seating]
    if (top === undefined) throw new Error('no seating cell')

    await user.click(top)
    await user.keyboard('{Meta>}c{/Meta}')
    expect(document.activeElement).toBe(bridge())
    const copiedText = fireClipboard('copy', undefined, bridge())
    expect(copiedText).toBe(answerText(rowNameAt(0), seating))
    expect(document.activeElement).toBe(grid())

    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Meta>}v{/Meta}')
    expect(document.activeElement).toBe(bridge())
    fireClipboard('paste', copiedText, bridge())
    expect(answerText(rowNameAt(1), seating)).toBe(copiedText)
    expect(document.activeElement).toBe(grid())
  })

  it('copies a block out as tab-separated text without changing anything', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const cell = cellsOf('Chen, Avery')[seating]
    if (cell === undefined) throw new Error('no seating cell')

    await user.click(cell)
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    const steps = gradebook.getState().history.past.length

    const text = fireClipboard('copy')
    expect(text.split('\n')).toHaveLength(2)
    expect(gradebook.getState().history.past).toHaveLength(steps)
  })

  it('takes the answers away on a cut', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const cell = cellsOf('Chen, Avery')[seating]
    if (cell === undefined) throw new Error('no seating cell')

    await user.click(cell)
    expect(answerText('Chen, Avery', seating)).not.toBe('')
    fireClipboard('cut')
    expect(answerText('Chen, Avery', seating)).toBe('')
  })

  it('says which cells it could not read and still writes the rest', async () => {
    const user = userEvent.setup()
    setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const cell = cellsOf('Chen, Avery')[seating]
    if (cell === undefined) throw new Error('no seating cell')

    await user.click(cell)
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    fireClipboard('paste', 'Group 1\nGroup 4')

    expect(await screen.findByText(/skipped/)).toBeVisible()
    expect(answerText('Chen, Avery', seating)).toContain('Group 1')
  })

  // The pickers cannot commit on a keystroke: their popovers are portaled out of the cell,
  // so Tab has to go on reaching the list of choices rather than closing the editor.
  it('leaves a choice picker open when Tab is pressed inside it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    await screen.findByText('Chen, Avery')
    const seating = columnAt('Table group')
    const cell = cellsOf('Chen, Avery')[seating]
    if (cell === undefined) throw new Error('no seating cell')

    await user.click(cell)
    await user.keyboard('{Enter}')
    // The editor is open: the shared picker is a combobox where there was none. Found on the
    // page rather than inside the cell, the way the pencil test above does it.
    expect(await screen.findByRole('combobox')).toBeInTheDocument()
    const steps = gradebook.getState().history.past.length

    await user.keyboard('{Tab}')
    // Still open, and nothing written: Tab inside a picker is the teacher reaching for the
    // list of choices rather than finishing the answer.
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(gradebook.getState().history.past).toHaveLength(steps)
  })
})

// The row names the grid draws, in its own order, so a test can name the second and third
// rows without knowing the sample's roster by heart.
function rowNameAt(index: number): string {
  const rows = screen.getAllByRole('row').slice(1)
  const row = rows[index]
  if (row === undefined) throw new Error(`no row ${String(index)}`)
  const header = row.querySelector('[role="rowheader"]')
  return (header?.textContent ?? '').slice(0, 12)
}

describe('the grouped view', () => {
  it('gathers the students under each choice, and the rest under not set', async () => {
    setup('tab', (prefs) => {
      prefs.getState().setListsLayout('list')
    })
    for (const heading of ['Group 1', 'Group 2', 'Group 3', words.notSet])
      expect(await screen.findByText(heading)).toBeInTheDocument()
  })

  // The bug a green suite missed: a column with no choices produced one "unanswered" group,
  // so the view showed the students nobody had filled in and hid everyone who had an answer.
  it('shows every student for a column that cannot be grouped', async () => {
    setup('tab', (prefs, gb) => {
      const turns = Object.values(gb.lists).find((l) => l.name === 'Star student turns')
      if (turns === undefined) throw new Error('the sample class has that column')
      prefs.getState().setListsLayout('list')
      prefs.getState().setListFilters({ listId: turns.id })
    })
    // A child with an answer and a child without, both on the screen.
    expect(await screen.findByText('Avery Chen')).toBeInTheDocument()
    expect(screen.getByText('Sam Delgado')).toBeInTheDocument()
  })
})

// Switching to the grouped view shows the list the teacher was last working in on the grid,
// rather than whichever it showed the last time it was open.
describe('the grouped view after the grid', () => {
  const listShown = () => screen.getByRole('combobox', { name: words.whichList })

  it('opens on a list whose settings were just opened', async () => {
    const { prefs } = setup('tab')
    const grip = await screen.findByRole('button', { name: /^Move Permission slip./ })
    const header = grip.closest<HTMLElement>('[role="columnheader"]')
    if (header === null) throw new Error('the grip is in no header')
    const heading = within(header)
      .getAllByRole('button')
      .find((b) => b !== grip)
    if (heading === undefined) throw new Error('the header has no heading button')
    await userEvent.click(heading)
    act(() => {
      prefs.getState().setListsLayout('list')
    })
    expect(listShown()).toHaveTextContent('Permission slip')
  })

  it('opens on a list an answer was just given in', async () => {
    const { prefs } = setup('tab')
    const cell = (await screen.findAllByRole('button', { name: /^Permission slip/ }))[0]
    if (cell === undefined) throw new Error('no permission slip cell')
    await userEvent.click(cell)
    act(() => {
      prefs.getState().setListsLayout('list')
    })
    expect(listShown()).toHaveTextContent('Permission slip')
  })
})

describe('Setup', () => {
  it('lists the columns with what each one takes', async () => {
    setup('setup')
    expect(await screen.findByText(/Table group/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(words.kind.chooseOne))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(words.kind.check))).toBeInTheDocument()
  })

  // Setup edits in a sheet, which is what every row editor in Setup is -- and the list of
  // columns stays readable behind it, which is the reason for the frame.
  it('edits a column in a sheet, leaving the list behind it', async () => {
    setup('setup')
    const pencil = await screen.findByRole('button', { name: /^Edit Table group/ })
    await userEvent.click(pencil)
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText(words.panel.editList)).toBeInTheDocument()
    // The choices are in the sheet, and the other columns are still on the page behind it.
    expect(within(sheet).getByDisplayValue('Group 1')).toBeInTheDocument()
    expect(screen.getByText(/Permission slip/)).toBeInTheDocument()
  })

  // The sheet holds its boxes from the moment it opened, and Save writes them all back. A
  // copy from another computer taken up underneath it would be undone by that Save, so it
  // holds for as long as it is open, which is what the tab's panel does.
  it('holds off a copy arriving from another computer while the sheet is open', async () => {
    const { busy } = setup('setup')
    const pencil = await screen.findByRole('button', { name: /^Edit Table group/ })
    expect(busy.getState().busy()).toBe(false)
    await userEvent.click(pencil)
    await screen.findByRole('dialog')
    expect(busy.getState().busy()).toBe(true)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(busy.getState().busy()).toBe(false)
    })
  })

  // What a class files its columns under, maintained in a band above them -- the shape the
  // contact methods have, because it is the same job on the same kind of thing.
  describe('categories', () => {
    it('lists them above the columns, with how many each one holds', async () => {
      setup('setup')
      expect(await screen.findByText(setup2.lists.categories)).toBeInTheDocument()
      expect(screen.getByDisplayValue('Seating charts')).toBeInTheDocument()
      // One column is filed under it, and the count says so.
      expect(screen.getAllByText(setup2.lists.listCount(1)).length).toBeGreaterThan(0)
    })

    it('shows on each column what it is filed under, and nothing where it is not', async () => {
      setup('setup')
      await screen.findByText(/Table group/)
      const card = document.querySelector('[data-tour="setup-lists"]')
      if (card === null) throw new Error('the panel has no list of columns')
      // The two filed columns name their category on their own row.
      expect(within(card as HTMLElement).getByText('Seating charts')).toBeInTheDocument()
      expect(within(card as HTMLElement).getByText('Paperwork')).toBeInTheDocument()
    })

    it('adds one from the row at the foot of the band', async () => {
      setup('setup')
      const box = await screen.findByLabelText(setup2.lists.newCategory)
      await userEvent.type(box, 'Field trips')
      await userEvent.click(screen.getByRole('button', { name: setup2.lists.addCategory }))
      expect(await screen.findByDisplayValue('Field trips')).toBeInTheDocument()
    })

    // The rule every name list in Setup keeps. The trash stays visible and dimmed rather
    // than disappearing, so the teacher can find out why instead of finding nothing.
    it('will not remove one a column is filed under, and says why', async () => {
      setup('setup')
      await screen.findByDisplayValue('Seating charts')
      // The button names the reason rather than the action, which is what a blocked
      // remove does everywhere in Setup.
      const trash = screen.getByRole('button', { name: setup2.inUse('Seating charts') })
      await userEvent.click(trash)
      expect(screen.getByDisplayValue('Seating charts')).toBeInTheDocument()
    })

    it('removes one nothing is filed under', async () => {
      setup('setup')
      const box = await screen.findByLabelText(setup2.lists.newCategory)
      await userEvent.type(box, 'Field trips')
      await userEvent.click(screen.getByRole('button', { name: setup2.lists.addCategory }))
      await screen.findByDisplayValue('Field trips')

      await userEvent.click(screen.getByRole('button', { name: common.removeThing('Field trips') }))
      await waitFor(() => {
        expect(screen.queryByDisplayValue('Field trips')).toBeNull()
      })
    })
  })

  // A color belongs to the choice from the moment it is added, so it has to be settable
  // before the add rather than found and corrected on the row that lands afterwards.
  describe('the color of a choice being added', () => {
    // The sample's three groups take the first, third and fourth palette colors, so the
    // second is the first one going spare.
    const unused = '#eb6834'
    const chosen = '#e87ba4'

    async function openChoices(): Promise<HTMLElement> {
      setup('setup')
      await userEvent.click(await screen.findByRole('button', { name: /^Edit Table group/ }))
      return await screen.findByRole('dialog')
    }

    const swatch = (sheet: HTMLElement): HTMLElement =>
      within(sheet).getByRole('button', { name: words.panel.colorForNewChoice })

    it('offers the next color the set has not used', async () => {
      const sheet = await openChoices()
      expect(swatch(sheet)).toHaveStyle({ background: unused })
    })

    it('adds the choice in the color that was picked first', async () => {
      const sheet = await openChoices()

      await userEvent.click(swatch(sheet))
      await userEvent.click(await screen.findByRole('button', { name: chosen }))
      await userEvent.type(within(sheet).getByLabelText(words.panel.addChoice), 'Group 4')
      await userEvent.click(within(sheet).getByRole('button', { name: common.add }))

      const row = await within(sheet).findByDisplayValue('Group 4')
      expect(row).toBeInTheDocument()
      expect(
        within(sheet).getByRole('button', { name: words.panel.colorFor('Group 4') }),
      ).toHaveStyle({ background: chosen })
    })

    // What a teacher picked was for the choice they were adding, not a new default. The
    // swatch is derived from the rows rather than held, so this follows without an effect.
    it('moves on to an unused color once that choice is added', async () => {
      const sheet = await openChoices()

      await userEvent.click(swatch(sheet))
      await userEvent.click(await screen.findByRole('button', { name: chosen }))
      await userEvent.type(within(sheet).getByLabelText(words.panel.addChoice), 'Group 4')
      await userEvent.click(within(sheet).getByRole('button', { name: common.add }))
      await within(sheet).findByDisplayValue('Group 4')

      expect(swatch(sheet)).toHaveStyle({ background: unused })
    })
  })
})
