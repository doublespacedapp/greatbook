import { describe, expect, it } from 'vitest'

import { placeCard, unionOf } from '@/ui/tour/place-card'

// A window big enough that nothing is against an edge unless a test puts it there.
const viewport = { width: 1200, height: 800 }
const card = { width: 320, height: 160 }

// Something small in the middle, so each test only has to move the one thing it is about.
const middle = { top: 300, left: 500, width: 200, height: 40 }

describe('placing the tour card', () => {
  it('puts it under what it points at, centered on it', () => {
    const { top, left, side } = placeCard(middle, card, viewport, 'below')
    expect(side).toBe('below')
    // Twelve pixels below the anchor's bottom edge.
    expect(top).toBe(352)
    // Centers: the anchor's middle is 600, so the card starts 160 to the left of that.
    expect(left).toBe(440)
  })

  it('flips above when there is no room underneath', () => {
    const nearBottom = { ...middle, top: 700 }
    const { side, top } = placeCard(nearBottom, card, viewport, 'below')
    expect(side).toBe('above')
    expect(top).toBe(700 - 12 - 160)
  })

  it('flips below when there is no room above', () => {
    const nearTop = { ...middle, top: 10 }
    const { side } = placeCard(nearTop, card, viewport, 'above')
    expect(side).toBe('below')
  })

  it('flips left when there is no room to the right', () => {
    const nearRight = { top: 300, left: 1100, width: 60, height: 40 }
    const { side } = placeCard(nearRight, card, viewport, 'right')
    expect(side).toBe('left')
  })

  it('keeps it on screen at the left edge', () => {
    const farLeft = { top: 300, left: 0, width: 40, height: 40 }
    const { left } = placeCard(farLeft, card, viewport, 'below')
    // Centring would put it at -140, which is off the window.
    expect(left).toBe(12)
  })

  it('keeps it on screen at the right edge', () => {
    const farRight = { top: 300, left: 1160, width: 40, height: 40 }
    const { left } = placeCard(farRight, card, viewport, 'below')
    expect(left).toBe(viewport.width - card.width - 12)
  })

  // An anchor filling the window is the normal case for the stop about the spreadsheet,
  // where neither side has room and the answer is only that the card stays readable.
  it('stays on screen when nothing fits on either side', () => {
    const everything = { top: 0, left: 0, width: 1200, height: 800 }
    const { top, left } = placeCard(everything, card, viewport, 'below')
    expect(top).toBeGreaterThanOrEqual(12)
    expect(top + card.height).toBeLessThanOrEqual(viewport.height)
    expect(left).toBeGreaterThanOrEqual(12)
    expect(left + card.width).toBeLessThanOrEqual(viewport.width)
  })

  it('pins a card taller than the window to the top, so its first line shows', () => {
    const tall = { width: 320, height: 900 }
    const { top } = placeCard(middle, tall, viewport, 'below')
    expect(top).toBe(12)
  })
})

describe('spotlighting a row of controls at once', () => {
  it('covers all of them', () => {
    const box = unionOf([
      { top: 10, left: 20, width: 100, height: 30 },
      { top: 14, left: 140, width: 80, height: 30 },
    ])
    expect(box).toEqual({ top: 10, left: 20, width: 200, height: 34 })
  })

  it('is one rectangle when there is only one', () => {
    const only = { top: 10, left: 20, width: 100, height: 30 }
    expect(unionOf([only])).toEqual(only)
  })

  // A stop whose controls are all missing, which is what the runner treats as an anchor
  // that never turned up.
  it('is nothing when there is nothing', () => {
    expect(unionOf([])).toBeUndefined()
  })
})
