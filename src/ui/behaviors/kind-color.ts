import { behaviors } from '@/copy'
import type { BehaviorKind } from '@/domain/schema'

// Two colors, in one place so a cell, a key, and a dot beside a name can never disagree.
//
// Taken from the ends of the benchmark band palette rather than picked fresh, so the two
// grids read as the same app: the same red a screener uses for "well below" and the same
// green it uses for "at benchmark".
export const kindStroke: Record<BehaviorKind, string> = {
  interfering: '#e34948',
  desired: '#1baf7a',
}

// The translucent fill behind a cell, at the strength bandFill uses, so shading here
// weighs the same as shading in the grades and benchmarks grids.
export function kindFill(kind: BehaviorKind): string {
  return `color-mix(in srgb, ${kindStroke[kind]} 30%, transparent)`
}

// A day holding both kinds. Split rather than blended: two records of opposite kinds are
// two things that happened, and a color halfway between them would say neither.
export function bothFill(): string {
  return `linear-gradient(105deg, ${kindFill('interfering')} 50%, ${kindFill('desired')} 50%)`
}

export function kindLabel(kind: BehaviorKind): string {
  return behaviors.kind[kind]
}

// What a cell is painted with, given what is in it. Nothing in an empty one: a blank cell
// is the ordinary case across a term, and tinting every one of them would leave the days
// that matter with nothing to stand out against.
export function cellFill(interfering: number, desired: number): string | undefined {
  if (interfering > 0 && desired > 0) return bothFill()
  if (interfering > 0) return kindFill('interfering')
  if (desired > 0) return kindFill('desired')
  return undefined
}
