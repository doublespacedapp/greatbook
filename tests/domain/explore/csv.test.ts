import { describe, expect, it } from 'vitest'

import { toCsv } from '@/domain/explore/csv'

describe('a table as comma-separated values', () => {
  it('joins plain fields with commas and rows with a carriage return', () => {
    expect(
      toCsv([
        ['Student', 'Score'],
        ['Chen', '82%'],
      ]),
    ).toBe('Student,Score\r\nChen,82%')
  })

  it('leaves nothing after the last row', () => {
    expect(toCsv([['a'], ['b']]).endsWith('b')).toBe(true)
  })

  it('quotes a field holding a comma', () => {
    expect(toCsv([['Calling out, then leaving']])).toBe('"Calling out, then leaving"')
  })

  it('quotes a field holding a quote, and doubles the quote', () => {
    expect(toCsv([['She said "no"']])).toBe('"She said ""no"""')
  })

  it('quotes a field holding a newline, and keeps the newline inside', () => {
    expect(toCsv([['two\nlines']])).toBe('"two\nlines"')
  })

  // Excel eats a leading space otherwise, and a name pasted out of a roster often has one.
  it('quotes a field with a leading or trailing space', () => {
    expect(toCsv([[' Chen']])).toBe('" Chen"')
    expect(toCsv([['Chen ']])).toBe('"Chen "')
  })

  it('leaves an empty field bare rather than writing a pair of quotes', () => {
    expect(toCsv([['a', '', 'b']])).toBe('a,,b')
  })

  it('neutralizes a field a spreadsheet would read as a formula', () => {
    expect(toCsv([['=SUM(A1)']])).toBe("'=SUM(A1)")
    expect(toCsv([['+1']])).toBe("'+1")
    expect(toCsv([['@name']])).toBe("'@name")
  })

  // The assertion that stops someone "simplifying" the guard to cover every leading dash.
  // The schedule reports a child twenty minutes short as -20, and a teacher adds that up.
  it('leaves a negative number exactly as it is', () => {
    expect(toCsv([['-20']])).toBe('-20')
    expect(toCsv([['-0.5']])).toBe('-0.5')
  })

  it('still guards a leading dash that is not a number', () => {
    expect(toCsv([['-- see note']])).toBe("'-- see note")
  })
})
