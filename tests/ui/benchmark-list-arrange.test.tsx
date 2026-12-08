import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { benchmarks } from '@/copy'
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
          <BenchmarksView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  // The class's benchmarks as the document orders them, by name.
  const stored = () => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const section = Object.values(gb.sections)[0]
    if (section === undefined) throw new Error('the sample has a class')
    return { gb, tests: benchmarksForSection(gb, section.id) }
  }
  return { gradebook, stored }
}

// The cards as drawn, read off the grips.
const drawn = (): string[] =>
  screen
    .getAllByRole('button', { name: /^Move .+\. Drag it/ })
    .map((g) => /^Move (.+?)\. Drag it/.exec(g.getAttribute('aria-label') ?? '')?.[1] ?? '')

const gripFor = (name: string): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^Move ${name}\\.`) })

// Enough of a DataTransfer for the handlers, which set effectAllowed and one value.
const carrying = () => ({
  dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
})

describe('folding a benchmark in the list', () => {
  it('starts open, with its sessions and the button that adds one', () => {
    const { stored } = setup()
    const { gb, tests } = stored()
    const first = tests[0]
    if (first === undefined) throw new Error('the sample class has a screener')
    const session = windowsForBenchmark(gb, first.id)[0]
    if (session === undefined) throw new Error('the screener has been given')

    expect(
      screen.getByRole('button', { name: benchmarks.hideSessionsFor(first.name) }),
    ).toHaveAttribute('aria-expanded', 'true')
    // More than one benchmark may have a session by this name, so at least one.
    expect(
      screen.getAllByRole('button', { name: benchmarks.showScoresFor(session.label) }).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByRole('button', { name: benchmarks.addSittingTo(first.name) }),
    ).toBeInTheDocument()
  })

  it('folds down to its heading and a count of what it is not showing', async () => {
    const user = userEvent.setup()
    const { stored } = setup()
    const { gb, tests } = stored()
    const [first, second] = tests
    if (first === undefined || second === undefined) throw new Error('two screeners')
    const sessions = windowsForBenchmark(gb, first.id)

    await user.click(screen.getByRole('button', { name: benchmarks.hideSessionsFor(first.name) }))

    expect(
      screen.getByRole('button', { name: benchmarks.showSessionsFor(first.name) }),
    ).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.queryByRole('button', { name: benchmarks.addSittingTo(first.name) }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(benchmarks.sessionCount(sessions.length))).toBeInTheDocument()
    // Its name is still there to open the editor from, and the one below is untouched.
    expect(screen.getByRole('button', { name: first.name })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: benchmarks.addSittingTo(second.name) }),
    ).toBeInTheDocument()
  })

  it('opens again', async () => {
    const user = userEvent.setup()
    const { stored } = setup()
    const first = stored().tests[0]
    if (first === undefined) throw new Error('the sample class has a screener')

    await user.click(screen.getByRole('button', { name: benchmarks.hideSessionsFor(first.name) }))
    await user.click(screen.getByRole('button', { name: benchmarks.showSessionsFor(first.name) }))

    expect(
      screen.getByRole('button', { name: benchmarks.addSittingTo(first.name) }),
    ).toBeInTheDocument()
  })
})

describe('arranging the benchmarks in the list', () => {
  it('draws them in the order the class holds them', () => {
    const { stored } = setup()
    expect(drawn().length).toBeGreaterThan(1)
    expect(drawn()).toEqual(stored().tests.map((b) => b.name))
  })

  it('drops a benchmark where it was carried, and the class keeps that order', () => {
    const { stored } = setup()
    const before = drawn()
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two screeners')

    fireEvent.dragStart(gripFor(first), carrying())
    const target = gripFor(second).closest('section')
    if (target === null) throw new Error('the grip is in no card')
    fireEvent.dragOver(target, carrying())
    fireEvent.drop(target, carrying())

    expect(drawn()).toEqual([second, first, ...before.slice(2)])
    expect(stored().tests.map((b) => b.name)).toEqual([second, first, ...before.slice(2)])
  })

  it('moves a benchmark with the up and down arrows', async () => {
    const user = userEvent.setup()
    const { stored } = setup()
    const before = drawn()
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two screeners')

    gripFor(first).focus()
    await user.keyboard('{ArrowDown}')

    expect(drawn()).toEqual([second, first, ...before.slice(2)])
    expect(stored().tests.map((b) => b.name)).toEqual([second, first, ...before.slice(2)])
  })

  it('keeps a folded benchmark folded when it is moved', async () => {
    const user = userEvent.setup()
    setup()
    const [first] = drawn()
    if (first === undefined) throw new Error('a screener')

    await user.click(screen.getByRole('button', { name: benchmarks.hideSessionsFor(first) }))
    gripFor(first).focus()
    await user.keyboard('{ArrowDown}')

    expect(drawn()[1]).toBe(first)
    expect(screen.getByRole('button', { name: benchmarks.showSessionsFor(first) })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })
})
