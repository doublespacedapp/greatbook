import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { benchmarks, grid } from '@/copy'
import { benchmarksForSection, windowsForBenchmark } from '@/domain/compute'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { AssignmentsView } from '@/ui/assignments/assignments-view'
import { BenchmarksView } from '@/ui/benchmarks/benchmarks-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const ASSIGNMENT = 'Place value check'

function setup(view: 'assignments' | 'benchmarks') {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  prefs.getState().setBenchmarksLayout('list')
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
          {view === 'assignments' ? <AssignmentsView /> : <BenchmarksView />}
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  const doc = () => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    return gb
  }
  return { gradebook, doc }
}

describe('duplicating an assignment from its panel', () => {
  it('offers nothing to duplicate on an assignment not yet made', async () => {
    const user = userEvent.setup()
    setup('assignments')

    await user.click(screen.getByRole('button', { name: 'Add assignment' }))

    expect(
      screen.queryByRole('button', { name: grid.assignment.duplicateEmpty }),
    ).not.toBeInTheDocument()
  })

  it('makes a second one without its scores, and says what it is called', async () => {
    const user = userEvent.setup()
    const { doc } = setup('assignments')
    const scoresBefore = Object.keys(doc().scores).length

    await user.click(screen.getByRole('button', { name: ASSIGNMENT }))
    await user.click(screen.getByRole('button', { name: grid.assignment.duplicateEmpty }))

    const copy = Object.values(doc().assignments).find((a) => a.title === `${ASSIGNMENT} 2`)
    expect(copy).toBeDefined()
    expect(Object.keys(doc().scores)).toHaveLength(scoresBefore)
    expect(await screen.findByText(grid.assignment.added(`${ASSIGNMENT} 2`))).toBeInTheDocument()
    // The panel is still on the one it opened on.
    expect(screen.getByDisplayValue(ASSIGNMENT)).toBeInTheDocument()
  })

  it('makes a second one with its scores', async () => {
    const user = userEvent.setup()
    const { doc } = setup('assignments')
    const original = Object.values(doc().assignments).find((a) => a.title === ASSIGNMENT)
    const had = Object.values(doc().scores).filter((s) => s.assignmentId === original?.id).length
    expect(had).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: ASSIGNMENT }))
    await user.click(screen.getByRole('button', { name: grid.assignment.duplicateWithScores }))

    const copy = Object.values(doc().assignments).find((a) => a.title === `${ASSIGNMENT} 2`)
    expect(copy).toBeDefined()
    expect(Object.values(doc().scores).filter((s) => s.assignmentId === copy?.id)).toHaveLength(had)
  })

  it('is one step to undo', async () => {
    const user = userEvent.setup()
    const { gradebook, doc } = setup('assignments')
    const before = doc()

    await user.click(screen.getByRole('button', { name: ASSIGNMENT }))
    await user.click(screen.getByRole('button', { name: grid.assignment.duplicateWithScores }))
    expect(Object.keys(doc().assignments).length).toBe(Object.keys(before.assignments).length + 1)
    gradebook.getState().undo()

    expect(doc().assignments).toEqual(before.assignments)
    expect(doc().scores).toEqual(before.scores)
  })
})

describe('duplicating a benchmark and a session from their panels', () => {
  const first = (doc: () => ReturnType<ReturnType<typeof setup>['doc']>) => {
    const gb = doc()
    const section = Object.values(gb.sections)[0]
    const benchmark = section === undefined ? undefined : benchmarksForSection(gb, section.id)[0]
    if (section === undefined || benchmark === undefined) throw new Error('a screener')
    return { gb, section, benchmark }
  }

  it('makes a second benchmark without its sessions', async () => {
    const user = userEvent.setup()
    const { doc } = setup('benchmarks')
    const { benchmark } = first(doc)

    await user.click(screen.getByRole('button', { name: benchmark.name }))
    await user.click(screen.getByRole('button', { name: benchmarks.panel.duplicateEmpty }))

    const copy = Object.values(doc().benchmarks).find((b) => b.name === `${benchmark.name} 2`)
    expect(copy).toBeDefined()
    expect(windowsForBenchmark(doc(), copy?.id ?? benchmark.id)).toHaveLength(0)
    expect(
      await screen.findByText(benchmarks.panel.setUp(`${benchmark.name} 2`)),
    ).toBeInTheDocument()
  })

  it('makes a second benchmark with its sessions', async () => {
    const user = userEvent.setup()
    const { doc } = setup('benchmarks')
    const { gb, benchmark } = first(doc)
    const had = windowsForBenchmark(gb, benchmark.id).map((w) => w.label)
    expect(had.length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: benchmark.name }))
    await user.click(screen.getByRole('button', { name: benchmarks.panel.duplicateWithSessions }))

    const copy = Object.values(doc().benchmarks).find((b) => b.name === `${benchmark.name} 2`)
    if (copy === undefined) throw new Error('no copy')
    expect(windowsForBenchmark(doc(), copy.id).map((w) => w.label)).toEqual(had)
  })

  it('makes a second session with its scores, under the same benchmark', async () => {
    const user = userEvent.setup()
    const { doc } = setup('benchmarks')
    const { gb, benchmark } = first(doc)
    const session = windowsForBenchmark(gb, benchmark.id)[0]
    if (session === undefined) throw new Error('the screener has been given')
    const had = Object.values(gb.benchmarkResults).filter((r) => r.windowId === session.id).length
    expect(had).toBeGreaterThan(0)

    // The first Edit button by this session's name is this benchmark's: it is the first
    // card.
    const edits = screen.getAllByRole('button', { name: `Edit ${session.label}` })
    const edit = edits[0]
    if (edit === undefined) throw new Error('no edit button for the session')
    await user.click(edit)
    await user.click(screen.getByRole('button', { name: benchmarks.sitting.duplicateWithScores }))

    const copy = Object.values(doc().benchmarkWindows).find(
      (w) => w.benchmarkId === benchmark.id && w.label === `${session.label} 2`,
    )
    if (copy === undefined) throw new Error('no copy')
    expect(
      Object.values(doc().benchmarkResults).filter((r) => r.windowId === copy.id),
    ).toHaveLength(had)
    expect(
      await screen.findByText(benchmarks.sitting.added(`${session.label} 2`)),
    ).toBeInTheDocument()
  })
})
