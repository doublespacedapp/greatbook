import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { everyDate, instant } from '@/domain/dates'
import { buildStandardLevels } from '@/domain/explore/builders/standard-levels'
import { fieldId, textOf } from '@/domain/explore/field'
import { pivot } from '@/domain/explore/pivot'
import { sortRows } from '@/domain/explore/sort'
import { pivotTable } from '@/domain/explore/table'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { actions, selectStandards } from '@/store'

// A table of standards is read in the order of the standards tree, not of their spelling.
//
// A standard used to be plain words to the table, so its heading sorted alphabetically --
// which files a standard that has no code among the codes by its first letter -- and a
// summary by standard drew its headings in the order the standards happened to be stored.

const STANDARD = fieldId('standard')
const PERCENT = fieldId('percent')
const at = instant('2026-10-20T09:00:00.000Z')

// The sample class, with the tree rearranged so that neither spelling nor the order the
// standards were made in is the order of the tree: 4.NF is dragged above 4.NBT, and a
// standard with no code, whose name starts with A, is written in under 4.OA and given
// some of 4.OA.A.3's work.
function rearranged() {
  const base = buildElementaryGradebook()
  const section = Object.values(base.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  const byCode = (code: string) => {
    const found = Object.values(base.standards).find(
      (s) => s.sectionId === section.id && s.code === code,
    )
    if (found === undefined) throw new Error(`the fixture has ${code}`)
    return found
  }
  const gb = produce(base, (d) => {
    const oa = byCode('4.OA')
    const named = actions.upsertStandard(
      d,
      {
        sectionId: section.id,
        subjectId: oa.subjectId,
        label: 'A way of checking',
        parentStandardId: oa.id,
      },
      at,
    )
    for (const work of Object.values(d.assignments))
      if (work.standardIds.includes(byCode('4.OA.A.3').id)) work.standardIds.push(named)
    const order = selectStandards(base, section.id).map((s) => s.id)
    const nf = [byCode('4.NF').id, byCode('4.NF.A.1').id]
    actions.reorderStandards(d, [...nf, ...order.filter((id) => !nf.includes(id)), named], at)
  })
  const tree = selectStandards(gb, section.id)
    .filter((s) => s.subjectId === byCode('4.OA').subjectId)
    .map((s) => s.code ?? s.label)
  return { gb, section, tree }
}

describe('the standards table', () => {
  const { gb, section, tree } = rearranged()
  const dataset = buildStandardLevels(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })
  // The code a row's standard is written with, or its whole name where it has none.
  const short = (name: string) => tree.find((t) => name === t || name.startsWith(`${t} `)) ?? name
  const inOrderOfFirstSight = (names: readonly string[]) => [...new Set(names.map(short))]
  const math = (names: readonly string[]) => names.filter((n) => tree.includes(n))

  it('is set up so the tree is not alphabetical', () => {
    expect(tree).toEqual([
      '4.NF',
      '4.NF.A.1',
      '4.NBT',
      '4.NBT.A.1',
      '4.NBT.B.5',
      '4.OA',
      '4.OA.A.3',
      'A way of checking',
    ])
    expect([...tree].sort((a, b) => a.localeCompare(b))).not.toEqual(tree)
  })

  it('sorts by the Standard heading into the order of the tree', () => {
    const sorted = sortRows(dataset.rows, [{ fieldId: STANDARD, direction: 'asc' }])
    const names = sorted.map((row) => textOf(row.cells.get(STANDARD) ?? { kind: 'blank' }))
    expect(math(inOrderOfFirstSight(names))).toEqual(tree)

    const reversed = sortRows(dataset.rows, [{ fieldId: STANDARD, direction: 'desc' }])
    const back = reversed.map((row) => textOf(row.cells.get(STANDARD) ?? { kind: 'blank' }))
    expect(math(inOrderOfFirstSight(back))).toEqual([...tree].reverse())
  })

  it('draws a summary by standard with its headings in the order of the tree', () => {
    const policy = gb.sections[section.id]?.gradingPolicy
    if (policy === undefined) throw new Error('the class has a policy')
    const across = pivot(
      dataset,
      dataset.rows,
      { rowField: undefined, columnField: STANDARD, measure: PERCENT },
      policy.rounding,
      'No value',
    )
    const down = pivot(
      dataset,
      dataset.rows,
      { rowField: STANDARD, columnField: undefined, measure: PERCENT },
      policy.rounding,
      'No value',
    )
    if (across === undefined || down === undefined) throw new Error('the summary was not built')
    expect(math(across.columnHeadings.map((h) => short(h.label)))).toEqual(tree)
    expect(math(down.rowHeadings.map((h) => short(h.label)))).toEqual(tree)

    // And the summary's own first column still sorts that way once it is a table.
    const table = pivotTable(down, 'Standard', 'By standard')
    const firsts = table.body.map((row) => row[0])
    expect(firsts.every((cell) => cell?.kind === 'text' && cell.order !== undefined)).toBe(true)
  })
})
