import { render, screen, waitFor, within } from '@testing-library/react'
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

// The Comment button in the Grades toolbar: the way to a score's comment that does not
// need a right-click.

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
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

// The first score cell of the first row. Column 0 is the grade.
function firstScoreCell() {
  const grid = screen.getByRole('grid')
  const row = within(grid).getAllByRole('row')[1]
  if (row === undefined) throw new Error('no rows')
  const cell = within(row).getAllByRole('gridcell')[1]
  if (cell === undefined) throw new Error('no cell')
  return cell
}

const comments = (stores: AppStores) =>
  Object.values(stores.gradebook.getState().gradebook?.scores ?? {})
    .map((s) => s.comment)
    .filter((c) => c !== undefined)

describe('the Comment button in the Grades toolbar', () => {
  it('is switched off until a scored cell is selected', async () => {
    const user = userEvent.setup()
    setup()

    expect(screen.getByRole('button', { name: 'Add comment' })).toBeDisabled()

    await user.click(firstScoreCell())

    expect(screen.getByRole('button', { name: 'Add comment' })).toBeEnabled()
  })

  it('writes a comment on the selected score', async () => {
    const user = userEvent.setup()
    const stores = setup()
    const before = comments(stores).length

    await user.click(firstScoreCell())
    await user.click(screen.getByRole('button', { name: 'Add comment' }))
    await user.type(await screen.findByRole('textbox'), 'Redo by Friday')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(comments(stores)).toHaveLength(before + 1)
    expect(comments(stores)).toContain('Redo by Friday')
    expect(await screen.findByRole('button', { name: 'Edit comment' })).toBeEnabled()
  })
  // The selected cell's panel is drawn under that cell, which is where the dialog opens.
  it('takes the cell panel down while the comment dialog is open', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(firstScoreCell())
    await screen.findByRole('dialog', { name: 'Accepted entries' })

    await user.click(screen.getByRole('button', { name: 'Add comment' }))
    await screen.findByRole('textbox')

    // hidden: true, because the open dialog hides everything else from the accessibility
    // tree, and a panel still drawn over it would otherwise go unseen by the query.
    const panel = { name: 'Accepted entries', hidden: true }
    await waitFor(() => {
      expect(screen.queryByRole('dialog', panel)).toBeNull()
    })
    // Past the dwell, so a panel that was only re-arming would be back by now.
    await expect(screen.findByRole('dialog', panel, { timeout: 900 })).rejects.toThrow()
  })
})
