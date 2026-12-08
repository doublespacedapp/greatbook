// Where the tour's card goes, given what it is pointing at.
//
// Pure, and with no DOM in either direction: the runner measures, this decides, and the
// runner writes the answer back as a style. That is what lets the awkward cases -- an
// anchor against the bottom of the window, one at the far right, one wider than the card
// -- be tested without laying anything out, which jsdom will not do anyway.

export type Side = 'below' | 'above' | 'right' | 'left'

export type Rect = { top: number; left: number; width: number; height: number }
export type Size = { width: number; height: number }

// How far the card sits from the thing it describes, and how close it may come to the
// edge of the window. Both in pixels rather than rem: this works in the same units
// getBoundingClientRect reports, and the card's own size is measured, not assumed.
const GAP = 12
const MARGIN = 12

const opposite: Record<Side, Side> = {
  below: 'above',
  above: 'below',
  right: 'left',
  left: 'right',
}

export function placeCard(
  anchorRect: Rect,
  card: Size,
  viewport: Size,
  prefer: Side = 'below',
): { top: number; left: number; side: Side } {
  // The preferred side, unless it does not fit and the opposite one does. Both being
  // too tight is normal for an anchor that fills the window, and is not worth a third
  // guess: the clamp below keeps the card on screen either way.
  const side = fits(prefer, anchorRect, card, viewport)
    ? prefer
    : fits(opposite[prefer], anchorRect, card, viewport)
      ? opposite[prefer]
      : prefer

  const placed = along(side, anchorRect, card)
  return {
    top: clamp(placed.top, card.height, viewport.height),
    left: clamp(placed.left, card.width, viewport.width),
    side,
  }
}

// Whether there is room for the card on this side of the anchor, measuring from the
// anchor's own edge to the edge of the window.
function fits(side: Side, a: Rect, card: Size, viewport: Size): boolean {
  switch (side) {
    case 'below':
      return a.top + a.height + GAP + card.height + MARGIN <= viewport.height
    case 'above':
      return a.top - GAP - card.height - MARGIN >= 0
    case 'right':
      return a.left + a.width + GAP + card.width + MARGIN <= viewport.width
    case 'left':
      return a.left - GAP - card.width - MARGIN >= 0
    default: {
      const never: never = side
      throw new Error(`Unhandled side ${String(never)}`)
    }
  }
}

// The card's position before it is clamped: beside the chosen edge, and centered on the
// anchor along the other axis.
function along(side: Side, a: Rect, card: Size): { top: number; left: number } {
  const midY = a.top + a.height / 2 - card.height / 2
  const midX = a.left + a.width / 2 - card.width / 2
  switch (side) {
    case 'below':
      return { top: a.top + a.height + GAP, left: midX }
    case 'above':
      return { top: a.top - GAP - card.height, left: midX }
    case 'right':
      return { top: midY, left: a.left + a.width + GAP }
    case 'left':
      return { top: midY, left: a.left - GAP - card.width }
    default: {
      const never: never = side
      throw new Error(`Unhandled side ${String(never)}`)
    }
  }
}

// Inside the window, with the margin kept where there is room for it. A card taller or
// wider than the window is pinned to the top or left rather than centered, so its first
// line is the part that stays visible.
function clamp(value: number, extent: number, available: number): number {
  const most = available - extent - MARGIN
  if (most < MARGIN) return MARGIN
  return Math.min(Math.max(value, MARGIN), most)
}

// The one rectangle covering all of a stop's anchors, for a stop that points at a row of
// controls rather than a single one. Keeps the filters spotlit as the group they read as,
// without wrapping them in a div that would change how the toolbar wraps.
export function unionOf(rects: readonly Rect[]): Rect | undefined {
  const [first, ...rest] = rects
  if (first === undefined) return undefined
  const box = rest.reduce(
    (acc, r) => ({
      top: Math.min(acc.top, r.top),
      left: Math.min(acc.left, r.left),
      right: Math.max(acc.right, r.left + r.width),
      bottom: Math.max(acc.bottom, r.top + r.height),
    }),
    {
      top: first.top,
      left: first.left,
      right: first.left + first.width,
      bottom: first.top + first.height,
    },
  )
  return {
    top: box.top,
    left: box.left,
    width: box.right - box.left,
    height: box.bottom - box.top,
  }
}
