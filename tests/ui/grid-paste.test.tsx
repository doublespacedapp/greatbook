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
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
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
        <Toaster />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

function model(store: GradebookStore): GridModel {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  return selectGridModel(gb, section.id, {})
}

function cellAt(row: number, col: number): HTMLElement {
  const grid = screen.getByRole('grid')
  const tr = within(grid).getAllByRole('row')[row + 1]
  if (tr === undefined) throw new Error(`no row ${String(row)}`)
  const cell = within(tr).getAllByRole('gridcell').slice(1)[col]
  if (cell === undefined) throw new Error(`no cell ${String(row)},${String(col)}`)
  return cell
}

function scoreAt(store: GradebookStore, m: GridModel, row: number, col: number) {
  const student = m.rows[row]?.student
  const assignment = m.columns[col]
  if (student === undefined || assignment === undefined) throw new Error('fixture changed')
  return store.getState().gradebook?.scores[scoreKey(student.id, assignment.id)]
}

// Copy and cut are dispatched by hand rather than through userEvent.
//
// userEvent's copy() reads the document's text selection and returns before dispatching
// anything when there is none, and it also skips writing to its clipboard stub when the
// handler calls preventDefault. A grid has no text selection -- it has a block of cells --
// so neither of those paths can reach this handler. Chromium does dispatch copy to the
// focused element with no text selected, so the event is built here and the text it
// carries away is asserted. WebKit does not, which is what the bridge below is for.
function fireClipboard(
  kind: 'copy' | 'cut' | 'paste',
  { on = scroller(), incoming }: { on?: Element; incoming?: string } = {},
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

function scroller(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-grid-scroller]')
  if (found === null) throw new Error('no scroller')
  return found
}

function bridge(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-clipboard-bridge]')
  if (found === null) throw new Error('no clipboard bridge')
  return found
}

describe('grid clipboard', () => {
  it('copies a block as tab-separated rows a spreadsheet can read', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()

    // Known values, so the text on the clipboard is not the fixture's business.
    await user.click(cellAt(0, 0))
    await user.keyboard('6{Enter}7{Enter}')
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    const steps = gradebook.getState().history.past.length

    expect(fireClipboard('copy')).toBe('6\n7')
    // Copying changed nothing.
    expect(gradebook.getState().history.past).toHaveLength(steps)
  })

  it('copies a wider block as tab-separated columns', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()

    await user.click(cellAt(0, 0))
    await user.keyboard('6{Tab}8{Enter}')
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')

    expect(fireClipboard('copy')).toBe('6\t8')
    expect(gradebook.getState().gradebook).not.toBeNull()
  })

  it('pastes a block of scores as one undo step', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    // The fixture has scores of its own in these cells, so what undo has to restore is
    // whatever was there rather than nothing.
    const before = [
      scoreAt(gradebook, m, 0, 0),
      scoreAt(gradebook, m, 0, 1),
      scoreAt(gradebook, m, 1, 0),
      scoreAt(gradebook, m, 1, 1),
    ]
    const steps = gradebook.getState().history.past.length
    await user.paste('7\t8\n9\t10')

    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 7 })
    expect(scoreAt(gradebook, m, 0, 1)?.status).toEqual({ kind: 'scored', value: 8 })
    expect(scoreAt(gradebook, m, 1, 0)?.status).toEqual({ kind: 'scored', value: 9 })
    expect(scoreAt(gradebook, m, 1, 1)?.status).toEqual({ kind: 'scored', value: 10 })
    // Four cells, one step.
    expect(gradebook.getState().history.past).toHaveLength(steps + 1)
    expect(screen.getByText('Pasted 4 scores.')).toBeInTheDocument()

    gradebook.getState().undo()
    expect([
      scoreAt(gradebook, m, 0, 0),
      scoreAt(gradebook, m, 0, 1),
      scoreAt(gradebook, m, 1, 0),
      scoreAt(gradebook, m, 1, 1),
    ]).toEqual(before)
  })

  it('fills a whole selected block from a single copied value', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}')
    await user.paste('5')

    for (const [row, col] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const)
      expect(scoreAt(gradebook, m, row, col)?.status).toEqual({ kind: 'scored', value: 5 })
  })

  it('writes the cells it can read and says what it skipped', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.paste('6\tn/a')

    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 6 })
    expect(await screen.findByText(/Pasted 1 score\./)).toBeInTheDocument()
    expect(screen.getByText(/1 cell skipped/)).toBeInTheDocument()
  })

  it('cuts a block onto the clipboard and clears it in one step', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('6{Enter}7{Enter}')
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    const steps = gradebook.getState().history.past.length

    expect(fireClipboard('cut')).toBe('6\n7')
    expect(scoreAt(gradebook, m, 0, 0)).toBeUndefined()
    expect(scoreAt(gradebook, m, 1, 0)).toBeUndefined()
    expect(gradebook.getState().history.past).toHaveLength(steps + 1)

    gradebook.getState().undo()
    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 6 })
  })

  it('leaves the cell editor its own paste', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    // Enter opens the editor on whatever the cell already holds, so the cell is emptied
    // first and the editor opens blank. A paste there is text going into the box, not a
    // block landing on the grid, so the neighbouring cell must not be touched.
    await user.click(cellAt(0, 0))
    await user.keyboard('{Delete}{Enter}')
    await user.paste('4')
    await user.keyboard('{Enter}')

    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 4 })
    expect(scoreAt(gradebook, m, 0, 1)?.status).not.toEqual({ kind: 'scored', value: 4 })
  })
})

