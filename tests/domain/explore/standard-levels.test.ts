import { describe, expect, it } from 'vitest'

import { standardRollup } from '@/domain/compute/standard-rollup'
import { standardName } from '@/domain/standard-text'
import { everyDate } from '@/domain/dates'
import { buildStandardLevels } from '@/domain/explore/builders/standard-levels'
import { fieldId } from '@/domain/explore/field'
import { buildElementaryGradebook } from '@/domain/fixtures'

// The standards table: every piece of work that counted toward a standard.
//
// The grain is one standard on one piece of work, so a paper tagged with two appears twice.
// That is the one thing about this table a teacher has to be told, because it means a row
// count here is not a count of work -- and it is why the table says so on screen.
//
// It carried the running level as well, the figure the chart's line draws. That went: read
// against a single piece of work it says where a child happened to stand halfway through a
// term, which is not a question anybody asks a table.

const STANDARD = fieldId('standard')
const ASSIGNMENT = fieldId('assignment')
const PERCENT = fieldId('percent')

describe('standard levels', () => {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')

  const withEvidence = (() => {
    for (const student of Object.values(gb.students)) {
      for (const standard of Object.values(gb.standards)) {
        if (standard.sectionId !== section.id || standard.parentStandardId === undefined) continue
        const rollup = standardRollup(gb, {
          studentId: student.id,
          standardId: standard.id,
          sectionId: section.id,
          range: everyDate,
        })
        if (rollup.kind === 'rollup' && rollup.contributing.length > 1)
          return { student, standard, rollup }
      }
    }
    return undefined
  })()

  it('the fixture has a child with more than one piece of work on a standard', () => {
    expect(withEvidence).toBeDefined()
  })

  // What the rollup counted, and nothing else: extra credit and work that does not count
  // toward the grade are already out by the time the contributions arrive.
  it('has a row for each piece of work the rollup counted', () => {
    if (withEvidence === undefined) return
    const { student, standard, rollup } = withEvidence
    const dataset = buildStandardLevels(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId: student.id },
    })
    const mine = dataset.rows.filter((row) => {
      const cell = row.cells.get(STANDARD)
      return cell?.kind === 'text' && cell.text === standardName(standard)
    })
    expect(mine).toHaveLength(rollup.contributing.length)
  })

  it('carries what each piece of work came to, not a figure over several', () => {
    if (withEvidence === undefined) return
    const { student, standard, rollup } = withEvidence
    const dataset = buildStandardLevels(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'student', studentId: student.id },
    })
    const mine = dataset.rows.filter((row) => {
      const cell = row.cells.get(STANDARD)
      return cell?.kind === 'text' && cell.text === standardName(standard)
    })
    mine.forEach((row, at) => {
      const percent = row.cells.get(PERCENT)
      const contribution = rollup.contributing[at]
      if (percent?.kind !== 'percent' || contribution === undefined) throw new Error('a percent')
      expect(percent.fraction).toBeCloseTo(contribution.percent, 10)
    })
  })

  // The grain, stated: a paper tagged with two standards is two rows, so the same piece of
  // work is named twice and a row count is not a count of work.
  it('repeats a piece of work once per standard it counted toward', () => {
    const dataset = buildStandardLevels(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'class' },
    })
    const perStudentWork = new Map<string, number>()
    for (const row of dataset.rows) {
      const work = row.cells.get(ASSIGNMENT)
      if (work?.kind !== 'text') continue
      perStudentWork.set(row.key, (perStudentWork.get(row.key) ?? 0) + 1)
    }
    // Every key is distinct, because a key names the child, the standard and the work.
    expect(perStudentWork.size).toBe(dataset.rows.length)
    expect(dataset.grain).toContain('standard')
  })
})
