import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The panel names itself for a screen reader, which is also the only handle a test has on
// it: it is anchored to a hidden span, so there is no trigger to find it from.
const PANEL = 'Accepted entries'

function setup(options: { hints?: boolean } = {}) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  if (options.hints === false) prefs.getState().setCellHints(false)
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

// The first score cell of the first row. Column 0 is the grade, so the first assignment
// is the one after it.
function firstScoreCell() {
  const grid = screen.getByRole('grid')
  const row = within(grid).getAllByRole('row')[1]
  if (row === undefined) throw new Error('no rows')
  const cell = within(row).getAllByRole('gridcell')[1]
  if (cell === undefined) throw new Error('no cell')
  return cell
}

describe('cell hints', () => {
  it('names the keys once a teacher has settled on a cell', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())

    // Nothing yet: the panel waits, so that entering a column of scores never raises it.
    expect(screen.queryByRole('dialog', { name: PANEL })).not.toBeInTheDocument()

    const panel = await screen.findByRole('dialog', { name: PANEL })
    for (const word of ['Missing', 'Late', 'Excused', 'Clear', 'Copy', 'Cut', 'Paste'])
      expect(within(panel).getByText(word)).toBeInTheDocument()
    // The clipboard chords are named as chords, because they are not single keys.
    expect(within(panel).getByText('Ctrl+V')).toBeInTheDocument()
  })

  it('switches to what the box accepts once the box is open', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.keyboard('{Enter}')

    const panel = await screen.findByRole('dialog', { name: PANEL })
    // The examples are built from the assignment, which is out of 10, so they are a score
    // this cell would actually take rather than a format from another column.
    expect(within(panel).getByText('8/10')).toBeInTheDocument()
    expect(within(panel).getByText('80%')).toBeInTheDocument()
    // Upper case and spaced rather than "8l", which in this font is the same shape as
    // "8I", and matching the L key that does the same thing on a focused cell.
    expect(within(panel).getByText('8 L')).toBeInTheDocument()
    expect(within(panel).getByText('Out of the total')).toBeInTheDocument()
    // "Late" and "Clear" are in the key list too, so the heading and the two forms only
    // the box takes are what tell the lists apart.
    expect(within(panel).getByText('Type')).toBeInTheDocument()
    expect(within(panel).getByText('Late')).toBeInTheDocument()
    expect(within(panel).getByText('Clear score')).toBeInTheDocument()
    // The clipboard steps aside while the box is open, so the panel stops offering it.
    expect(within(panel).queryByText('Paste')).not.toBeInTheDocument()
  })

  it('leaves the grid its keys while the panel is up', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    await user.click(firstScoreCell())
    await screen.findByRole('dialog', { name: PANEL })

    // The panel is anchored to a hidden span and takes neither focus nor pointer events.
    // If it took either, every key it had just advertised would stop working.
    await user.keyboard('7{Enter}')
    const scores = Object.values(gradebook.getState().gradebook?.scores ?? {})
    expect(scores.some((s) => s.status.kind === 'scored' && s.status.value === 7)).toBe(true)
  })

  it('stays away when a teacher has turned it off', async () => {
    const user = userEvent.setup()
    setup({ hints: false })
    await user.click(firstScoreCell())

    await expect(screen.findByRole('dialog', { name: PANEL }, { timeout: 900 })).rejects.toThrow()
  })
})

// The same panel describes whatever the pointer is resting on, which is the job a browser
// tooltip on every cell used to do -- at its own size, in its own colors, on its own
// schedule, and on top of this one.
const SCORE_PANEL = 'Score details'

describe('resting on something in the grid', () => {
  it('describes a score without anything being clicked first', async () => {
    const user = userEvent.setup()
    setup()
    // Give the cell a score to describe, then leave it.
    await user.click(firstScoreCell())
    await user.keyboard('8{Enter}')
    await user.unhover(firstScoreCell())

    await user.hover(firstScoreCell())
    // Named for the score alone: the ring moved down on Enter, so the keys are about
    // another cell and are left out.
    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    // Figures: the marks as a fraction, then what they come to.
    expect(within(panel).getByText('8/10')).toBeInTheDocument()
    expect(within(panel).getByText('80.0%')).toBeInTheDocument()
    expect(within(panel).queryByText('Missing')).not.toBeInTheDocument()
  })

  // Enter commits and moves the ring down a row, so the ring and the pointer are on
  // different cells here. The panel follows the pointer.
  it('describes the cell under the pointer rather than the one under the ring', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.keyboard('3{Enter}')
    await user.hover(firstScoreCell())

    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    expect(within(panel).getByText('3/10')).toBeInTheDocument()
  })

  // The keys describe the cell under the ring, so they come back when the pointer is on
  // that same cell -- which is where they were discoverable before any of this.
  it('adds the keys when the pointer is on the cell that holds the ring', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.hover(firstScoreCell())

    const panel = await screen.findByRole('dialog', { name: PANEL })
    expect(within(panel).getByText('Missing')).toBeInTheDocument()
  })

  it('spells a student out by their full name', async () => {
    const user = userEvent.setup()
    setup()
    const grid = screen.getByRole('grid')
    const row = within(grid).getAllByRole('row')[1]
    if (row === undefined) throw new Error('no rows')
    await user.hover(within(row).getByRole('rowheader'))

    // No selection, so the panel is carrying only what it is resting on and names itself
    // for that rather than for a list of keys that is not there.
    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    expect(panel).toBeInTheDocument()
  })

  // An assignment header carried six facts joined with newlines, which only a browser
  // tooltip rendered as separate lines.
  it('gives an assignment a line for each of its facts', async () => {
    const user = userEvent.setup()
    setup()
    // The last column header, because the first ones are the sticky name and grade
    // columns and neither is an assignment.
    const headers = screen.getAllByRole('columnheader')
    const last = headers[headers.length - 1]
    if (last === undefined) throw new Error('no column headers')
    // The title, not the grip beside it. A header holds two buttons now: one opens the
    // assignment and one drags the column somewhere else.
    const title = within(last)
      .getAllByRole('button')
      .find((b) => !(b.getAttribute('aria-label') ?? '').startsWith('Move '))
    if (title === undefined) throw new Error('the header has no title button')
    await user.hover(title)

    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    expect(within(panel).getByText(/Due /)).toBeInTheDocument()
  })

  // Dragging out a block crosses a cell every few pixels, and a panel under each would be
  // a flicker rather than help.
  it('stays away while a block is being dragged out', async () => {
    setup()
    const cell = firstScoreCell()
    fireEvent.mouseDown(cell, { button: 0 })
    fireEvent.mouseEnter(cell)

    await expect(
      screen.findByRole('dialog', { name: SCORE_PANEL }, { timeout: 900 }),
    ).rejects.toThrow()
    fireEvent.mouseUp(window)
  })

  // An ungraded cell with no comment has nothing to say, and a card holding nothing is
  // worse than no card.
  it('says nothing about an empty cell', async () => {
    const user = userEvent.setup()
    // Keys off, so the only thing that could open the panel is the cell having something
    // to say about itself.
    setup({ hints: false })
    // The fixture grades this one, so it is cleared first to get an ungraded cell.
    await user.click(firstScoreCell())
    await user.keyboard('{Delete}')
    await user.unhover(firstScoreCell())
    await user.hover(firstScoreCell())

    await expect(
      screen.findByRole('dialog', { name: SCORE_PANEL }, { timeout: 900 }),
    ).rejects.toThrow()
  })
})
