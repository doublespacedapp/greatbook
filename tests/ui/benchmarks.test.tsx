import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BenchmarksView } from '@/ui/benchmarks/benchmarks-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The screener grid, which had no test of its own at all.
//
// That is why this file exists rather than what it happens to cover. Moving every grid
// onto the shared frame took two things off this one and nothing said so: pressing a cell
// stopped moving the ring, and closing an editor stopped handing the keyboard back. Both
// are silent -- the grid looks right, and a teacher finds out when a score lands on the
// wrong child -- and the suite was green throughout, because nothing here was ever driven.
function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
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
          <BenchmarksView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook }
}

function resultsOf(gradebook: ReturnType<typeof setup>['gradebook']) {
  return Object.values(gradebook.getState().gradebook?.benchmarkResults ?? {})
}

describe('the screener grid', () => {
  it('draws a grid with cells in it', () => {
    // What makes every test below worth anything. A windowed grid that laid nothing out
    // would answer every query with nothing and pass by saying nothing.
    setup()
    expect(screen.getAllByRole('gridcell').length).toBeGreaterThan(0)
  })

  it('puts the ring on the cell that was pressed', async () => {
    const user = userEvent.setup()
    setup()
    const cells = screen.getAllByRole('gridcell')
    // Not the first one. The ring starts at the first cell when a key arrives, so a test
    // that pressed cell zero would pass whether the press did anything or not.
    const wanted = cells[3]
    if (wanted === undefined) throw new Error('the sample class has four screener cells')

    await user.click(wanted)

    expect(wanted.className).toContain('shadow-[inset_0_0_0_2px_var(--primary)]')
  })

  it('writes the score to the child whose cell was pressed', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const cells = screen.getAllByRole('gridcell')
    // Not the first one: the ring starts there, so a score typed into cell zero lands on
    // the right child whether the press was heard or not.
    const wanted = cells[3]
    if (wanted === undefined) throw new Error('the sample class has four screener cells')

    // Whose row this cell is in, read off the row itself rather than off anything the
    // ring touched. That is what makes the assertion independent: the editor and the
    // score agree with each other even when both are on the wrong child.
    const pressedRow = wanted.closest('[role="row"]')
    const rowName = pressedRow?.querySelector('[role="rowheader"]')?.textContent ?? ''
    expect(rowName).not.toBe('')

    // Pressed and then typed, which is the path that goes through the ring. A double
    // press opens the editor on its own cell whatever the ring is doing, so it would
    // prove nothing about where the ring was left.
    await user.click(wanted)
    await user.keyboard('4')
    await user.keyboard('2{Enter}')

    const scored = resultsOf(gradebook).find((r) => r.score === 42)
    expect(scored).toBeDefined()
    // The row that took the score is the row that was pressed. With no press handler the
    // ring never left the first cell and the score went to whoever was at the top of the
    // roster.
    expect(rowName).toContain(nameOf(gradebook, scored?.studentId ?? ''))
  })

  it('hands the keyboard back after an edit, so the next key reaches the grid', async () => {
    const user = userEvent.setup()
    setup()
    const cells = screen.getAllByRole('gridcell')
    const wanted = cells[0]
    if (wanted === undefined) throw new Error('the sample class has a screener cell')

    await user.dblClick(wanted)
    await user.keyboard('50{Enter}')

    // The input is gone and the scroller has the keyboard. Without this the active
    // element falls to the body and the teacher tabs back in for every score.
    expect(document.activeElement).toHaveAttribute('data-grid-scroller')
  })

  it('keeps the first character typed after tabbing in', async () => {
    const user = userEvent.setup()
    setup()
    const scroller = document.querySelector('[data-grid-scroller]')
    if (!(scroller instanceof HTMLElement)) throw new Error('the grid has a scroller')
    scroller.focus()

    // One key, and it has to both put the ring down and start the edit holding itself.
    await user.keyboard('7')

    const box = screen.getByRole('textbox')
    expect(box).toHaveValue('7')
  })
})

function nameOf(gradebook: ReturnType<typeof setup>['gradebook'], studentId: string): string {
  const student = gradebook.getState().gradebook?.students[studentId]
  if (student === undefined) throw new Error('the score names a child in the class')
  return student.lastName
}
