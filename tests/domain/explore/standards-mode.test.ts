import { describe, expect, it } from 'vitest'

import { everyDate } from '@/domain/dates'
import { buildScores } from '@/domain/explore/builders/scores'
import { buildStandardLevels } from '@/domain/explore/builders/standard-levels'
import { longTable } from '@/domain/explore/table'
import { fieldId } from '@/domain/explore/field'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'

// A class in standards mode shows no percents anywhere.
//
// That is the rule the grid and the report card both already keep, and the table has to keep
// it too: a screen that printed 82% in a class whose teacher has turned percents off is
// showing a figure the rest of the app deliberately never shows, and a teacher would be
// right to stop trusting the screen.
//
// Both readings carry the same fraction underneath, which is the point of a cell carrying
// both the quantity and the words: the two columns sort and average identically, and only
// their reading differs.

const SCORE = fieldId('score')
const LEVEL = fieldId('level')

function inStandardsMode(gb: Gradebook): Gradebook {
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  const scale = Object.values(gb.scales).find((s) => s.kind !== 'letter')
  if (scale === undefined) throw new Error('the fixture has a mastery scale')
  return {
    ...gb,
    sections: {
      ...gb.sections,
      [section.id]: {
        ...section,
        gradingPolicy: {
          ...section.gradingPolicy,
          standardsMode: true,
          masteryScaleId: scale.id,
        },
      },
    },
  }
}

function sectionOf(gb: Gradebook) {
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  return section
}

describe('a class that shows levels rather than percents', () => {
  const plain = buildElementaryGradebook()
  const standards = inStandardsMode(plain)
  const input = (gb: Gradebook) => ({
    sectionId: sectionOf(gb).id,
    range: everyDate,
    scope: { kind: 'class' as const },
  })

  it('writes a score as a percent in an ordinary class', () => {
    const marked = buildScores(plain, input(plain)).rows.flatMap((row) => {
      const cell = row.cells.get(SCORE)
      return cell?.kind === 'percent' ? [cell] : []
    })
    expect(marked.length).toBeGreaterThan(0)
    expect(marked.every((cell) => cell.text.endsWith('%'))).toBe(true)
  })

  // The percent is not reworded in standards mode; the column is simply not offered, and
  // the level column beside it is what the teacher reads.
  it('offers no score column at all in standards mode', () => {
    const ordinary = buildScores(plain, input(plain))
    const levels = buildScores(standards, input(standards))
    expect(ordinary.fields.some((f) => f.id === SCORE)).toBe(true)
    expect(levels.fields.some((f) => f.id === SCORE)).toBe(false)
    expect(levels.fields.some((f) => f.id === LEVEL)).toBe(true)
  })

  it('writes the level as a level, on the class scale', () => {
    // Its own kind, not a percent carrying a band's name as its words.
    //
    // The distinction is what the spreadsheet writer types a cell from: while a level was a
    // percent, a column reading "3 Proficient" on screen went into Excel as 82% -- in a class
    // that has percents turned off altogether.
    const marked = buildScores(standards, input(standards)).rows.flatMap((row) => {
      const cell = row.cells.get(LEVEL)
      return cell?.kind === 'level' ? [cell] : []
    })
    expect(marked.length).toBeGreaterThan(0)
    expect(marked.some((cell) => cell.text.endsWith('%'))).toBe(false)
    // And no percent reaches the table this class can draw.
    //
    // Over the columns the dataset offers rather than over every cell it holds: the builder
    // fills a score cell on every row whatever the class is set to, and it is the field list
    // that leaves it out. That is the seam that has to hold, because it is the one the table
    // and both files read through.
    const ds = buildScores(standards, input(standards))
    const table = longTable(
      ds,
      ds.rows,
      ds.fields.map((f) => f.id),
      'x',
    )
    expect(table.body.flat().filter((cell) => cell.kind === 'percent')).toEqual([])
  })

  // The score and the level are two readings of one fraction, so they must sort and average
  // identically. Anything else would make the two columns disagree about the same work.
  it('carries the same fraction under the score and under the level', () => {
    let compared = 0
    for (const row of buildScores(plain, input(plain)).rows) {
      const score = row.cells.get(SCORE)
      const level = row.cells.get(LEVEL)
      if (score?.kind !== 'percent' || level?.kind !== 'level') continue
      expect(level.fraction).toBe(score.fraction)
      compared += 1
    }
    // Counted, because this loop skips anything it cannot compare -- and it went quiet
    // exactly once, when a level stopped being a percent and every row fell through the
    // guard. A test that passes over no rows is not a passing test.
    expect(compared).toBeGreaterThan(0)
  })

  it('offers both readings of a mark', () => {
    const ordinary = buildStandardLevels(plain, input(plain))
    const labels = ordinary.fields.map((f) => f.label)
    expect(labels).toContain('Score')
    expect(labels).toContain('Level')
  })

  it('drops the percent in standards mode, keeping the level', () => {
    const levels = buildStandardLevels(standards, input(standards))
    const labels = levels.fields.map((f) => f.label)
    expect(labels).not.toContain('Score')
    expect(labels).toContain('Level')
  })

  // The running figure is gone from both tables. Read against a single piece of work it
  // says where a child happened to stand halfway through a term, which is not a question a
  // teacher asks a table -- the chart's line is where that reading belongs.
  it('offers no running figure at all', () => {
    for (const gb of [plain, standards]) {
      const labels = buildStandardLevels(gb, input(gb)).fields.map((f) => f.label)
      expect(labels).not.toContain('Running score')
      expect(labels).not.toContain('Running level')
    }
  })
})
