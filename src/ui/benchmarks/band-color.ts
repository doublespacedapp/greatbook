import type { BenchmarkBand } from '@/domain/schema'

// Band colors, in one place so a cell, a legend swatch, and a trend point can never
// disagree about what a band looks like.

// The translucent fill a band paints behind a score, at the same strength the grades grid
// shades a level with, so the two grids read as the same app.
export function bandFill(band: BenchmarkBand): string | undefined {
  return band.color === undefined ? undefined : `color-mix(in srgb, ${band.color} 30%, transparent)`
}

// The solid color, for a swatch or a chart mark.
export function bandStroke(band: BenchmarkBand): string {
  return band.color ?? '#6b6b6b'
}

// Bands the way a teacher reads them: best at the top, the way every screener's own report
// is laid out. They are stored lowest score first, because a range only means anything in
// ascending order, so the index each one came from rides along for an editor that has to
// write back to the stored order.
//
// Best is the highest score unless the test says less is better, and then the stored order
// is already best first.
export function bandsBestFirst(
  bands: readonly BenchmarkBand[],
  lowerIsBetter: boolean | undefined,
): { band: BenchmarkBand; index: number; color: string }[] {
  const stored = bands.map((band, index) => ({ band, index, color: bandStroke(band) }))
  return lowerIsBetter === true ? stored : stored.reverse()
}

// A default set of band colors, running from needs-help to doing-well. A screener's bands
// are ordered and read as a warning at the bottom, so these are not the categorical
// subject palette: the point is the direction, not telling them apart.
export const bandPalette: readonly string[] = ['#e34948', '#eb6834', '#1baf7a', '#2a78d6']

// Colors for however many bands there are, worst first, keeping the worst red and the best
// blue however many sit between them.
export function defaultBandColors(count: number): string[] {
  if (count <= 1) return [bandPalette[0] ?? '#e34948']
  if (count === 2) return ['#e34948', '#2a78d6']
  if (count === 3) return ['#e34948', '#1baf7a', '#2a78d6']
  if (count === 4) return [...bandPalette]
  // More bands than named colors: repeat the top rather than invent shades.
  return Array.from(
    { length: count },
    (_, i) => bandPalette[Math.min(i, bandPalette.length - 1)] ?? '#6b6b6b',
  )
}

// The four bands a reading screener reports, which is what a teacher setting one of these
// up is almost always looking at. Correcting numbers is quicker than naming bands from
// nothing.
export function startingBands(): BenchmarkBand[] {
  const colors = defaultBandColors(4)
  return [
    { label: 'Well below benchmark', minScore: 0, color: colors[0] ?? '#e34948' },
    { label: 'Below benchmark', minScore: 40, color: colors[1] ?? '#eb6834' },
    { label: 'At benchmark', minScore: 70, color: colors[2] ?? '#1baf7a' },
    { label: 'Above benchmark', minScore: 95, color: colors[3] ?? '#2a78d6' },
  ]
}