// WebKit sends a copy, cut or paste only where text is selected or can be typed, so the
// grid moves the keyboard into a selected box for the one event and takes it back after.
// jsdom sends nothing on a chord either, so each test presses the chord and then fires
// the event where WebKit would: on whatever has the focus.
describe('grid clipboard in WebKit', () => {
  it('hands a copy chord the selected box, and copies the block through it', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(cellAt(0, 0))
    await user.keyboard('6{Enter}7{Enter}')
    await user.click(cellAt(0, 0))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    // By hand rather than through userEvent, which keeps a selection of its own for a
    // textarea and puts it back over the one the grid made when the box takes the focus.
    fireEvent.keyDown(scroller(), { key: 'c', metaKey: true })

    const box = bridge()
    expect(document.activeElement).toBe(box)
    if (!(box instanceof HTMLTextAreaElement)) throw new Error('the bridge is not a textarea')
    // Something is selected, or WebKit would still have nothing to copy.
    expect(box.selectionEnd - box.selectionStart).toBeGreaterThan(0)

    expect(fireClipboard('copy', { on: box })).toBe('6\n7')
    expect(document.activeElement).toBe(scroller())
  })

  it('pastes a block through the box on Ctrl+V as well as Cmd+V', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('{Control>}v{/Control}')
    expect(document.activeElement).toBe(bridge())
    fireClipboard('paste', { on: bridge(), incoming: '7\t8' })

    expect(scoreAt(gradebook, m, 0, 0)?.status).toEqual({ kind: 'scored', value: 7 })
    expect(scoreAt(gradebook, m, 0, 1)?.status).toEqual({ kind: 'scored', value: 8 })
    expect(document.activeElement).toBe(scroller())
  })

  it('cuts through the box', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('6{Enter}')
    await user.click(cellAt(0, 0))
    await user.keyboard('{Meta>}x{/Meta}')
    expect(document.activeElement).toBe(bridge())

    expect(fireClipboard('cut', { on: bridge() })).toBe('6')
    expect(scoreAt(gradebook, m, 0, 0)).toBeUndefined()
    expect(document.activeElement).toBe(scroller())
  })

  it('takes the keyboard back on the next key when no event came', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const m = model(gradebook)

    await user.click(cellAt(0, 0))
    await user.keyboard('{Meta>}v{/Meta}')
    expect(document.activeElement).toBe(bridge())
    await user.keyboard('{ArrowDown}')

    expect(document.activeElement).toBe(scroller())
    // And the key still did what it does in the grid: the ring moved, so a score typed
    // now lands in the next row.
    await user.keyboard('5{Enter}')
    expect(scoreAt(gradebook, m, 1, 0)?.status).toEqual({ kind: 'scored', value: 5 })
  })

  // Held twice over: the editor stops its keys reaching the grid, and the grid's handler
  // returns before the bridge while an editor is open. Taking either one away alone
  // leaves this passing; it is here for the pair.
  it('leaves an open editor its own clipboard', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(cellAt(0, 0))
    await user.keyboard('{Enter}')
    const editor = document.activeElement
    expect(editor).toBeInstanceOf(HTMLInputElement)
    await user.keyboard('{Meta>}v{/Meta}')

    expect(document.activeElement).toBe(editor)
  })
})
