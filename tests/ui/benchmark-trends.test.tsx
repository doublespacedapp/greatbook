import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { TrendsView } from '@/ui/trends/trends-view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// A screener chart in the test's own units.
//
// The claim worth testing is not that a chart is drawn. It is that no figure on it is a
// percentage: the height of a dot is a position between the bottom of the lowest range and
// the top of the test, and a percentage of that is a number no screener ever reported. The
// sample class's reading screener is scored in words a minute, so "wcpm" is what every
// figure on it should say.

async function showBenchmarks() {
  const user = userEvent.setup()
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <TrendsView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  await user.click(screen.getByRole('tab', { name: 'Benchmarks' }))
  const chart = screen.getByRole('img', { name: /benchmark score over time/ })
  const card = chart.closest('section')
  if (card === null) throw new Error('the chart sits on a card')
  return { user, chart, card }
}

describe('a benchmark chart', () => {
  it('rules its side in the units the screener reported, and says which they are', async () => {
    const { chart } = await showBenchmarks()
    expect(chart).toHaveTextContent('Score in wcpm')
    // The reading screener runs 0 to a stand-in ceiling above its top range of 115, so the
    // side is ruled in round words a minute rather than in quarters of that. Read off the
    // tick labels themselves, because "50%" contains "50" and would pass either way.
    const ruled = [...chart.querySelectorAll('text[text-anchor="end"]')]
    expect(ruled.map((tick) => tick.textContent)).toEqual(['0', '50', '100'])
  })

  it('shows no percentage anywhere on the card', async () => {
    const { card } = await showBenchmarks()
    // The position a dot is drawn at is not a share of anything, so a percentage on this
    // card is a fabricated figure whichever corner it is in.
    expect(card.textContent).not.toMatch(/%/)
  })

  it('labels the end of a line with the score, not the height it was drawn at', async () => {
    const { chart } = await showBenchmarks()
    expect(chart.textContent).toMatch(/\d+ wcpm/)
  })

  it('rules the ranges across the plot, in the colors the legend uses', async () => {
    const { chart } = await showBenchmarks()
    // The three lines above the floor. "Well below benchmark" starts at zero and would be
    // a line along the bottom of the chart.
    expect(chart).toHaveTextContent('Below benchmark')
    expect(chart).toHaveTextContent('At benchmark')
    expect(chart).toHaveTextContent('Above benchmark')
    const dashed = [...chart.querySelectorAll('line[stroke-dasharray]')]
    expect(dashed).toHaveLength(3)
    expect(dashed.map((line) => line.getAttribute('stroke'))).toEqual([
      '#eb6834',
      '#1baf7a',
      '#2a78d6',
    ])
  })
})
