import { describe, expect, it } from 'vitest'

import { byShare } from '@/ui/trends/share'

// The order a card of percents is read in. The sample class cannot show the case that
// matters, because its rows happen to rank the same by minutes and by share.
describe('rows by the share they are', () => {
  it('puts a small amount of a little ahead of a large amount of a lot', () => {
    const rows = [
      { id: 'reading', value: 60, of: 600 },
      { id: 'speech', value: 20, of: 40 },
    ]
    expect([...rows].sort(byShare).map((row) => row.id)).toEqual(['speech', 'reading'])
  })

  it('falls back to the amount between equal shares', () => {
    const rows = [
      { id: 'less', value: 5, of: 50 },
      { id: 'more', value: 10, of: 100 },
    ]
    expect([...rows].sort(byShare).map((row) => row.id)).toEqual(['more', 'less'])
  })

  it('puts a row with nothing to be read against last, whatever its amount', () => {
    const rows = [
      { id: 'unplaced', value: 500 },
      { id: 'nothing', value: 400, of: 0 },
      { id: 'math', value: 1, of: 300 },
    ]
    expect([...rows].sort(byShare).map((row) => row.id)).toEqual(['math', 'unplaced', 'nothing'])
  })
})
