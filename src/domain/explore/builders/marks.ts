import { formatPercent, levelText, matchLevel } from '../../compute/rounding'
import type { GradingPolicy, Rounding, Scale } from '../../schema'
import type { CellValue } from '../field'

// A mark, as a percent and as a level on the class's scale.
//
// Two columns rather than one column that changes its words, which is what this was at
// first. Two is simpler to hold in the head and simpler to explain: a score is a score and
// a level is a level, they are different readings of the same work, and a teacher can have
// either or both in front of them.
//
// A class in standards mode is not offered the percent at all. That is the rule the grid and
// the report card already keep -- percents are turned off for the whole class -- and a table
// that printed 82% in such a class would be showing a figure the rest of the app
// deliberately never shows.
//
// Both cells carry the same fraction underneath, so the two columns sort and average
// identically and only their reading differs. That is the whole reason a cell carries both
// the quantity and the words.

export type Marks = {
  readonly scale: Scale | undefined
  readonly standardsMode: boolean
  readonly rounding: Rounding
}

// A class with no policy at hand reads as an ordinary one: percents, no decimals. It cannot
// happen through the interface, where the section is always resolved before a dataset is
// asked for, but a builder that threw on it would be a builder that could take a gradebook
// down over a missing row.
export function marksOf(policy: GradingPolicy | undefined, scales: Record<string, Scale>): Marks {
  const id = policy?.masteryScaleId
  return {
    scale: id === undefined ? undefined : scales[id],
    standardsMode: policy?.standardsMode ?? false,
    rounding: policy?.rounding ?? { decimals: 0 },
  }
}

// Whether each of the two columns is worth offering.
//
// The percent goes when the class has turned percents off. The level needs a scale to be a
// level on, and a class with none would otherwise get a column of empty cells.
export function offersPercent(marks: Marks): boolean {
  return !marks.standardsMode
}

export function offersLevel(marks: Marks): boolean {
  return marks.scale !== undefined
}

export function percentCell(fraction: number, marks: Marks): CellValue {
  return {
    kind: 'percent',
    fraction,
    text: formatPercent(fraction, marks.rounding),
    // Shaded by the level it falls in on the class's scale, the way the grades grid shades
    // a score. Nothing to shade by in a class with no scale.
    ...(marks.scale === undefined ? {} : { shade: { kind: 'level', scale: marks.scale } }),
  }
}

// The level the fraction lands on. Blank rather than invented where the scale has no band
// that low, which is the same answer matchLevel gives.
export function levelCell(fraction: number, marks: Marks): CellValue {
  if (marks.scale === undefined) return { kind: 'blank' }
  const level = matchLevel(marks.scale, fraction, marks.rounding)
  if (level === undefined) return { kind: 'blank' }
  return {
    kind: 'level',
    fraction,
    text: levelText(marks.scale, level),
    shade: { kind: 'level', scale: marks.scale },
  }
}
