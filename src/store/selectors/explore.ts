import { type CalendarDate, type DateRange } from '@/domain/dates'
import type { BehaviorCounting } from '@/domain/compute'
import { type Dataset, type DatasetId, type ExploreScope, buildDataset } from '@/domain/explore'
import type { SectionId, StudentId } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'

import { memoizeByGradebook } from './memo'

// The viewer's datasets, built once per document and per question asked of it.
//
// Built once, because narrowing and ordering and pivoting are all pure functions over the
// rows: a filter change re-runs those and must not rebuild the facts. The budget in
// docs/architecture.md is fifty milliseconds for a filter change, which is not a budget a
// rebuild of every score in a term fits inside.
//
// The arguments are plain values rather than the range and scope objects, because
// memoizeByGradebook keys on JSON.stringify of them and a fresh object per render would
// miss the cache every time -- the same reason selectMinutesByTopic takes two dates rather
// than a range.
export const selectDataset = memoizeByGradebook(
  (
    gb: Gradebook,
    id: DatasetId,
    sectionId: SectionId,
    start: CalendarDate | undefined,
    end: CalendarDate | undefined,
    studentId: StudentId | undefined,
    // How the behavior rows are counted; the other datasets ignore it.
    behaviorCounting?: BehaviorCounting,
  ): Dataset => {
    // Assembled rather than written with both keys, because an absent bound is a key the
    // range does not carry and not a key carrying undefined.
    const range: DateRange = {
      ...(start === undefined ? {} : { start }),
      ...(end === undefined ? {} : { end }),
    }
    const scope: ExploreScope =
      studentId === undefined ? { kind: 'class' } : { kind: 'student', studentId }
    return buildDataset(gb, id, { sectionId, range, scope, behaviorCounting })
  },
)
