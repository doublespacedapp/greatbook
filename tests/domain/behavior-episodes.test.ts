import { describe, expect, it } from 'vitest'

import { episodesOf } from '@/domain/compute/behavior-episodes'
import { GradebookBuilder } from '@/domain/fixtures'

function setup() {
  const b = new GradebookBuilder('ep', '2026-27', 'oneClassManySubjects')
  const room = b.section('Room 2', 2, { tabs: { behaviors: true } })
  const ann = b.student('Ann', 'Ames')
  const bo = b.student('Bo', 'Bell')
  b.enroll(room, [ann, bo])
  const shouting = b.behavior(room, 'Calling out', 'interfering')
  const roaming = b.behavior(room, 'Out of seat', 'interfering')
  const transition = b.antecedent(room, 'Transition')
  const reminder = b.consequence(room, 'Reminder')
  return { b, ann, bo, shouting, roaming, transition, reminder }
}

const episodes = (gap: number) => ({ kind: 'episodes', gapMinutes: gap }) as const

describe('behavior episodes', () => {
  it('joins records that each start within the gap of the last', () => {
    const { b, ann, shouting } = setup()
    const records = ['11:47', '12:17', '12:47'].map((time) =>
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-04', time }),
    )
    expect(episodesOf(records, episodes(30))).toHaveLength(1)
    expect(episodesOf(records, episodes(29))).toHaveLength(3)
  })

  it('measures the gap from when a record ended, not when it started', () => {
    const { b, ann, shouting } = setup()
    const records = [
      b.behaviorRecord({
        student: ann,
        behavior: shouting,
        date: '2026-11-09',
        time: '08:50',
        minutes: 25,
      }),
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09', time: '09:40' }),
    ]
    const [one] = episodesOf(records, episodes(30))
    expect(episodesOf(records, episodes(30))).toHaveLength(1)
    expect(one?.start).toBe(8 * 60 + 50)
    expect(one?.end).toBe(9 * 60 + 40)
    // Twenty-five minutes after 9:15 is inside thirty; fifty after 8:50 would not be.
    expect(episodesOf(records, episodes(24))).toHaveLength(2)
  })

  it('keeps a long record open past a shorter one inside it', () => {
    const { b, ann, shouting } = setup()
    const records = [
      b.behaviorRecord({
        student: ann,
        behavior: shouting,
        date: '2026-11-09',
        time: '09:00',
        minutes: 60,
      }),
      b.behaviorRecord({
        student: ann,
        behavior: shouting,
        date: '2026-11-09',
        time: '09:10',
        minutes: 5,
      }),
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09', time: '10:20' }),
    ]
    const result = episodesOf(records, episodes(30))
    expect(result).toHaveLength(1)
    expect(result[0]?.end).toBe(10 * 60 + 20)
  })

  it('leaves a record with no time as an episode of its own', () => {
    const { b, ann, shouting } = setup()
    const records = [
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09', time: '09:00' }),
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09' }),
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09', time: '09:05' }),
    ]
    const result = episodesOf(records, episodes(30))
    expect(result).toHaveLength(2)
    expect(result.map((e) => e.records.length)).toEqual([2, 1])
    expect(result[1]?.start).toBeNull()
  })

  it('never joins two children, or one child on two days', () => {
    const { b, ann, bo, shouting } = setup()
    const records = [
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-09', time: '09:00' }),
      b.behaviorRecord({ student: bo, behavior: shouting, date: '2026-11-09', time: '09:05' }),
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-10', time: '09:05' }),
    ]
    expect(episodesOf(records, episodes(240))).toHaveLength(3)
  })

  it('names each behavior, antecedent and consequence once', () => {
    const { b, ann, shouting, roaming, transition, reminder } = setup()
    const records = [
      b.behaviorRecord({
        student: ann,
        behavior: shouting,
        date: '2026-11-09',
        time: '09:00',
        antecedents: [transition],
        consequences: [reminder],
      }),
      b.behaviorRecord({
        student: ann,
        behavior: [roaming, shouting],
        date: '2026-11-09',
        time: '09:10',
        antecedents: [transition],
      }),
    ]
    const [one] = episodesOf(records, episodes(30))
    expect(one?.behaviorIds).toEqual([shouting.id, roaming.id])
    expect(one?.antecedentIds).toEqual([transition.id])
    expect(one?.consequenceIds).toEqual([reminder.id])
  })

  it('gives one unit per record when counting them on their own', () => {
    const { b, ann, shouting } = setup()
    const records = ['09:00', '09:01', '09:02'].map((time) =>
      b.behaviorRecord({ student: ann, behavior: shouting, date: '2026-11-04', time }),
    )
    expect(episodesOf(records, { kind: 'isolated' })).toHaveLength(3)
  })
})
