import { grading } from '@/copy'

import type { Rounding, Scale, ScaleLevel } from '../schema'

// Percent values are fractions (0..1) inside the domain. Rounding happens at the
// point of display and before matching a letter or level, on the 0..100 scale.

export function roundHalfUp(value: number, decimals: number): number {
  const factor = 10 ** decimals
  // Nudge past binary representation error so 89.45 with one decimal rounds to 89.5.
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor
}

// A fraction as a rounded percent number, e.g. 0.8949 with one decimal -> 89.5.
//
// Always half up. A class could choose between half up and half even, and the choice went
// because it was a setting nobody wants to hold an opinion about: it moves a mark by a
// tenth of a percent, in one direction, on the rare score that lands exactly on a half,
// and no teacher has ever been asked which convention their school follows. Half up is
// what a teacher does in their head and what every school explains to a parent -- "89.45
// rounds up" -- so it is what the app does, everywhere, without asking.
export function roundedPercent(fraction: number, rounding: Rounding): number {
  return roundHalfUp(fraction * 100, rounding.decimals)
}

// The highest level whose minimum is at or below the rounded percent.
export function matchLevel(
  scale: Scale,
  fraction: number,
  rounding: Rounding,
): ScaleLevel | undefined {
  const percent = roundedPercent(fraction, rounding)
  let match: ScaleLevel | undefined
  for (const level of scale.levels) {
    if (percent >= roundHalfUp(level.minPercent * 100, 6)) match = level
  }
  return match
}

export function formatPercent(fraction: number, rounding: Rounding): string {
  return `${roundedPercent(fraction, rounding).toFixed(rounding.decimals)}%`
}

// A level's number is where it sits in the scale, counting from 1 at the bottom.
export function levelNumber(scale: Scale, level: ScaleLevel): number {
  const index = scale.levels.indexOf(level)
  return index < 0 ? 0 : index + 1
}

// The percents a level covers: "80-89%", and "93%+" at the top.
//
// A level runs from its own minimum up to just below the next one's. The top one has no
// end: it said "93-100%", which is wrong wherever extra credit or a mark above the total
// puts a student past 100, and reads as a ceiling that is not there. Open at the top, the
// same way bandRange leaves a benchmark's top band open.
export function levelRange(scale: Scale, level: ScaleLevel): string {
  const index = scale.levels.indexOf(level)
  const next = index < 0 ? undefined : scale.levels[index + 1]
  const low = Math.round(level.minPercent * 100)
  if (next === undefined) return grading.levelFrom(low)
  return grading.levelRange(low, Math.round(next.minPercent * 100) - 1)
}

// "3 Proficient", or just "3" when the level has no label. Letter scales show their
// label alone, since that is the whole grade.
export function levelText(scale: Scale, level: ScaleLevel): string {
  if (scale.kind === 'letter') return level.label ?? ''
  const n = levelNumber(scale, level)
  return level.label === undefined ? String(n) : `${String(n)} ${level.label}`
}

// The shortest form that still identifies the level, for a grid cell.
export function levelShort(scale: Scale, level: ScaleLevel): string {
  return scale.kind === 'letter' ? (level.label ?? '') : String(levelNumber(scale, level))
}
