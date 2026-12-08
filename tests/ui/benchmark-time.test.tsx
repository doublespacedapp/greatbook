import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { benchmarks, common } from '@/copy'
import { benchmarksForSection, scoreText } from '@/domain/compute'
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

const radio = (name: string) => screen.getByRole('radio', { name })
const lowestScoreOf = (label: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: benchmarks.editor.lowestScore(label) })

describe('scoring a benchmark as a time', () => {
  it('starts as a number, with units to name', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    expect(first().benchmark.scoreFormat).toBeUndefined()

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))

    expect(radio(benchmarks.panel.scoredAsNumber)).toBeChecked()
    expect(screen.getByLabelText(benchmarks.panel.units)).toBeInTheDocument()
  })

  it('writes every box as a time once chosen, and has no units to ask for', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    const top = first().benchmark.bands.at(-1)
    if (top === undefined) throw new Error('the screener has ranges')

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    expect(lowestScoreOf(top.label).value).toBe(String(top.minScore))

    await user.click(radio(benchmarks.panel.scoredAsTime))

    expect(screen.queryByLabelText(benchmarks.panel.units)).not.toBeInTheDocument()
    expect(screen.getByText(benchmarks.panel.timeHint)).toBeInTheDocument()
    // So many words a minute is now that many seconds, written as a time.
    expect(lowestScoreOf(top.label).value).toBe(scoreText(top.minScore, 'time'))
    expect(lowestScoreOf(top.label).value).toContain(':')
  })

  it('leaves the direction of a test that already had one alone', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    await user.click(radio(benchmarks.panel.scoredAsTime))

    expect(radio(benchmarks.panel.higherIsBetter)).toBeChecked()
  })

  it('takes lower is better with it on a test being set up', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: benchmarks.addBenchmark }))
    expect(radio(benchmarks.panel.higherIsBetter)).toBeChecked()
    await user.click(radio(benchmarks.panel.scoredAsTime))

    expect(radio(benchmarks.panel.lowerIsBetter)).toBeChecked()
  })

  it('does not take it back from a teacher who had already said higher', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('button', { name: benchmarks.addBenchmark }))
    await user.click(radio(benchmarks.panel.lowerIsBetter))
    await user.click(radio(benchmarks.panel.higherIsBetter))
    await user.click(radio(benchmarks.panel.scoredAsTime))

    expect(radio(benchmarks.panel.higherIsBetter)).toBeChecked()
  })

  it('lets a range be typed as a time, colon and all', async () => {
    const user = userEvent.setup()
    const { first } = setup()
    const top = first().benchmark.bands.at(-1)
    if (top === undefined) throw new Error('the screener has ranges')

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    await user.click(radio(benchmarks.panel.scoredAsTime))
    const box = lowestScoreOf(top.label)
    await user.clear(box)
    await user.type(box, '7:30')
    // Still what was typed while the box has the keyboard.
    expect(box.value).toBe('7:30')
    await user.click(screen.getByRole('button', { name: common.save }))

    const after = first().benchmark
    expect(after.scoreFormat).toBe('time')
    expect(after.unit).toBeUndefined()
    expect(after.bands.at(-1)?.minScore).toBe(450)
  })

  it('reads a time typed into the grid as seconds, and shows it as a time', async () => {
    const user = userEvent.setup()
    const { first } = setup()

    await user.click(screen.getByRole('button', { name: benchmarks.editBenchmark }))
    await user.click(radio(benchmarks.panel.scoredAsTime))
    await user.click(screen.getByRole('button', { name: common.save }))

    const cells = screen.getAllByRole('gridcell')
    const wanted = cells[3]
    if (wanted === undefined) throw new Error('the sample class has four screener cells')
    await user.click(wanted)
    await user.keyboard('1:02{Enter}')

    const { gb, benchmark } = first()
    const windows = new Set(
      Object.values(gb.benchmarkWindows)
        .filter((w) => w.benchmarkId === benchmark.id)
        .map((w) => w.id),
    )
    const scores = Object.values(gb.benchmarkResults)
      .filter((r) => windows.has(r.windowId))
      .map((r) => r.score)
    expect(scores).toContain(62)
    expect(wanted).toHaveTextContent('1:02')
  })
})
