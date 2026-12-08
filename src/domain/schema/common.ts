import { z } from 'zod'

import { curriculum } from '@/copy'

export const NonEmptyString = z.string().trim().min(1)

// CSS hex color, six digits.
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)

// An emoji or short symbol shown next to a name. Kept short so it fits a grid header.
export const Symbol = z.string().min(1).max(8)

export const SortOrder = z.number().int().min(0)

// A score as a fraction: 1 is full marks, and there is no ceiling above it.
//
// It was capped at 1 and called a unit fraction, which is what a percentage of a paper
// usually is and is not what this type actually holds. Two things go above full marks and
// both are ordinary. A class with extra credit marks work above its total, so a computed
// grade can be 1.04; and a teacher who wants an A+ band starting at 103% is describing a
// real scale their district uses, which the cap refused to store.
//
// The floor stays. Nothing in the app means a negative share of a paper, and a threshold
// below nothing is a band no score can fail to reach.
//
// Nothing upstream is invalidated by widening it: every figure any existing gradebook
// holds was already inside the old range.
export const Fraction = z.number().min(0)

// Kindergarten through twelfth grade, plus a catch-all.
export const GradeLevel = z.union([
  z.literal('K'),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
  z.literal(10),
  z.literal(11),
  z.literal(12),
  z.literal('other'),
])
export type GradeLevel = z.infer<typeof GradeLevel>

export const allGradeLevels: readonly GradeLevel[] = [
  'K',
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  'other',
]

export function gradeLevelLabel(level: GradeLevel): string {
  return curriculum.gradeLevel(level)
}

export function parseGradeLevel(text: string): GradeLevel | undefined {
  const t = text.trim().toUpperCase()
  if (t === 'K' || t === 'KINDERGARTEN' || t === '0' || t === '00') return 'K'
  if (t === 'OTHER') return 'other'
  const n = Number(t)
  return Number.isInteger(n) && n >= 1 && n <= 12 ? (n as GradeLevel) : undefined
}
