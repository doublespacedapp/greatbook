import { describe, expect, it } from 'vitest'

import {
  formatPercent,
  levelFraction,
  levelText,
  matchLevel,
  roundHalfUp,
  roundedPercent,
} from '@/domain/compute'
import { defaultLetterScale, defaultMasteryScale } from '@/domain/defaults'
import { newId } from '@/domain/ids'
import type { Scale } from '@/domain/schema'

const letters = defaultLetterScale(newId.section('sec'), newId.scale('t'))
const mastery = defaultMasteryScale(newId.section('sec'), newId.scale('m'))

describe('rounding', () => {
  it('rounds half up at the requested decimals', () => {
    expect(roundHalfUp(89.45, 1)).toBe(89.5)
    expect(roundHalfUp(89.44, 1)).toBe(89.4)
    expect(roundHalfUp(2.5, 0)).toBe(3)
    expect(roundHalfUp(89.995, 2)).toBe(90)
  })

  it('turns fractions into rounded percents', () => {
    expect(roundedPercent(0.8949, { decimals: 1 })).toBe(89.5)
    expect(roundedPercent(0.8949, { decimals: 0 })).toBe(89)
    expect(formatPercent(0.8949, { decimals: 1 })).toBe('89.5%')
    expect(formatPercent(1, { decimals: 0 })).toBe('100%')
  })

  it('matches letters after rounding, so 89.95 is an A-', () => {
    const r1 = { decimals: 1 } as const
    expect(matchLevel(letters, 0.8995, r1)?.label).toBe('A-')
    expect(matchLevel(letters, 0.8949, r1)?.label).toBe('B+')
    expect(matchLevel(letters, 0.9, r1)?.label).toBe('A-')
    expect(matchLevel(letters, 0.93, r1)?.label).toBe('A')
    expect(matchLevel(letters, 0, r1)?.label).toBe('F')
    expect(matchLevel(letters, 0.599, { decimals: 0 })?.label).toBe('D')
  })

  // The property that matters, and the one even spacing broke: turn a level into a
  // percent, ask which level that percent is, and get the level back. Everything that
  // shows a level again goes through that trip, so a mapping that loses a band here shows
  // a student a band below where they are.
  it('round-trips every level of a scale back to itself', () => {
    const rounding = { decimals: 1 } as const
    const scales: Scale[] = [
      mastery,
      // A scale whose bands are deliberately uneven, since even spacing happens to work
      // on an evenly spaced one.
      {
        ...mastery,
        levels: [
          { label: 'One', minPercent: 0 },
          { label: 'Two', minPercent: 0.2 },
          { label: 'Three', minPercent: 0.85 },
          { label: 'Four', minPercent: 0.95 },
        ],
      },
      { ...mastery, levels: [{ label: 'Only', minPercent: 0 }] },
      {
        ...mastery,
        levels: [
          { label: 'Not yet', minPercent: 0 },
          { label: 'Got it', minPercent: 0.7 },
        ],
      },
    ]
    for (const scale of scales) {
      scale.levels.forEach((level, i) => {
        const back = matchLevel(scale, levelFraction(i, scale), rounding)
        expect(levelText(scale, back ?? level)).toBe(levelText(scale, level))
      })
    }
  })

  it('puts a level in the middle of its own band', () => {
    // Beginning 0, Developing 0.6, Proficient 0.75, Advanced 0.9.
    expect(levelFraction(0, mastery)).toBeCloseTo(0.3)
    expect(levelFraction(1, mastery)).toBeCloseTo(0.675)
    expect(levelFraction(2, mastery)).toBeCloseTo(0.825)
    expect(levelFraction(3, mastery)).toBeCloseTo(0.95)
  })

  it('holds a level steady however many times it is averaged', () => {
    const rounding = { decimals: 1 } as const
    // A student marked Developing on every piece of work is Developing, not Beginning.
    const developing = levelFraction(1, mastery)
    const mean = [developing, developing, developing].reduce((a, b) => a + b, 0) / 3
    expect(matchLevel(mastery, mean, rounding)?.label).toBe('Developing')
  })
})
