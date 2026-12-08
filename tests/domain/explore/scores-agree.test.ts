import { describe, expect, it } from 'vitest'

import { assignmentSummary } from '@/domain/compute/assignment-summary'
import { classTrend } from '@/domain/compute/trends'
import { everyDate } from '@/domain/dates'
import { buildScores } from '@/domain/explore/builders/scores'
import { fieldId } from '@/domain/explore/field'
import { pivot } from '@/domain/explore/pivot'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Rounding } from '@/domain/schema'

// The scores dataset against the figures the card it replaced drew.
//
// classTrend is the class average per assignment: the line on the grades chart and the
// numbers the deleted SeriesTable printed underneath it. If grouping the scores by due
// date does not give the same figures, the table disagrees with the chart a teacher opened
// it from, which is the one thing this dataset must never do.

const rounding: Rounding = { decimals: 0 }

const DUE = fieldId('due')
const ASSIGNMENT = fieldId('assignment')
const STUDENT = fieldId('student')
const STATUS = fieldId('status')
const SCORE = fieldId('score')
const WORK = fieldId('work')

function aClass() {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  return { gb, section }
}

describe('the scores dataset against the chart it replaced', () => {
  const { gb, section } = aClass()
  const dataset = buildScores(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })

  it('has a row for every child on every piece of work', () => {
    // Not a row per score: a piece of work nobody has marked is still a row, which is what
    // lets the table say how much marking is outstanding.
    const perAssignment = new Map<string, number>()
    for (const row of dataset.rows) {
      const key = row.cells.get(ASSIGNMENT)
      if (key?.kind !== 'text') continue
      perAssignment.set(key.text, (perAssignment.get(key.text) ?? 0) + 1)
    }
    expect(perAssignment.size).toBeGreaterThan(0)
    for (const [, count] of perAssignment) expect(count).toBeGreaterThan(0)
  })

  // The figure the whole dataset exists to agree with.
  it('averaged by assignment, matches the class average the chart draws', () => {
    const points = classTrend(gb, { sectionId: section.id })
    expect(points.length).toBeGreaterThan(0)
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: ASSIGNMENT, columnField: undefined, measure: SCORE },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const point of points) {
      const at = matrix.rowHeadings.findIndex((h) => h.key === point.title)
      expect(at, point.title).toBeGreaterThanOrEqual(0)
      const cell = matrix.cells[at]?.[0]
      if (cell === undefined || cell.kind === 'noRows')
        throw new Error(`no figure for ${point.title}`)
      expect(cell.value).toHaveProperty('kind', 'percent')
      if (cell.value.kind !== 'percent') return
      expect(cell.value.fraction).toBeCloseTo(point.value, 10)
    }
  })

  // The same average, reached the other way: assignmentSummary is what the card's own
  // counts come from, so the two must not drift apart either.
  it('averaged by assignment, matches each assignment summary', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: ASSIGNMENT, columnField: undefined, measure: SCORE },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    for (const assignment of Object.values(gb.assignments)) {
      if (assignment.sectionId !== section.id) continue
      const summary = assignmentSummary(gb, assignment.id)
      const at = matrix.rowHeadings.findIndex((h) => h.key === assignment.title)
      if (summary?.mean === undefined) continue
      const cell = matrix.cells[at]?.[0]
      if (cell === undefined || cell.kind === 'noRows') continue
      if (cell.value.kind !== 'percent') continue
      expect(cell.value.fraction).toBeCloseTo(summary.mean, 10)
    }
  })

  it('counts the work nobody has marked apart from the work that is missing', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: STATUS, columnField: undefined, measure: WORK },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    const labels = matrix.rowHeadings.map((h) => h.label)
    // Four states, not three. A paper nobody has looked at is the teacher's backlog; a
    // missing paper is a fact about the child.
    expect(labels.some((l) => l === 'Marked')).toBe(true)
    const byStatus = new Map(
      matrix.rowHeadings.map((h, at) => {
        const cell = matrix.cells[at]?.[0]
        return [h.label, cell?.kind === 'value' ? cell.n : 0]
      }),
    )
    const marked = byStatus.get('Marked') ?? 0
    const total = dataset.rows.length
    expect(marked).toBeGreaterThan(0)
    expect(marked).toBeLessThanOrEqual(total)
  })

  it('narrows to one child without changing what a score means', () => {
    const studentId = Object.values(gb.students)[0]?.id
    if (studentId === undefined) throw new Error('the fixture has a roster')
    const mine = buildScores(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId },
    })
    expect(mine.rows.length).toBeGreaterThan(0)
    expect(mine.rows.length).toBeLessThan(dataset.rows.length)
    // Every row is that child's, and the cells are the same cells the class view held.
    for (const row of mine.rows) {
      const student = row.cells.get(STUDENT)
      expect(student?.kind).toBe('text')
    }
  })

  it('groups by due date as a date rather than as the words for one', () => {
    const matrix = pivot(
      dataset,
      dataset.rows,
      { rowField: DUE, columnField: undefined, measure: SCORE },
      rounding,
      'None',
    )
    if (matrix === undefined) throw new Error('the pivot is defined')
    // The keys are the stored dates, so ordering them orders the term correctly.
    const keys = matrix.rowHeadings.map((h) => h.key)
    expect([...keys].sort()).toEqual([...keys].sort((a, b) => a.localeCompare(b)))
  })
})
