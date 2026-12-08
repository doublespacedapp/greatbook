import { describe, expect, it } from 'vitest'

import { applyOrder, reorderWithin } from '@/domain/order'

describe('rearranging part of an order', () => {
  it('puts the shown ones back into their own places and leaves the hidden ones alone', () => {
    // b and d are on screen; d is dragged in front of b.
    expect(reorderWithin(['a', 'b', 'c', 'd', 'e'], ['d', 'b'])).toEqual(['a', 'd', 'c', 'b', 'e'])
  })

  it('gives every item its own position once written', () => {
    const items: Record<string, { sortOrder: number }> = {
      a: { sortOrder: 0 },
      b: { sortOrder: 1 },
      c: { sortOrder: 2 },
      d: { sortOrder: 3 },
    }
    applyOrder(items, reorderWithin(['a', 'b', 'c', 'd'], ['d', 'c']))
    const positions = Object.values(items).map((i) => i.sortOrder)
    expect(new Set(positions).size).toBe(4)
    expect(items['a']?.sortOrder).toBe(0)
    expect(items['b']?.sortOrder).toBe(1)
    expect(items['d']?.sortOrder).toBe(2)
    expect(items['c']?.sortOrder).toBe(3)
  })

  it('changes nothing when everything is on screen but the new order', () => {
    expect(reorderWithin(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b'])
  })
})
