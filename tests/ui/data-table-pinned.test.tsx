import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Dataset, Row } from '@/domain/explore/dataset'
import { type CellValue, type FieldId, fieldId } from '@/domain/explore/field'
import type { Rounding } from '@/domain/schema'
import { DataTable } from '@/ui/trends/table/data-table'
import { type TableViewState, defaultsFor, derive } from '@/ui/trends/table/view'

// The first column stays put while the rest scroll sideways.
//
// jsdom lays nothing out, so what is checked here is what the browser is told: which cells
// are held, how far from the edge, and that a summary's first cell names its row. That the
// column really stays in view is checked in a browser by scripts/data-table-walk.mjs.

const rounding: Rounding = { decimals: 0 }

const WHO = fieldId('who')
const SUBJECT = fieldId('subject')
const SCORE = fieldId('score')

const text = (t: string): CellValue => ({ kind: 'text', text: t })

function row(key: string, who: string, subject: string, score: number): Row {
  return {
    key,
    cells: new Map<FieldId, CellValue>([
      [WHO, text(who)],
      [SUBJECT, text(subject)],
      [SCORE, { kind: 'percent', fraction: score, text: `${String(score * 100)}%` }],
    ]),
  }
}

const dataset: Dataset = {
  id: 'scores',
  title: 'Marks',
  grain: 'One row for each piece of work.',
  note: undefined,
  fields: [
    { role: 'dimension', id: WHO, label: 'Student', kind: 'text', fanOut: false },
    { role: 'dimension', id: SUBJECT, label: 'Subject', kind: 'text', fanOut: false },
    {
      role: 'measure',
      id: SCORE,
      label: 'Score',
      kind: 'percent',
      aggregate: 'mean',
      windowed: false,
    },
  ],
  rows: [row('a1', 'Avery', 'Math', 0.2), row('b1', 'Blake', 'Reading', 1)],
}

function draw(state: TableViewState, choosable: boolean) {
  const nothing = () => undefined
  render(
    <DataTable
      dataset={dataset}
      view={derive(dataset, state, rounding)}
      onSort={nothing}
      chosen={new Set()}
      onChoose={nothing}
      choosable={choosable}
      renderFilter={() => null}
      onHide={undefined}
      reorder={undefined}
      reorderFrom={0}
      onSweepFrom={nothing}
      onSweepTo={nothing}
    />,
  )
}

const details = defaultsFor(dataset, 'long')
const summary: TableViewState = {
  ...defaultsFor(dataset, 'pivoted'),
  pivot: { rowField: WHO, columnField: SUBJECT, measure: SCORE },
}

describe('the first column of the table', () => {
  it('is held beside the ticks in the details, heading and cells alike', () => {
    draw(details, true)
    const heading = screen.getByRole('columnheader', { name: /Student/ })
    expect(heading.className).toContain('sticky')
    expect(heading.style.left).toBe('36px')
    const avery = screen.getByRole('cell', { name: 'Avery' })
    expect(avery.className).toContain('sticky')
    expect(avery.style.left).toBe('36px')
  })

  it('is held against the edge where there are no ticks', () => {
    draw(details, false)
    expect(screen.getByRole('cell', { name: 'Avery' }).style.left).toBe('0px')
  })

  it('is drawn on a solid ground, so the row does not show through it', () => {
    draw(details, true)
    expect(screen.getByRole('cell', { name: 'Avery' }).className).toContain('bg-card')
  })

  it('leaves every other column to scroll', () => {
    draw(details, true)
    const math = screen.getByRole('cell', { name: 'Math' })
    expect(math.className).not.toContain('sticky')
    expect(screen.getByRole('columnheader', { name: /Subject/ }).style.left).toBe('')
  })

  it('names each line of a summary as a row heading', () => {
    draw(summary, true)
    const names = screen.getAllByRole('rowheader').map((cell) => cell.textContent)
    expect(names).toEqual(['Avery', 'Blake'])
    expect(screen.getByRole('rowheader', { name: 'Avery' }).className).toContain('sticky')
  })

  it('has no row headings in the details, where the first column is one fact of several', () => {
    draw(details, true)
    expect(screen.queryAllByRole('rowheader')).toHaveLength(0)
  })
})
