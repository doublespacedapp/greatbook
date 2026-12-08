import { compareCalendarDates } from '../dates'
import type { BehaviorRecord } from '../schema'

// A day in the order it happened: by the clock where there is one, then by the order the
// records were written.
//
// Records with no time sort after the timed ones rather than among them. "Sometime today"
// cannot honestly be placed between half past nine and ten, and guessing would put a
// teacher's afternoon note in the middle of their morning.
export function compareBehaviorRecords(a: BehaviorRecord, b: BehaviorRecord): number {
  const byDate = compareCalendarDates(a.date, b.date)
  if (byDate !== 0) return byDate
  if (a.timeOfDay !== b.timeOfDay) {
    if (a.timeOfDay === undefined) return 1
    if (b.timeOfDay === undefined) return -1
    return a.timeOfDay < b.timeOfDay ? -1 : 1
  }
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}
