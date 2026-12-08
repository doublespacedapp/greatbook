import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { dateSerial, sheetCell, sheetWidths, toSheet } from '@/domain/explore/sheet'
import { longTable, type Table } from '@/domain/explore/table'
import { buildScores } from '@/domain/explore/builders/scores'
import { toCsv } from '@/domain/explore/csv'
import { fieldId, textOf } from '@/domain/explore/field'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { everyDate } from '@/domain/dates'

describe('a table as typed spreadsheet cells', () => {
  it('stores a percent as the fraction it is, with a format to show it by', () => {
    // The fraction rather than 82, because a spreadsheet showing 82 as a percent shows
    // 8200%.
    expect(sheetCell({ kind: 'percent', fraction: 0.82, text: '82%' })).toEqual({
      kind: 'number',
      value: 0.82,
      format: 'percent',
    })
  })

  it('stores a level as the band it names, not the fraction behind it', () => {
    // The one cell whose quantity is not what it means. A level is read from a fraction and
    // ordered by it, but what the column says is the band -- so the file has to say the band
    // too, or the spreadsheet disagrees with the table it was taken from and with the
    // comma-separated file beside it.
    //
    // This was the defect: a Level column read "2 Developing" on screen and in the CSV and
    // arrived in Excel as 70%. Worse in a class with percents turned off, where that figure
    // is the one thing the app refuses to show.
    expect(sheetCell({ kind: 'level', fraction: 0.7, text: '2 Developing' })).toEqual({
      kind: 'text',
      text: '2 Developing',
    })
  })

  it('stores minutes and plain numbers as numbers that add up', () => {
    expect(sheetCell({ kind: 'minutes', minutes: 30, text: '30' })).toEqual({
      kind: 'number',
      value: 30,
      format: 'minutes',
    })
    expect(sheetCell({ kind: 'number', value: 4, text: '4' })).toEqual({
      kind: 'number',
      value: 4,
      format: 'plain',
    })
  })

  it('turns a date into the serial a spreadsheet counts in', () => {
    // The epoch itself, and the day after it.
    expect(dateSerial('1899-12-30')).toBe(0)
    expect(dateSerial('1899-12-31')).toBe(1)
    // A date a teacher would actually have in a gradebook.
    expect(dateSerial('2026-09-17')).toBe(46282)
  })

  it('leaves a blank blank rather than making it an empty string or a zero', () => {
    expect(sheetCell({ kind: 'blank' })).toEqual({ kind: 'blank' })
    expect(sheetCell({ kind: 'multi', parts: [], text: '' })).toEqual({ kind: 'blank' })
  })

  it('writes several names in one cell as the words for them', () => {
    expect(
      sheetCell({
        kind: 'multi',
        parts: [
          { key: 'a', label: 'RL.3.1' },
          { key: 'b', label: 'RL.3.2' },
        ],
        text: 'RL.3.1, RL.3.2',
      }),
    ).toEqual({ kind: 'text', text: 'RL.3.1, RL.3.2' })
  })

  it('keeps the headings and one row per fact', () => {
    const table: Table = {
      caption: 'Scores',
      head: ['Student', 'Score'],
      body: [
        [
          { kind: 'text', text: 'Chen' },
          { kind: 'percent', fraction: 0.5, text: '50%' },
        ],
      ],
      numeric: [false, true],
    }
    const sheet = toSheet(table, 'Scores')
    expect(sheet.head).toEqual(['Student', 'Score'])
    expect(sheet.rows).toHaveLength(1)
  })

  it('sizes a column to its widest cell, within reason', () => {
    const sheet = toSheet(
      {
        caption: '',
        head: ['A'],
        body: [[{ kind: 'text', text: 'x'.repeat(200) }]],
        numeric: [false],
      },
      'S',
    )
    // Capped, so one long note does not make a column the width of the screen.
    expect(sheetWidths(sheet)[0]).toBe(40)
  })

  it('never sizes a column narrower than its heading can be read in', () => {
    const sheet = toSheet({ caption: '', head: ['A'], body: [], numeric: [false] }, 'S')
    expect(sheetWidths(sheet)[0]).toBe(10)
  })

  it('reads a branded calendar date as well as a plain string', () => {
    expect(dateSerial(calendarDate('2026-09-17'))).toBe(46282)
  })
})

// The two files and the screen, over a real class.
//
// sheetCell and toCsv are each asserted above and in csv.test.ts, but neither says they
// agree with each other. They did not: for a Level column the spreadsheet wrote the fraction
// while the screen and the comma-separated file wrote the band. This walks a built dataset
// and holds the three together, which is the promise the whole viewer rests on -- what
// downloads is what the teacher was looking at.
describe('the two files and the table they came from', () => {
  it('say the same thing in every column of the marks', () => {
    const gb = buildElementaryGradebook()
    const section = Object.values(gb.sections)[0]
    if (section === undefined) throw new Error('the fixture has a class')
    const dataset = buildScores(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'class' },
    })
    const columns = dataset.fields.map((f) => f.id)
    const table = longTable(dataset, dataset.rows.slice(0, 40), columns, 'Marks')

    const lines = toCsv([table.head, ...table.body.map((row) => row.map(textOf))]).split('\r\n')
    let checked = 0
    for (const [at, row] of table.body.entries()) {
      const written = lines[at + 1]
      if (written === undefined) throw new Error('a row went missing from the file')
      for (const cell of row) {
        const shown = textOf(cell)
        if (shown === '') continue
        // A figure the spreadsheet types as a number is allowed to read differently -- 0.82
        // shown through a percent format is "82%" -- but anything it writes as text has to
        // be the words the table shows.
        const typed = sheetCell(cell)
        if (typed.kind === 'text') expect(typed.text).toBe(shown)
        // And the comma-separated file always carries the words.
        expect(written).toContain(shown.includes(',') ? `"${shown}"` : shown)
        checked += 1
      }
    }
    // Not a vacuous pass over an empty fixture.
    expect(checked).toBeGreaterThan(50)
  })

  it('writes the level column as words in both files', () => {
    const gb = buildElementaryGradebook()
    const section = Object.values(gb.sections)[0]
    if (section === undefined) throw new Error('the fixture has a class')
    const dataset = buildScores(gb, {
      sectionId: section.id,
      range: everyDate,
      scope: { kind: 'class' },
    })
    const LEVEL = fieldId('level')
    const levels = dataset.rows
      .map((row) => row.cells.get(LEVEL))
      .filter((cell) => cell !== undefined && cell.kind !== 'blank')
    expect(levels.length).toBeGreaterThan(0)
    for (const cell of levels) {
      const typed = sheetCell(cell)
      expect(typed.kind).toBe('text')
      // No percent sign anywhere near it, which is what the defect put in the file.
      expect(typed.kind === 'text' ? typed.text : '').not.toMatch(/%/)
    }
  })
})
