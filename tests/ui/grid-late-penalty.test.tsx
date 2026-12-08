import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook, LatePenalty } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// A cell shows what the work counts for, so that a column of numbers agrees with the grade
// at the end of the row. What the work earned is in the panel, and it is still what the
// editor opens with -- which is the part that would quietly lose a teacher's mark if it
// broke.

const KEYS_PANEL = 'Accepted entries'
const SCORE_PANEL = 'Score details'

function docking(penalty: LatePenalty): Gradebook {
  const gb = buildElementaryGradebook()
  return {
    ...gb,
    sections: Object.fromEntries(
      Object.entries(gb.sections).map(([id, s]) => [
        id,
        { ...s, gradingPolicy: { ...s.gradingPolicy, latePenalty: penalty } },
      ]),
    ),
  }
}

function setup(options: { penalty?: LatePenalty; hints?: boolean } = {}) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(docking(options.penalty ?? { kind: 'points', amount: 4 }))
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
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

// The first score cell of the first row. Column 0 is the grade, so the first assignment is
// the one after it. That assignment is out of 10.
function firstScoreCell() {
  const grid = screen.getByRole('grid')
  const row = within(grid).getAllByRole('row')[1]
  if (row === undefined) throw new Error('no rows')
  const cell = within(row).getAllByRole('gridcell')[1]
  if (cell === undefined) throw new Error('no cell')
  return cell
}

describe('a docked cell in the grid', () => {
  it('shows what the work counts for, not what was typed', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    // The parser takes a trailing L as "handed in late".
    await user.keyboard('8 L{Enter}')

    // 8 out of 10 with 4 points off is 4.
    expect(firstScoreCell()).toHaveTextContent('4')
  })

  it('still opens the editor on the number that was entered', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.keyboard('8 L{Enter}')

    // Back onto the same cell and open it. A teacher retyping what they see must not dock
    // the paper a second time.
    await user.click(firstScoreCell())
    await user.keyboard('{Enter}')
    expect(screen.getByRole('textbox')).toHaveValue('8')
  })

  it('spells the deduction out on the panel', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.keyboard('8 L{Enter}')
    await user.click(firstScoreCell())

    // What the work earned, as figures, then what came off it in the caution orange.
    const panel = await screen.findByRole('dialog', { name: KEYS_PANEL })
    expect(within(panel).getByText('8/10')).toBeInTheDocument()
    expect(within(panel).getByText('− 4')).toBeInTheDocument()
  })

  // The keys are the teacher's "show editor controls" preference. The breakdown is not:
  // it explains a number already on the screen, so switching the keys off must not leave
  // a docked score with no way to find out where it came from.
  it('explains itself even when the editor keys are switched off', async () => {
    const user = userEvent.setup()
    setup({ hints: false })
    await user.click(firstScoreCell())
    await user.keyboard('8 L{Enter}')
    await user.click(firstScoreCell())

    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    expect(within(panel).getByText('− 4')).toBeInTheDocument()
    // Only the breakdown: the keys stay behind the preference that governs them.
    expect(within(panel).queryByText('Missing')).not.toBeInTheDocument()
  })

  // The breakdown follows the pointer, not the ring: resting on a docked cell explains it
  // without anything being clicked.
  it('spells the deduction out for the cell under the pointer', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    // Enter moves the ring down, so the ring is on a different cell than the pointer.
    await user.keyboard('8 L{Enter}')
    await user.hover(firstScoreCell())

    // The figures and the deduction, and no keys: the ring is on another cell, so its
    // controls are not what resting here asked about.
    const panel = await screen.findByRole('dialog', { name: SCORE_PANEL })
    expect(within(panel).getByText('8/10')).toBeInTheDocument()
    expect(within(panel).getByText('80.0%')).toBeInTheDocument()
    expect(within(panel).getByText('− 4')).toBeInTheDocument()
    expect(within(panel).queryByText('Missing')).not.toBeInTheDocument()
  })

  it('leaves an on-time score alone', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(firstScoreCell())
    await user.keyboard('8{Enter}')

    expect(firstScoreCell()).toHaveTextContent('8')
  })

  // A class that docks nothing is the default, and marking a paper late in one must not
  // change what the cell says.
  it('leaves a late score alone when the class docks nothing', async () => {
    const user = userEvent.setup()
    setup({ penalty: { kind: 'none' } })
    await user.click(firstScoreCell())
    await user.keyboard('8 L{Enter}')

    expect(firstScoreCell()).toHaveTextContent('8')
  })
})
