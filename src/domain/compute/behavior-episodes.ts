import { type CalendarDate, compareCalendarDates, minutesOf } from '../dates'
import type { AntecedentId, BehaviorId, ConsequenceId, StudentId } from '../ids'
import type { BehaviorRecord } from '../schema'

import { compareBehaviorRecords } from './behavior-order'

// How the behavior charts count what happened.
//
// Isolated counts every record on its own, so four records minutes apart are four. Episodes
// joins a child's records on one day when each starts within gapMinutes of the episode so
// far ending, so the same four may be one.
export type BehaviorCounting =
  { readonly kind: 'isolated' } | { readonly kind: 'episodes'; readonly gapMinutes: number }

export const isolated: BehaviorCounting = { kind: 'isolated' }

// The gap a teacher starts from when they first switch to episodes.
export const DEFAULT_GAP_MINUTES = 30
// The widest gap the setting accepts. Past a whole morning, an episode stops meaning one
// thing that happened.
export const MAX_GAP_MINUTES = 240

// One or more records of one child on one day, counted as one thing that happened.
//
// start and end are minutes since midnight. A record ends at its start plus the minutes it
// lasted, or at its start when it was not timed. An untimed record has neither and is always
// an episode of its own: with no clock reading it cannot be placed near anything.
//
// The three id lists hold every name on any of the records, each once, in the order the
// records first name them.
export type BehaviorEpisode = {
  readonly studentId: StudentId
  readonly date: CalendarDate
  readonly start: number | null
  readonly end: number | null
  readonly records: readonly [BehaviorRecord, ...BehaviorRecord[]]
  readonly behaviorIds: readonly BehaviorId[]
  readonly antecedentIds: readonly AntecedentId[]
  readonly consequenceIds: readonly ConsequenceId[]
}

function startOf(record: BehaviorRecord): number | null {
  return record.timeOfDay === undefined ? null : minutesOf(record.timeOfDay)
}

function endOf(record: BehaviorRecord): number | null {
  const start = startOf(record)
  return start === null ? null : start + (record.minutes ?? 0)
}

function union<T>(lists: readonly (readonly T[] | undefined)[]): T[] {
  const seen: T[] = []
  for (const list of lists) for (const item of list ?? []) if (!seen.includes(item)) seen.push(item)
  return seen
}

function episodeOf(records: readonly [BehaviorRecord, ...BehaviorRecord[]]): BehaviorEpisode {
  const first = records[0]
  const ends = records.map(endOf).filter((e): e is number => e !== null)
  return {
    studentId: first.studentId,
    date: first.date,
    start: startOf(first),
    end: ends.length === 0 ? null : Math.max(...ends),
    records,
    behaviorIds: union(records.map((r) => r.behaviorIds)),
    antecedentIds: union(records.map((r) => r.antecedentIds)),
    consequenceIds: union(records.map((r) => r.consequenceIds)),
  }
}

// The records as the units the charts count, in the order they happened.
//
// Isolated gives one episode per record, so whatever reads the result reads it one way
// whichever counting is chosen.
export function episodesOf(
  records: readonly BehaviorRecord[],
  counting: BehaviorCounting,
): BehaviorEpisode[] {
  const ordered = [...records].sort(compareBehaviorRecords)
  if (counting.kind === 'isolated') return ordered.map((r) => episodeOf([r]))

  const byChildDay = new Map<string, BehaviorRecord[]>()
  for (const record of ordered) {
    const key = `${record.studentId} ${record.date}`
    const list = byChildDay.get(key) ?? []
    list.push(record)
    byChildDay.set(key, list)
  }

  const episodes: BehaviorEpisode[] = []
  for (const day of byChildDay.values()) {
    // compareBehaviorRecords puts the untimed records after the timed ones, so a run of
    // timed records is walked in clock order and the untimed ones stand alone after it.
    let current: [BehaviorRecord, ...BehaviorRecord[]] | null = null
    let currentEnd = 0
    for (const record of day) {
      const start = startOf(record)
      const end = endOf(record)
      if (start === null || end === null) {
        if (current !== null) episodes.push(episodeOf(current))
        current = null
        episodes.push(episodeOf([record]))
        continue
      }
      if (current !== null && start - currentEnd <= counting.gapMinutes) {
        current.push(record)
        currentEnd = Math.max(currentEnd, end)
      } else {
        if (current !== null) episodes.push(episodeOf(current))
        current = [record]
        currentEnd = end
      }
    }
    if (current !== null) episodes.push(episodeOf(current))
  }

  return episodes.sort(
    (a, b) =>
      compareCalendarDates(a.date, b.date) || compareBehaviorRecords(a.records[0], b.records[0]),
  )
}
