import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { everyDate, instant } from '@/domain/dates'
import { benchmarksForSection, windowsForBenchmark } from '@/domain/compute/benchmark'
import { buildBehaviorRecords } from '@/domain/explore/builders/behaviors'
import { buildBenchmarkResults } from '@/domain/explore/builders/benchmarks'
import { buildScheduledBlocks } from '@/domain/explore/builders/schedule'
import { buildScores } from '@/domain/explore/builders/scores'
import { buildStandardLevels } from '@/domain/explore/builders/standard-levels'
import type { Dataset } from '@/domain/explore/dataset'
import { type FieldId, fieldId, textOf } from '@/domain/explore/field'
import { pivot } from '@/domain/explore/pivot'
import { sortRows } from '@/domain/explore/sort'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { assignmentsForSection } from '@/domain/query'
import { subjectName } from '@/domain/standard-text'
import { actions } from '@/store'

// A column naming something the teacher arranged is read in that arrangement.
//
// Subjects, categories, work and behaviors are each dragged into an order somewhere in the
// app, and a block has a start. A table that sorts those names by spelling, or a summary
// that draws their headings in the order rows were first met, shows an order nobody chose.
//
// Each list is reversed here, so the order checked is neither the spelling nor the order
// the fixture made things in.

const SUBJECT = fieldId('subject')
const CATEGORY = fieldId('category')
const ASSIGNMENT = fieldId('assignment')
const BLOCK = fieldId('block')
const STARTS = fieldId('starts')
const BEHAVIOR = fieldId('behavior')
const SITTING = fieldId('sitting')
const at = instant('2026-10-20T09:00:00.000Z')

function rearranged() {
  const base = buildElementaryGradebook()
  const section = Object.values(base.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  const backwards = <T extends Placed>(map: Record<string, T>) =>
    inClass(map, section.id)
      .reverse()
      .map((row) => row.id)
  const gb = produce(base, (d) => {
    actions.reorderSubjects(d, backwards(base.subjects) as never, at)
    actions.reorderCategories(d, backwards(base.categories) as never, at)
    actions.reorderBehaviors(d, backwards(base.behaviors) as never, at)
    // The sample's sessions are Autumn then Winter, which spelling would get right too.
    for (const window of Object.values(d.benchmarkWindows))
      if (window.label === 'Winter') window.label = 'A second sitting'
    actions.reorderAssignments(
      d,
      section.id,
      assignmentsForSection(base, section.id)
        .map((a) => a.id)
        .reverse(),
      at,
    )
  })
  return { gb, section }
}

type Placed = { id: string; sectionId: string; sortOrder: number }

const inClass = <T extends Placed>(map: Record<string, T>, sectionId: string): T[] =>
  Object.values(map)
    .filter((row) => row.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)

const distinct = (names: readonly string[]) => [...new Set(names)]

// The names a column shows once sorted by its heading, each once, in the order met.
function sortedNames(dataset: Dataset, field: FieldId): string[] {
  const sorted = sortRows(dataset.rows, [{ fieldId: field, direction: 'asc' }])
  return distinct(
    sorted.flatMap((row) => {
      const cell = row.cells.get(field)
      return cell === undefined || cell.kind === 'blank' ? [] : [textOf(cell)]
    }),
  )
}

// The headings of a summary across a column.
function headings(dataset: Dataset, field: FieldId): string[] {
  const measure = dataset.fields.find((f) => f.role === 'measure')
  if (measure === undefined) throw new Error('the table has something to count')
  const summary = pivot(
    dataset,
    dataset.rows,
    { rowField: undefined, columnField: field, measure: measure.id },
    { decimals: 0 },
    'No value',
  )
  if (summary === undefined) throw new Error('the summary was not built')
  // A row with nothing in the column is headed last, and is not one of the arranged names.
  return summary.columnHeadings.map((h) => h.label).filter((label) => label !== 'No value')
}

// What the teacher arranged, kept to the names the table has.
const kept = (arranged: readonly string[], shown: readonly string[]) =>
  distinct(arranged).filter((name) => shown.includes(name))

const alphabetical = (names: readonly string[]) => [...names].sort((a, b) => a.localeCompare(b))

describe('columns of arranged things', () => {
  const { gb, section } = rearranged()
  const input = { sectionId: section.id, range: everyDate, scope: { kind: 'class' } } as const
  const subjects = inClass(gb.subjects, section.id).map(subjectName)
  const categories = inClass(gb.categories, section.id).map((c) => c.name)
  const work = assignmentsForSection(gb, section.id).map((a) => a.title)

  it('sorts and heads scores by subject, category and assignment as arranged', () => {
    const scores = buildScores(gb, input)
    for (const [field, arranged] of [
      [SUBJECT, subjects],
      [CATEGORY, categories],
      [ASSIGNMENT, work],
    ] as const) {
      const shown = sortedNames(scores, field)
      expect(shown.length).toBeGreaterThan(1)
      expect(shown).toEqual(kept(arranged, shown))
      expect(shown).not.toEqual(alphabetical(shown))
      expect(headings(scores, field)).toEqual(kept(arranged, shown))
    }
  })

  it('sorts and heads the standards table by subject and assignment as arranged', () => {
    const levels = buildStandardLevels(gb, input)
    for (const [field, arranged] of [
      [SUBJECT, subjects],
      [ASSIGNMENT, work],
    ] as const) {
      const shown = sortedNames(levels, field)
      expect(shown.length).toBeGreaterThan(1)
      expect(shown).toEqual(kept(arranged, shown))
      expect(headings(levels, field)).toEqual(kept(arranged, shown))
    }
  })

  it('reads the blocks of a timetable down the day', () => {
    const blocks = buildScheduledBlocks(gb, input)
    expect(blocks.rows.length).toBeGreaterThan(1)
    for (const field of [BLOCK, STARTS]) {
      const sorted = sortRows(blocks.rows, [{ fieldId: field, direction: 'asc' }])
      const starts = sorted.map((row) => {
        const cell = row.cells.get(STARTS)
        return cell?.kind === 'text' ? cell.order : undefined
      })
      expect(starts.every((minutes) => minutes !== undefined)).toBe(true)
      expect(starts).toEqual([...starts].sort((a, b) => (a ?? 0) - (b ?? 0)))
      expect(new Set(starts).size).toBeGreaterThan(1)
    }
    const subjectsShown = sortedNames(blocks, SUBJECT)
    expect(subjectsShown).toEqual(kept(subjects, subjectsShown))
    expect(headings(blocks, SUBJECT)).toEqual(kept(subjects, subjectsShown))
  })

  it('heads a summary of behavior records in the order the behaviors are kept', () => {
    const records = buildBehaviorRecords(gb, input)
    const shown = headings(records, BEHAVIOR)
    expect(shown.length).toBeGreaterThan(1)
    expect(shown).toEqual(
      kept(
        inClass(gb.behaviors, section.id).map((b) => b.name),
        shown,
      ),
    )
  })

  it('reads the sessions of a screener in the order they are held', () => {
    const results = buildBenchmarkResults(gb, input)
    const held = benchmarksForSection(gb, section.id)
      .flatMap((benchmark) =>
        windowsForBenchmark(gb, benchmark.id).map((window, session) => ({
          label: window.label,
          session,
        })),
      )
      .sort((a, b) => a.session - b.session)
      .map((window) => window.label)
    const shown = sortedNames(results, SITTING)
    expect(shown.length).toBeGreaterThan(1)
    expect(shown).toEqual(kept(held, shown))
    expect(shown).not.toEqual(alphabetical(shown))
    expect(headings(results, SITTING)).toEqual(kept(held, shown))
  })
})
