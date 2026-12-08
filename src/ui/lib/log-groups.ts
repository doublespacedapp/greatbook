import { common } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { LogSort } from '@/store'

import type { SortOption } from '../components/sort-select'

// The three ways a log can be ordered, offered the same way by both logs.
export const logSortOptions: readonly SortOption<LogSort>[] = [
  { value: 'newest', label: common.log.newest },
  { value: 'oldest', label: common.log.oldest },
  { value: 'student', label: common.student },
]

export type LogGroup<T> = { date: string; entries: T[] }

// Runs of entries that share a day, in the order the entries already have.
//
// Runs rather than a bucketing by date, which is the whole point: the selector has already
// put the entries in the order the teacher asked for, and grouping by looking up each date
// in a map would quietly re-order them. Consecutive entries on one day become one group;
// the same day reached again later becomes another.
//
// Only used when the order is a date order. Sorted by child, one heading would sit above
// nearly every row, so the list asks for a single group and each row shows its own date.
export function groupByDay<T extends { record: { date: CalendarDate } }>(
  entries: readonly T[],
  grouped: boolean,
): LogGroup<T>[] {
  if (!grouped) return entries.length === 0 ? [] : [{ date: '', entries: [...entries] }]
  const groups: LogGroup<T>[] = []
  for (const entry of entries) {
    const last = groups[groups.length - 1]
    if (last?.date === entry.record.date) last.entries.push(entry)
    else groups.push({ date: entry.record.date, entries: [entry] })
  }
  return groups
}
