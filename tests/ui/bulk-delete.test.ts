import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { newId } from '@/domain/ids'
import { anyRepeats, planDrop } from '@/ui/calendar/bulk-delete'
import type { Occurrence } from '@/ui/calendar/use-block-selection'

// What taking a selection off the week turns into.
//
// Planned as a list before anything is written, because three of the four answers are about
// the row rather than the date and a sweep can hold two dates of one row. These are the
// rules that look obvious and are not: the cost of a wrong one is a term of lessons gone
// from the wrong week, which no screen would show.

const speech = newId.timeBlock('speech')
const math = newId.timeBlock('math')
const TUE = calendarDate('2026-09-15')
const THU = calendarDate('2026-09-17')

const at = (blockId: typeof speech, date: typeof TUE): Occurrence => ({ blockId, date })

describe('planning a bulk delete', () => {
  it('skips every date that was picked, because each one is its own answer', () => {
    const steps = planDrop([at(speech, TUE), at(speech, THU)], 'skipIt')

    expect(steps).toEqual([
      { kind: 'occurrence', blockId: speech, date: TUE, how: 'skipIt' },
      { kind: 'occurrence', blockId: speech, date: THU, how: 'skipIt' },
    ])
  })

  it('cuts a row short once, at the earliest date picked', () => {
    // Both of the answers that shorten a row stop it the day before the date they are given,
    // so the later date is already gone by the time the first call returns. Called twice,
    // the second would be aimed at a row that no longer reaches that far.
    for (const how of ['endItHere', 'moveTheRest'] as const) {
      const steps = planDrop([at(speech, THU), at(speech, TUE)], how)
      expect(steps).toEqual([{ kind: 'occurrence', blockId: speech, date: TUE, how }])
    }
  })

  it('removes a row once however many of its days were picked', () => {
    const steps = planDrop([at(speech, TUE), at(speech, THU)], 'allOfIt')

    expect(steps).toEqual([{ kind: 'whole', blockId: speech }])
  })

  it('keeps two different rows apart', () => {
    const steps = planDrop([at(speech, TUE), at(math, TUE)], 'endItHere')

    expect(steps).toHaveLength(2)
    expect(steps.map((s) => s.blockId).sort()).toEqual([math, speech].sort())
  })

  it('ignores the same occurrence picked twice', () => {
    expect(planDrop([at(speech, TUE), at(speech, TUE)], 'skipIt')).toHaveLength(1)
  })
})

describe('whether the four answers are worth asking', () => {
  const gb = buildElementaryGradebook()
  const repeating = Object.values(gb.timeBlocks).find((b) => b.when.repeats.kind !== 'once')
  const once = Object.values(gb.timeBlocks).find((b) => b.when.repeats.kind === 'once')

  it('asks when anything in the selection repeats', () => {
    if (repeating === undefined) throw new Error('the fixture has a repeating block')
    expect(anyRepeats(gb, [at(repeating.id, TUE)])).toBe(true)
  })

  it('does not ask about one-offs, which every answer would treat the same', () => {
    if (once === undefined) throw new Error('the fixture has a one-off')
    expect(anyRepeats(gb, [at(once.id, TUE)])).toBe(false)
  })

  it('asks when the selection holds both', () => {
    if (repeating === undefined || once === undefined) throw new Error('the fixture has both')
    expect(anyRepeats(gb, [at(once.id, TUE), at(repeating.id, TUE)])).toBe(true)
  })
})
