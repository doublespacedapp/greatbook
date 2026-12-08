import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { benchmarks, common } from '@/copy'
import { benchmarksForSection, windowsForBenchmark } from '@/domain/compute'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BenchmarksView } from '@/ui/benchmarks/benchmarks-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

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
  // The test the grid opens on: the class's first.
  const first = () => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const section = Object.values(gb.sections)[0]
    const benchmark = section === undefined ? undefined : benchmarksForSection(gb, section.id)[0]
    if (benchmark === undefined) throw new Error('the sample class has a screener')
    return { gb, benchmark }
  }
  return { gradebook, first }
}

const lowestScoreOf = (label: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: benchmarks.editor.lowestScore(label) })

describe('saying which way is good on a benchmark', () => {
  it('starts on higher is better', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    // What the test below turns round, so it has to be the other way to begin with.
    expect(first().benchmark.lowerIsBetter).toBeUndefined()

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))

    expect(screen.getByRole('radio', { name: benchmarks.panel.higherIsBetter })).toBeChecked()
    expect(screen.getByRole('radio', { name: benchmarks.panel.lowerIsBetter })).not.toBeChecked()
  })

  it('swaps which range has which scores as soon as it is chosen', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    const before = first().benchmark.bands
    const worst = before[0]
    const best = before[before.length - 1]
    if (worst === undefined || best === undefined) throw new Error('the screener has ranges')

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    expect(lowestScoreOf(best.label).value).toBe(String(best.minScore))

    await user.click(screen.getByRole('radio', { name: benchmarks.panel.lowerIsBetter }))

    // The best range now starts where the worst did, and the worst where the best did.
    expect(lowestScoreOf(best.label).value).toBe(String(worst.minScore))
    expect(lowestScoreOf(worst.label).value).toBe(String(best.minScore))
  })

  it('saves the direction, and turns round a session that has ranges of its own', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    const { gb, benchmark } = first()
    const own = windowsForBenchmark(gb, benchmark.id).find((w) => w.bands !== undefined)
    if (own?.bands === undefined) throw new Error('the sample screener has a session of its own')
    const labels = benchmark.bands.map((band) => band.label)

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    await user.click(screen.getByRole('radio', { name: benchmarks.panel.lowerIsBetter }))
    await user.click(screen.getByRole('button', { name: common.save }))

    const after = first()
    expect(after.benchmark.lowerIsBetter).toBe(true)
    expect(after.benchmark.bands.map((band) => band.label)).toEqual([...labels].reverse())
    expect(after.benchmark.bands.map((band) => band.minScore)).toEqual(
      benchmark.bands.map((band) => band.minScore),
    )
    const session = after.gb.benchmarkWindows[own.id]
    expect(session?.bands?.map((band) => band.label)).toEqual(
      [...own.bands.map((band) => band.label)].reverse(),
    )
    expect(session?.bands?.map((band) => band.minScore)).toEqual(
      own.bands.map((band) => band.minScore),
    )
  })
})
