import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { DataView } from '@/ui/trends/table/data-view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What a sweep down the Trends table costs.
//
// Choosing rows changes nothing about how the table is narrowed, ordered or laid out, so a
// sweep must not rebuild it, and a row whose choice did not change must not be drawn again.
// Both were promised by comments that leaned on a React compiler this app does not run,
// and both were broken: every step of a sweep rebuilt the table and redrew every row.
//
// Counted through the two functions the work goes through -- derive builds the table, and
// textOf is called for every cell a row draws -- because a render count is not something
// React hands a test.
const counts = vi.hoisted(() => ({ derive: 0, textOf: 0 }))

vi.mock('@/ui/trends/table/view', async (importActual) => {
  const actual = await importActual<typeof import('@/ui/trends/table/view')>()
  return {
    ...actual,
    derive: (...args: Parameters<typeof actual.derive>) => {
      counts.derive += 1
      return actual.derive(...args)
    },
  }
})

vi.mock('@/domain/explore', async (importActual) => {
  const actual = await importActual<typeof import('@/domain/explore')>()
  return {
    ...actual,
    textOf: (...args: Parameters<typeof actual.textOf>) => {
      counts.textOf += 1
      return actual.textOf(...args)
    },
  }
})

beforeEach(() => {
  counts.derive = 0
  counts.textOf = 0
})

function renderTable() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const doc = gradebook.getState().gradebook
  const section = doc === null ? undefined : Object.values(doc.sections)[0]
  if (section === undefined) throw new Error('the sample has a class')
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
        <DataView section={section} initial="scores" lead={null} trail={null} />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

// The first cell of each drawn row, in order, which is what a sweep crosses.
function firstCells(): HTMLElement[] {
  return screen
    .getAllByRole('row')
    .map((row) => row.querySelectorAll('td')[1])
    .filter((cell): cell is HTMLTableCellElement => cell !== undefined)
}

describe('sweeping down the table', () => {
  it('does not build the table again', () => {
    renderTable()
    const cells = firstCells()
    expect(cells.length).toBeGreaterThan(5)
    const built = counts.derive

    const [first, ...rest] = cells.slice(0, 5)
    if (first === undefined) throw new Error('no rows')
    fireEvent.pointerDown(first)
    for (const cell of rest) fireEvent.pointerEnter(cell)

    // Rows really were chosen, or the count below would be measuring nothing.
    expect(screen.getAllByRole('checkbox', { checked: true }).length).toBeGreaterThanOrEqual(5)
    expect(counts.derive).toBe(built)
  })

  it('draws again only the rows whose choice changed', () => {
    renderTable()
    const cells = firstCells()
    const drawn = cells.length
    const [first, second] = cells
    if (first === undefined || second === undefined) throw new Error('no rows')

    fireEvent.pointerDown(first)
    counts.textOf = 0
    fireEvent.pointerEnter(second)

    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    // One row newly chosen, so one row of cells drawn again, plus the one word per row the
    // table reads to name each tick. Every row redrawn would be many times this.
    const perRow = second.parentElement?.querySelectorAll('td').length ?? 0
    expect(counts.textOf).toBeLessThanOrEqual(drawn + 2 * perRow)
  })
})
