import { bandFor, matchLevel } from '@/domain/compute'
import { type CellValue, type Dataset, numberOf, shadeOf } from '@/domain/explore'
import type { Rounding } from '@/domain/schema'

import { bandFill } from '../../benchmarks/band-color'
import { levelFill } from '../../lib/score-format'

// The color behind one figure in the table, where it has one.
//
// The same two fills the rest of the app paints: a level's color where the figure is read
// on the class's scale, which is what the grades grid shades a score with, and a range's
// color where it is a benchmark score, which is what the benchmarks grid shades one with.
// A table of marks then reads the same way the grid those marks were entered on does.
//
// Undefined for everything else -- a name, a date, a count, minutes -- and for a figure
// combined from rows that were not all read against one thing, which arrives here carrying
// nothing to shade by. See Shade in the domain.
export function fillOf(cell: CellValue, rounding: Rounding): string | undefined {
  const shade = shadeOf(cell)
  const value = numberOf(cell)
  if (shade === undefined || value === undefined) return undefined
  if (shade.kind === 'bands') return bandFill(bandFor(shade.bands, value))
  const level = matchLevel(shade.scale, value, rounding)
  return level === undefined ? undefined : levelFill(level)
}

// Whether anything in this dataset can be shaded, which decides whether the option is
// offered at all. A switch over a log of behavior records would be a switch that does
// nothing.
//
// Read off the rows rather than declared by the dataset, so it cannot drift from what the
// cells actually carry: a class with no level scale has scores and nothing to shade them by.
export function canShade(dataset: Dataset): 'level' | 'bands' | undefined {
  for (const row of dataset.rows)
    for (const cell of row.cells.values()) {
      const shade = shadeOf(cell)
      if (shade !== undefined) return shade.kind
    }
  return undefined
}
