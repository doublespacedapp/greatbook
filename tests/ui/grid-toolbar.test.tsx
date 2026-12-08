import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'

function setup(mutate?: (gb: Gradebook) => void) {
  const base = buildElementaryGradebook()
  mutate?.(base)
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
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

function firstScoreCell() {
  const grid = screen.getByRole('grid')
  const row = within(grid).getAllByRole('row')[1]
  if (row === undefined) throw new Error('no rows')
  // 0 is the grade column.
  const cell = within(row).getAllByRole('gridcell')[1]
  if (cell === undefined) throw new Error('no cells')
  return cell
}

describe('grid toolbar dropdowns', () => {
  it('opens the date filter and picks a grading period', async () => {
    const user = userEvent.setup()
    const { prefs, gradebook } = setup()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    expect(await screen.findByRole('radio', { name: 'Quarter 2' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Quarter 2' }))
    const q2 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
      (t) => t.name === 'Quarter 2',
    )
    // A period is stored as the dates it covers, not as its id.
    expect(prefs.getState().shared.range).toEqual({ start: q2?.startDate, end: q2?.endDate })
  })

  // A button rather than a combobox: the searchable list inside the popover is the
  // combobox, and a second one on the trigger would be two for one control.
  it('opens the subject filter and picks a subject', async () => {
    const user = userEvent.setup()
    const { prefs, gradebook } = setup()
    await user.click(screen.getByRole('button', { name: 'Subject' }))
    await user.click(await screen.findByRole('option', { name: 'Reading' }))
    const reading = Object.values(gradebook.getState().gradebook?.subjects ?? {}).find(
      (s) => s.name === 'Reading',
    )
    expect(prefs.getState().gradeFilters.subjectIds).toEqual([reading?.id])
  })

  // Several at once is the whole point of these being pickers rather than dropdowns: a
  // teacher looking at Reading and Math together is asking one question about two.
  it('keeps both subjects when a second is ticked, and says how many', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()
    await user.click(screen.getByRole('button', { name: 'Subject' }))
    await user.click(await screen.findByRole('option', { name: 'Reading' }))
    await user.click(screen.getByRole('option', { name: 'Math' }))
    expect(prefs.getState().gradeFilters.subjectIds).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Subject' })).toHaveTextContent('2 subjects')
  })

  // The column shows one subject's grade, so with two chosen it says nothing rather than
  // stating a number worked out over work the filters have taken off the screen.
  it('empties the grade column once several subjects are chosen', async () => {
    const user = userEvent.setup()
    setup()
    const gradeCell = () => {
      const grid = screen.getByRole('grid')
      const row = within(grid).getAllByRole('row')[1]
      if (row === undefined) throw new Error('no rows')
      const cell = within(row).getAllByRole('gridcell')[0]
      if (cell === undefined) throw new Error('no cells')
      return cell
    }
    expect(gradeCell()).not.toHaveTextContent('–')

    await user.click(screen.getByRole('button', { name: 'Subject' }))
    await user.click(await screen.findByRole('option', { name: 'Reading' }))
    // One subject still has a grade of its own.
    expect(gradeCell()).not.toHaveTextContent('–')

    await user.click(screen.getByRole('option', { name: 'Math' }))
    expect(gradeCell()).toHaveTextContent('–')
  })

  // The color settings and the shading key live behind Display, so the filters keep the
  // row to themselves.
  it('picks a header color from the display menu', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()
    await user.click(screen.getByRole('button', { name: 'Display' }))
    await user.click(await screen.findByRole('radio', { name: 'Standard' }))
    expect(prefs.getState().headerColor).toBe('standard')
  })

  it('toggles shading by level from the display menu, which then shows the key', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()
    await user.click(screen.getByRole('button', { name: 'Display' }))
    const toggle = await screen.findByRole('checkbox', { name: 'Shade cells by level' })
    // Off to begin with, so there is no key under the checkbox yet.
    expect(screen.queryByText('4 Advanced')).not.toBeInTheDocument()

    await user.click(toggle)
    expect(prefs.getState().shadeByPerformance).toBe(true)
    // The scale's own levels, highest first, with the percents each color covers.
    expect(await screen.findByText('4 Advanced')).toBeInTheDocument()
    expect(screen.getByText('90%+')).toBeInTheDocument()
  })

  // A modal menu takes pointer events away from the page; if it fails to give them
  // back, every control on the page stops responding.
  it('leaves the page clickable after the cell menu opens and closes', async () => {
    const user = userEvent.setup()
    setup()
    await user.pointer({ keys: '[MouseRight]', target: firstScoreCell() })
    expect(await screen.findByRole('menuitem', { name: 'Missing' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Missing' })).not.toBeInTheDocument()
    })
    expect(document.body.style.pointerEvents).not.toBe('none')
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    expect(await screen.findByRole('radio', { name: 'Quarter 2' })).toBeInTheDocument()
  })
})

describe('grid scores stay in their own units', () => {
  it('shows points and a numeric class average even in standards mode', () => {
    setup((gb) => {
      for (const s of Object.values(gb.sections)) s.gradingPolicy.standardsMode = true
    })
    const grid = screen.getByRole('grid')
    const row = within(grid).getAllByRole('row')[1]
    if (row === undefined) throw new Error('no rows')
    const cells = within(row).getAllByRole('gridcell')
    // Every scored cell is a plain number, never a level name.
    const texts = cells.map((c) => c.textContent)
    expect(texts.some((t) => /^\d+$/.test(t))).toBe(true)
    for (const t of texts) expect(t).not.toMatch(/Beg|Dev|Prof|Adv/)

    const rows = within(grid).getAllByRole('row')
    const averageRow = rows[rows.length - 1]
    if (averageRow === undefined) throw new Error('no average row')
    expect(averageRow).toHaveTextContent('Class average')
    const averages = within(averageRow)
      .getAllByRole('gridcell')
      .map((c) => c.textContent)
    expect(averages.some((t) => /^\d+(\.\d+)?$/.test(t))).toBe(true)
    for (const t of averages) expect(t).not.toMatch(/Beg|Dev|Prof|Adv/)
  })
})
