import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { BenchmarkBand, Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ReportCardView } from '@/ui/report-card/report-card-view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const bands: BenchmarkBand[] = [
  { label: 'Well below benchmark', minScore: 0, color: '#e34948' },
  { label: 'Below benchmark', minScore: 40, color: '#eb6834' },
  { label: 'At benchmark', minScore: 70, color: '#1baf7a' },
]

function gradebookWithScreening(screeners = true, tabs = { benchmarks: true }) {
  const b = new GradebookBuilder('ui', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs })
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
  if (screeners) {
    const orf = b.benchmark({
      section,
      subject: reading,
      name: 'DIBELS ORF',
      bands,
      unit: 'wcpm',
    })
    const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
    b.benchmarkResult(ana, autumn, 52)
  }
  return { gb: b.build(), termName: q1.name }
}

function setup(screeners = true, tabs = { benchmarks: true }) {
  return show(gradebookWithScreening(screeners, tabs))
}

function show({ gb, termName }: { gb: Gradebook; termName: string }) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(gb)
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  const term = Object.values(gb.terms).find((t) => t.name === termName)
  if (term !== undefined)
    prefs.getState().setShared({ range: { start: term.startDate, end: term.endDate } })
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
          <ReportCardView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook }
}

describe('benchmarks on the report card', () => {
  it('shows the screening beside the subject, with the band and the raw score', async () => {
    setup()
    expect(await screen.findByText('Benchmarks')).toBeInTheDocument()
    expect(screen.getByText('DIBELS ORF')).toBeInTheDocument()
    expect(screen.getByText('wcpm')).toBeInTheDocument()
    expect(screen.getByText('Autumn')).toBeInTheDocument()
    expect(screen.getByText('52')).toBeInTheDocument()
    expect(screen.getByText('Below benchmark')).toBeInTheDocument()
  })

  // The card no longer prints "Not counted toward the grade" under a section. It was said
  // three times over once behaviors and contacts could appear beside the screeners, and a
  // sentence repeated down a page a parent reads once is noise rather than emphasis.
  // Nothing here has ever fed a grade, and no code path lets it: see behavior.ts.

  it('shows nothing when the class gives no benchmarks', async () => {
    setup(false)
    // A subject block did render, so this is the section being absent rather than the view.
    expect(await screen.findByText('Report card grade')).toBeInTheDocument()
    expect(screen.queryByText('Benchmarks')).not.toBeInTheDocument()
    expect(screen.queryByText('DIBELS ORF')).not.toBeInTheDocument()
  })

  // A class that screens but has put the tab away. The card holds the section back --
  // the same answer Behaviors and Contacts give -- and the screening itself is untouched
  // in the gradebook, waiting for the switch to come back on.
  it('holds the section back for a class that has switched the tab off', async () => {
    const { gradebook } = setup(true, { benchmarks: false })
    expect(await screen.findByText('Report card grade')).toBeInTheDocument()
    expect(screen.queryByText('DIBELS ORF')).not.toBeInTheDocument()

    const gb = gradebook.getState().gradebook
    expect(Object.keys(gb?.benchmarkResults ?? {}).length).toBeGreaterThan(0)
  })
})

// A benchmark tagged with standards, one tagged with none, and work marked against only one
// of the standards -- so there is a standard with a level, a standard the card holds only
// because a benchmark is tagged with it, and a benchmark with nowhere to go but the block.
function gradebookWithTaggedScreening(shape: (gb: Gradebook) => void = () => undefined) {
  const b = new GradebookBuilder('ui', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const fluency = b.standard(reading, 'RF.2.4', 'Read with fluency')
  const phonics = b.standard(reading, 'RF.2.3', 'Know phonics')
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
    standards: [fluency],
  })
  b.score(ana, assignment, { kind: 'scored', value: 9 })
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands,
    unit: 'wcpm',
    standards: [fluency, phonics],
  })
  b.benchmarkResult(ana, b.benchmarkWindow(orf, 'Autumn', '2026-09-14'), 52)
  const spelling = b.benchmark({ section, subject: reading, name: 'Spelling inventory', bands })
  b.benchmarkResult(ana, b.benchmarkWindow(spelling, 'Autumn', '2026-09-15'), 75)
  const gb = b.build()
  shape(gb)
  return { gb, termName: q1.name }
}

// The block of benchmarks that sit under no standard, or nothing when the card has none.
function block(): HTMLElement | undefined {
  return screen.queryByText('Benchmarks')?.parentElement?.parentElement ?? undefined
}

// The code on the line each copy of a benchmark is drawn under, top to bottom.
function linesAbove(name: string): string[] {
  return screen.getAllByText(name).flatMap((el) => {
    const under = el.closest('[data-benchmarks-under]')
    const line = under?.previousElementSibling
    if (!(line instanceof HTMLElement)) return []
    return [/^RF\.\d\.\d/.exec(line.textContent)?.[0] ?? '']
  })
}

