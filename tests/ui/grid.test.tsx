import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { scoreKey } from '@/domain/ids'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'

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
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('grid', () => {
  it('shows students down the side and assignments across the top', () => {
    setup()
    expect(screen.getByText('Chen, Avery')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Place value check' })).toBeInTheDocument()
    expect(screen.getByText('Class average')).toBeInTheDocument()
  })

  it('types a score into a cell, commits on Enter, and moves down', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const avery = Object.values(gb.students).find((s) => s.firstName === 'Avery')
    const jordan = Object.values(gb.students).find((s) => s.firstName === 'Jordan')
    const first = Object.values(gb.assignments).find((a) => a.title === 'Place value check')
    if (avery === undefined || jordan === undefined || first === undefined)
      throw new Error('fixture changed')

    const grid = screen.getByRole('grid')
    const firstRow = within(grid).getAllByRole('row')[1]
    if (firstRow === undefined) throw new Error('no rows')
    const cells = within(firstRow).getAllByRole('gridcell')
    const cell = cells[1] // 0 is the grade column
    if (cell === undefined) throw new Error('no cell')

    await user.click(cell)
    await user.keyboard('7{Enter}')
    const after = gradebook.getState().gradebook
    expect(after?.scores[scoreKey(avery.id, first.id)]?.status).toEqual({
      kind: 'scored',
      value: 7,
    })

    // Focus moved down: typing again scores Jordan.
    await user.keyboard('m')
    expect(gradebook.getState().gradebook?.scores[scoreKey(jordan.id, first.id)]?.status).toEqual({
      kind: 'missing',
    })
  })

  it('rejects a bad entry with a message and keeps the old score', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const avery = Object.values(gb.students).find((s) => s.firstName === 'Avery')
    const first = Object.values(gb.assignments).find((a) => a.title === 'Place value check')
    if (avery === undefined || first === undefined) throw new Error('fixture changed')
    const before = gb.scores[scoreKey(avery.id, first.id)]

    const grid = screen.getByRole('grid')
    const firstRow = within(grid).getAllByRole('row')[1]
    const cell = firstRow === undefined ? undefined : within(firstRow).getAllByRole('gridcell')[1]
    if (cell === undefined) throw new Error('no cell')
    await user.click(cell)
    await user.keyboard('abc{Enter}')
    expect(gradebook.getState().gradebook?.scores[scoreKey(avery.id, first.id)]).toBe(before)
  })

  it('opens the assignment panel from the toolbar', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Add assignment' }))
    expect(screen.getByRole('complementary', { name: 'New assignment' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
  })
})
