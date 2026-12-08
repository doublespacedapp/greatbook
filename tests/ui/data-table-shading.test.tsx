// @vitest-environment jsdom
// These tests read inline styles back (color-mix among them), and happy-dom does not keep
// the declarations they assert on.

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { explore } from '@/copy'
import { everyDate } from '@/domain/dates'
import { buildBenchmarkResults } from '@/domain/explore/builders/benchmarks'
import { type CellValue, fieldId, shadeOf } from '@/domain/explore/field'
import { pivot } from '@/domain/explore/pivot'
import { GradebookBuilder, buildElementaryGradebook } from '@/domain/fixtures'
import type { BenchmarkBand, Rounding, Scale } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { DataTable } from '@/ui/trends/table/data-table'
import { DataView } from '@/ui/trends/table/data-view'
import { canShade, fillOf } from '@/ui/trends/table/shade'
import { type TableViewState, defaultsFor, derive } from '@/ui/trends/table/view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Coloring the figures in the Trends table.
//
// The claim is that a figure takes the color of the level or the range it falls in, the same
// one the grid it was entered on would give it -- and that a figure combined from rows read
// against different things takes none, rather than a color that would be true of only some
// of them.

const rounding: Rounding = { decimals: 0 }

const STUDENT = fieldId('student')
const BENCHMARK = fieldId('benchmark')
const SITTING = fieldId('sitting')
const SCORE = fieldId('score')

const red = '#e34948'
const green = '#1baf7a'
const autumnBands: BenchmarkBand[] = [
  { label: 'Below benchmark', minScore: 0, color: red },
  { label: 'At benchmark', minScore: 70, color: green },
]
// The spring asks for more, so the same score is in a different range.
const springBands: BenchmarkBand[] = [
  { label: 'Below benchmark', minScore: 0, color: red },
  { label: 'At benchmark', minScore: 90, color: green },
]

function benchmarks(spring: BenchmarkBand[] | undefined) {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(section, [ana, ben])
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands: autumnBands,
    unit: 'wcpm',
    standards: [],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  const later = b.benchmarkWindow(orf, 'Spring', '2027-05-02', spring)
  b.benchmarkResult(ana, autumn, 80)
  b.benchmarkResult(ana, later, 80)
  b.benchmarkResult(ben, autumn, 40)
  b.benchmarkResult(ben, later, 100)
  return buildBenchmarkResults(b.build(), {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })
}

const scale = (levels: { label: string; minPercent: number; color: string }[]): Scale =>
  ({ id: 's', name: 'Levels', kind: 'mastery', levels }) as unknown as Scale

const levels = scale([
  { label: 'Beginning', minPercent: 0, color: red },
  { label: 'Secure', minPercent: 0.8, color: green },
])

describe('what a figure is shaded by', () => {
  it('gives a benchmark score the color of its range in its own session', () => {
    const dataset = benchmarks(springBands)
    const says = (cell: CellValue | undefined) => (cell?.kind === 'text' ? cell.text : '')
    const by = (session: string): CellValue | undefined =>
      dataset.rows
        .find(
          (row) =>
            says(row.cells.get(SITTING)) === session &&
            says(row.cells.get(STUDENT)).includes('Ana'),
        )
        ?.cells.get(SCORE)
    const autumn = by('Autumn')
    const spring = by('Spring')
    if (autumn === undefined || spring === undefined) throw new Error('no such result')
    // The same 80, at benchmark in the autumn and below it in the spring.
    expect(fillOf(autumn, rounding)).toContain(green)
    expect(fillOf(spring, rounding)).toContain(red)
  })

  it('gives a percent and a level the color of the level on the class scale', () => {
    const shade = { kind: 'level', scale: levels } as const
    expect(fillOf({ kind: 'percent', fraction: 0.9, text: '90%', shade }, rounding)).toContain(
      green,
    )
    expect(fillOf({ kind: 'level', fraction: 0.5, text: 'Beginning', shade }, rounding)).toContain(
      red,
    )
  })

  it('gives nothing to a figure with no scale behind it, or to words', () => {
    expect(fillOf({ kind: 'percent', fraction: 0.9, text: '90%' }, rounding)).toBeUndefined()
    expect(fillOf({ kind: 'text', text: 'Avery' }, rounding)).toBeUndefined()
    expect(fillOf({ kind: 'number', value: 3, text: '3' }, rounding)).toBeUndefined()
  })
})