describe('benchmarks tagged with standards on the report card', () => {
  it('draws a tagged benchmark under each of its standards, and an untagged one in the block', async () => {
    show(gradebookWithTaggedScreening())
    await screen.findByText('Report card grade')

    // Under both of its standards, in the order the standards are listed.
    expect(linesAbove('DIBELS ORF').sort()).toEqual(['RF.2.3', 'RF.2.4'])
    // The standard nothing was marked against is on the card because the benchmark is
    // tagged with it, and says there are no scores rather than showing a level.
    const phonics = screen.getByText('Know phonics').closest('div')
    expect(phonics?.textContent).toMatch(/No scores yet/i)

    // The block holds what is left, and only that.
    const rest = block()
    if (rest === undefined) throw new Error('the untagged benchmark has a block')
    expect(within(rest).getByText('Spelling inventory')).toBeInTheDocument()
    expect(within(rest).queryByText('DIBELS ORF')).not.toBeInTheDocument()
    expect(linesAbove('Spelling inventory')).toEqual([])
  })

  it('has no block when every benchmark is under a standard', async () => {
    show(
      gradebookWithTaggedScreening((gb) => {
        for (const benchmark of Object.values(gb.benchmarks))
          if (benchmark.standardIds.length === 0)
            benchmark.standardIds = Object.keys(gb.standards).slice(
              0,
              1,
            ) as typeof benchmark.standardIds
      }),
    )
    await screen.findByText('Report card grade')
    expect(linesAbove('Spelling inventory')).toHaveLength(1)
    expect(block()).toBeUndefined()
  })

  it('keeps every benchmark in the block on a report that leaves standards off', async () => {
    show(
      gradebookWithTaggedScreening((gb) => {
        for (const report of Object.values(gb.reports)) report.includes.standards = false
      }),
    )
    await screen.findByText('Report card grade')
    const rest = block()
    if (rest === undefined) throw new Error('the benchmarks have a block')
    expect(within(rest).getAllByText('DIBELS ORF')).toHaveLength(1)
    expect(within(rest).getByText('Spelling inventory')).toBeInTheDocument()
    expect(document.querySelector('[data-benchmarks-under]')).toBeNull()
  })

  it('shows none anywhere on a report that leaves benchmarks off', async () => {
    show(
      gradebookWithTaggedScreening((gb) => {
        for (const report of Object.values(gb.reports)) report.includes.benchmarks = false
      }),
    )
    await screen.findByText('Report card grade')
    expect(screen.queryByText('DIBELS ORF')).not.toBeInTheDocument()
    expect(screen.queryByText('Spelling inventory')).not.toBeInTheDocument()
  })

  it('keeps a finalized card as it was drawn after the benchmark is retagged', async () => {
    const user = userEvent.setup()
    const { gradebook } = show(gradebookWithTaggedScreening())
    await user.click(await screen.findByRole('button', { name: 'Finalize' }))
    expect(linesAbove('DIBELS ORF').sort()).toEqual(['RF.2.3', 'RF.2.4'])

    // Inside act, so what is read below is the card drawn again from the changed
    // gradebook and not the one that was on screen before it changed.
    act(() => {
      gradebook.getState().commit((d, at) => {
        for (const benchmark of Object.values(d.benchmarks))
          actions.updateBenchmark(d, benchmark.id, { standardIds: [] }, at)
      })
    })
    expect(
      Object.values(gradebook.getState().gradebook?.benchmarks ?? {}).flatMap((b) => b.standardIds),
    ).toEqual([])
    // The card a parent has still has the benchmark where it was printed.
    expect(linesAbove('DIBELS ORF').sort()).toEqual(['RF.2.3', 'RF.2.4'])
  })

  it('leaves a card finalized before tags were kept with its benchmarks in the block', async () => {
    const user = userEvent.setup()
    const { gradebook } = show(gradebookWithTaggedScreening())
    await user.click(await screen.findByRole('button', { name: 'Finalize' }))

    // What a card settled by an earlier version holds: benchmarks with no standards on them.
    act(() => {
      gradebook.getState().commit((d) => {
        for (const card of Object.values(d.reportCards))
          for (const subject of card.subjects)
            for (const frozen of subject.computed?.benchmarks ?? []) delete frozen.standardIds
      })
    })
    const rest = block()
    if (rest === undefined) throw new Error('the benchmarks have a block')
    expect(within(rest).getAllByText('DIBELS ORF')).toHaveLength(1)
    expect(linesAbove('DIBELS ORF')).toEqual([])
  })
})
