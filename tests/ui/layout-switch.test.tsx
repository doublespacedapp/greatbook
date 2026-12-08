import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { BenchmarkBand } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const bands: BenchmarkBand[] = [
  { label: 'Below', minScore: 0, color: '#e34948' },
  { label: 'At', minScore: 70, color: '#1baf7a' },
]

function build() {
  const b = new GradebookBuilder('sw', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const category = b.category('Classwork')
  const ana = b.student('Ana', 'Lee')
  b.enroll(section, [ana])
  const assignment = b.assignment({
    section,
    term: q1,
    subject: reading,
    title: 'Fluency check',
    dueDate: '2026-09-20',
    points: 10,
    category,
    standards: [],
  })
  b.score(ana, assignment, { kind: 'scored', value: 9 })
  const orf = b.benchmark({ section, subject: reading, name: 'DIBELS ORF', bands, unit: 'wcpm' })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  b.benchmarkResult(ana, autumn, 52)
  return b.build()
}

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(build())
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
          <Shell />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { prefs }
}

describe('grades and benchmarks each hold two layouts', () => {
  it('has no tab of its own for the assignment list', () => {
    setup()
    const tabs = screen.getAllByRole('button').map((b) => b.textContent)
    expect(tabs).toContain('Grades')
    expect(tabs).toContain('Benchmarks')
    expect(tabs).not.toContain('Assignments')
  })

  it('switches the grades tab between the spreadsheet and the list', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()

    // The grid is what a class opens on.
    expect(screen.getByRole('grid')).toBeInTheDocument()
    expect(prefs.getState().gradesLayout).toBe('grid')

    const gradesSwitch = () => screen.getByRole('group', { name: 'Show grades as' })
    await user.click(within(gradesSwitch()).getByRole('button', { name: 'List' }))

    expect(prefs.getState().gradesLayout).toBe('list')
    expect(await screen.findByPlaceholderText('Search')).toBeInTheDocument()
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()

    // Queried again, because switching layout replaces the toolbar the switch sits in.
    await user.click(within(gradesSwitch()).getByRole('button', { name: 'Grid' }))
    expect(prefs.getState().gradesLayout).toBe('grid')
    expect(screen.getByRole('grid')).toBeInTheDocument()
  })

  it('switches the benchmarks tab to a list of the tests', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()

    await user.click(screen.getByRole('button', { name: 'Benchmarks' }))
    const benchmarks = await screen.findByRole('group', { name: 'Show benchmarks as' })
    await user.click(within(benchmarks).getByRole('button', { name: 'List' }))

    expect(prefs.getState().benchmarksLayout).toBe('list')
    expect(await screen.findByPlaceholderText('Search')).toBeInTheDocument()
    // The list says what the test is and when it was given. Asked of the list itself:
    // the spreadsheet is kept beside it, off the screen, and names the same sitting.
    const list = document.querySelector<HTMLElement>('[data-part="benchmarks:list"]')
    if (list === null) throw new Error('no list')
    expect(within(list).getByText('DIBELS ORF')).toBeInTheDocument()
    expect(within(list).getByText('Autumn')).toBeInTheDocument()
  })

  it('remembers the layout of each tab apart from the other', async () => {
    const user = userEvent.setup()
    const { prefs } = setup()

    const grades = screen.getByRole('group', { name: 'Show grades as' })
    await user.click(within(grades).getByRole('button', { name: 'List' }))

    await user.click(screen.getByRole('button', { name: 'Benchmarks' }))
    // Benchmarks was never switched, so it is still the grid.
    expect(prefs.getState().benchmarksLayout).toBe('grid')
    expect(prefs.getState().gradesLayout).toBe('list')
  })
})
