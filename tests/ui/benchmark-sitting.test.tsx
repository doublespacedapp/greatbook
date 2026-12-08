import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import { benchmarkResultKey } from '@/domain/ids'
import type { BenchmarkBand } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BenchmarkList } from '@/ui/benchmarks/benchmark-list'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const bands: BenchmarkBand[] = [
  { label: 'Well below benchmark', minScore: 0, color: '#e34948' },
  { label: 'Below benchmark', minScore: 40, color: '#eb6834' },
  { label: 'At benchmark', minScore: 70, color: '#1baf7a' },
]

// Three children, two of them assessed and landing in different bands, and one who was
// not: the third is the case the list exists to make visible.
function gradebookWithSitting(note = 'Slowed on the second passage.') {
  const b = new GradebookBuilder('ui', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  const reading = b.subject('Reading', '#2a78d6')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  const cara = b.student('Cara', 'Singh')
  b.enroll(section, [ana, ben, cara])
  const orf = b.benchmark({ section, subject: reading, name: 'DIBELS ORF', bands, unit: 'wcpm' })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  b.benchmarkResult(ana, autumn, 52)
  b.benchmarkResult(ben, autumn, 88)
  const gb = b.build()
  // The builder writes no notes, and the note is half the reason to open a sitting.
  const anaResult = gb.benchmarkResults[benchmarkResultKey(ana.id, autumn.id)]
  if (anaResult === undefined) throw new Error('Ana has no result')
  gb.benchmarkResults[anaResult.key] = { ...anaResult, note }
  return { gb, section }
}

function setup() {
  const { gb, section } = gradebookWithSitting()
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(gb)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  const stored = gradebook.getState().gradebook
  const live = Object.values(stored?.sections ?? {}).find((s) => s.id === section.id)
  if (live === undefined) throw new Error('The class did not survive being stored')
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <BenchmarkList
            section={live}
            onEditBenchmark={() => undefined}
            onNewBenchmark={() => undefined}
            onEditWindow={() => undefined}
            onNewWindow={() => undefined}
          />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

describe('a benchmark sitting', () => {
  it('keeps the scores hidden until the sitting is opened', async () => {
    const user = userEvent.setup()
    setup()

    expect(screen.queryByText('Lee, Ana')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show scores for Autumn' }))
    expect(screen.getByText('Lee, Ana')).toBeInTheDocument()
    expect(screen.getByText('Ortiz, Ben')).toBeInTheDocument()
  })

  it('bands each score by the ranges that applied to this sitting', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Show scores for Autumn' }))

    expect(screen.getByText('52')).toBeInTheDocument()
    expect(screen.getByText('88')).toBeInTheDocument()
    // 52 is over the 40 range and under the 70 one; 88 clears both.
    expect(screen.getAllByText('Below benchmark').length).toBeGreaterThan(0)
    expect(screen.getAllByText('At benchmark').length).toBeGreaterThan(0)
  })

  it('shows the note beside the score it belongs to', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Show scores for Autumn' }))
    expect(screen.getByText('Slowed on the second passage.')).toBeInTheDocument()
  })

  // Not assessed is the state a screener is read for, so the child stays on the list.
  it('keeps a student who was not assessed', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Show scores for Autumn' }))
    expect(screen.getByText('Singh, Cara')).toBeInTheDocument()
  })

  it('closes again', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Show scores for Autumn' }))
    await user.click(screen.getByRole('button', { name: 'Hide scores for Autumn' }))
    expect(screen.queryByText('Lee, Ana')).not.toBeInTheDocument()
  })
})