describe('a figure combined from several rows', () => {
  const summary = (dataset: ReturnType<typeof benchmarks>, columnField = SITTING) =>
    pivot(
      dataset,
      dataset.rows,
      { rowField: BENCHMARK, columnField, measure: SCORE },
      rounding,
      'none',
    )
  const first = (matrix: ReturnType<typeof summary>): CellValue => {
    const cell = matrix?.cells[0]?.[0]
    if (cell?.kind !== 'value') throw new Error('no figure in the first cell')
    return cell.value
  }

  it('keeps its shading where every row was read against the same ranges', () => {
    // The class in the autumn: 80 and 40 average 60, which is below benchmark.
    const cell = first(summary(benchmarks(springBands)))
    expect(shadeOf(cell)).toEqual({ kind: 'bands', bands: autumnBands })
    expect(fillOf(cell, rounding)).toContain(red)
  })

  it('is left plain where the rows were read against different ranges', () => {
    // Every session pooled, by child: each cell holds an autumn and a spring score, and
    // the two sessions do not agree about what a score means.
    const cell = first(summary(benchmarks(springBands), STUDENT))
    expect(shadeOf(cell)).toBeUndefined()
    expect(fillOf(cell, rounding)).toBeUndefined()
  })

  it('keeps its shading across sessions that share the test’s own ranges', () => {
    const cell = first(summary(benchmarks(undefined), STUDENT))
    expect(shadeOf(cell)).toEqual({ kind: 'bands', bands: autumnBands })
  })
})

describe('the table, shaded', () => {
  const dataset = benchmarks(springBands)
  const state: TableViewState = defaultsFor(dataset, 'long')
  const draw = (shade: Rounding | undefined, chosen: ReadonlySet<string> = new Set()) => {
    const nothing = () => undefined
    render(
      <DataTable
        dataset={dataset}
        view={derive(dataset, state, rounding)}
        onSort={nothing}
        chosen={chosen}
        onChoose={nothing}
        choosable
        renderFilter={() => null}
        onHide={undefined}
        reorder={undefined}
        reorderFrom={0}
        onSweepFrom={nothing}
        onSweepTo={nothing}
        shade={shade}
      />,
    )
  }
  const grounds = () => screen.getAllByRole('cell').map((cell) => cell.style.background)

  it('offers shading for benchmark results, by range', () => {
    expect(canShade(dataset)).toBe('bands')
  })

  it('draws no color until it is asked for', () => {
    draw(undefined)
    expect(grounds().every((ground) => ground === '')).toBe(true)
  })

  it('colors the score cells and nothing else', () => {
    draw(rounding)
    // Four results, one score each.
    expect(grounds().filter((ground) => ground.includes('color-mix'))).toHaveLength(4)
    expect(screen.getAllByRole('cell', { name: 'DIBELS ORF' })[0]?.style.background).toBe('')
  })

  it('leaves a chosen row to its own tint', () => {
    const one = dataset.rows[0]?.key ?? ''
    draw(rounding, new Set([one]))
    expect(grounds().filter((ground) => ground.includes('color-mix'))).toHaveLength(3)
  })
})

describe('the shade switch on the rail', () => {
  it('colors the marks and is remembered', async () => {
    const user = userEvent.setup()
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const doc = gradebook.getState().gradebook
    const section = doc === null ? undefined : Object.values(doc.sections)[0]
    if (section === undefined) throw new Error('the sample has a class')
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
          <DataView section={section} initial="scores" lead={null} trail={null} />
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    const shaded = () =>
      screen.getAllByRole('cell').filter((cell) => cell.style.background.includes('color-mix'))

    expect(prefs.getState().shadeDataTable).toBe(false)
    expect(shaded()).toHaveLength(0)
    await user.click(screen.getByRole('checkbox', { name: explore.shade.level }))
    expect(prefs.getState().shadeDataTable).toBe(true)
    expect(shaded().length).toBeGreaterThan(0)
  })
})
