import type { Gradebook, List, ListEntry } from '@/domain/schema'

// What a chosen answer looks like in a cell, in one place so the grid and anything that
// draws a cell later cannot disagree about it.

// The wash a single-choice answer paints behind itself, at the strength the screener grid
// shades a band with and the grades grid shades a level with, so the three read as the
// same app. A tint rather than the color itself: the label sits on top of it, and the
// palette runs from pale yellow to dark purple, so a solid fill would need the text to
// change color under it to stay readable in either theme.
//
// Only where the column takes one answer. Several answers in a cell have several colors
// and no honest way to pick one, so those keep the dots -- and the rule follows the column
// rather than the answer, or a pick-several column would tint the cells of the children
// who happened to have one answer and leave the rest, which reads as a fault.
export function choiceFill(
  gb: Gradebook,
  list: List,
  entry: ListEntry | undefined,
): string | undefined {
  if (list.input.kind !== 'choose' || list.input.pickMany) return undefined
  if (entry?.value.kind !== 'choose') return undefined
  const [only] = entry.value.optionIds
  if (only === undefined || entry.value.optionIds.length !== 1) return undefined
  const color = gb.listOptions[only]?.color
  return color === undefined ? undefined : `color-mix(in srgb, ${color} 30%, transparent)`
}

// Whether the cell says its colors with dots instead. The two are exclusive: a cell that
// is already the color of its answer does not also need a dot of it.
export function showsDots(list: List): boolean {
  return list.input.kind === 'choose' && list.input.pickMany
}
