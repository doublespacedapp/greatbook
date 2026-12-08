import { type DateRange, inRange, minutesOf } from '../dates'
import type { SectionId, StudentId } from '../ids'
import type { Gradebook } from '../schema'
import { type BehaviorTrendsFilter, answersTo, behaviorRecordsForSection } from './behaviors'
import {
  type Interval,
  type ScheduledBlock,
  type TopicMinutes,
  clip,
  ownBlocksFor,
  scheduleForDay,
  subtract,
  topicKey,
} from './schedule'

// What interfering behavior costs in teaching.
//
// The schedule already answers "what does this child miss by being out of the room" by
// overlapping the blocks they are away for with the blocks the class was taught. This is
// the same question asked of the behavior log: a record that says calling out lasted six
// minutes at twenty past ten is six minutes of whatever the class was doing at twenty past
// ten, and the timetable says what that was. Nothing here is recorded twice -- the time
// and the length are the two optional fields a record already carries.
//
// Only the records that carry both. A record with a length and no time cannot be placed
// against the day, so its minutes are reported apart rather than guessed at or dropped;
// a record with a time and no length was not timed, and says nothing about minutes. The
// counts come back with the figures so a screen can say how much of the log the figure
// is built from, because "what Maya misses" worked out from three records of eleven is a
// different answer from one worked out from all of them.
//
// Interfering behaviors only, whatever the caller's other narrowings. A record naming a
// desired behavior alongside an interfering one is counted, because the minutes were
// lost either way; a record naming only desired behaviors is not a record of anything
// missed. The kind is therefore not a field of the filter here.
//
// Same file as nothing that grades. This reads the log and the timetable and is read by
// the trends tab; course-grade.ts, standard-rollup.ts and report-card.ts do not reach it.

export type TeachingMissedFilter = Omit<BehaviorTrendsFilter, 'kinds'>

// Minutes one child lost of one thing. Either what the class was doing, as the subject and
// activity that block named, or a block of the child's own -- speech, a group on the rug --
// which then says so: `own` carries the block's topicKey and what it is called, and the
// two ids are that block's.
export type BehaviorMinutes = TopicMinutes & {
  readonly own?: { readonly key: string; readonly title: string }
}

export type TeachingMissed = {
  // Minutes of each subject and activity each child lost, from the records that could be
  // placed.
  readonly byStudent: ReadonlyMap<StudentId, readonly BehaviorMinutes[]>
  // Interfering records in the range and the narrowing, placed or not.
  readonly records: number
  // How many of those had both a time and a length, and so are in the figures above.
  readonly placed: number
  // Minutes from records with a length and no time of day. Lost, but to nothing the
  // timetable can name.
  readonly unplaced: number
}

export function teachingMissedToBehaviors(
  gb: Gradebook,
  sectionId: SectionId,
  range: DateRange,
  filter: TeachingMissedFilter,
): TeachingMissed {
  const pairs = new Map<StudentId, Map<string, BehaviorMinutes>>()
  let records = 0
  let placed = 0
  let unplaced = 0

  for (const record of behaviorRecordsForSection(gb, sectionId)) {
    if (!inRange(range, record.date)) continue
    if (filter.studentId !== undefined && record.studentId !== filter.studentId) continue
    if (!answersTo(filter.behaviorIds, record.behaviorIds)) continue
    if (!answersTo(filter.antecedentIds, record.antecedentIds ?? [])) continue
    if (!record.behaviorIds.some((id) => gb.behaviors[id]?.kind === 'interfering')) continue
    records += 1

    if (record.minutes === undefined) continue
    if (record.timeOfDay === undefined) {
      unplaced += record.minutes
      continue
    }
    placed += 1

    const from = minutesOf(record.timeOfDay)
    const during: Interval = { from, to: from + record.minutes }
    const day = scheduleForDay(gb, sectionId, record.date)
    const forStudent = pairs.get(record.studentId) ?? new Map<string, BehaviorMinutes>()
    const add = (key: string, row: Omit<BehaviorMinutes, 'minutes'>, minutes: number) => {
      if (minutes <= 0) return
      pairs.set(record.studentId, forStudent)
      forStudent.set(key, { ...row, minutes: (forStudent.get(key)?.minutes ?? 0) + minutes })
    }

    // First the blocks that are this child's own: speech down the hall, a reading group on
    // the rug. A behavior during one of them cost the child that block, which is the
    // teaching they were getting at that minute, and not the lesson the rest of the class
    // was having. So those minutes are a row under the child's own block, whether it took
    // them out of the room or kept them in it.
    //
    // Each minute once: a child on two blocks at the same time gives the minutes they share
    // to the one that starts first, the way takenFrom does.
    const own: Interval[] = []
    for (const by of ownBlocksFor(day, record.studentId)) {
      const within = clip(during, spanOf(by))
      if (within === undefined) continue
      const key = topicKey(by.topic)
      add(
        `own|${key}`,
        {
          subjectId: by.topic.subjectId,
          pulloutId: by.topic.pulloutId,
          own: { key, title: by.title },
        },
        lengthOf(subtract([within], own)),
      )
      own.push(within)
    }

    // Then what the class was doing, for the minutes the child was with it.
    for (const block of day.classBlocks) {
      if (block.place !== 'here') continue
      const within = clip(during, spanOf(block))
      if (within === undefined) continue
      // The pair the block names, the way minutesByTopic and missedWithClass cut it, so a
      // row here reads against the same row there. A block naming neither is kept under
      // both absent.
      const { subjectId, pulloutId } = block.topic
      add(
        `${subjectId ?? ''}|${pulloutId ?? ''}`,
        { subjectId, pulloutId },
        lengthOf(subtract([within], own)),
      )
    }
  }

  const byStudent = new Map(
    [...pairs].map(([studentId, forStudent]) => [studentId, [...forStudent.values()]]),
  )
  return { byStudent, records, placed, unplaced }
}

const lengthOf = (spans: readonly Interval[]): number =>
  spans.reduce((sum, span) => sum + span.to - span.from, 0)

function spanOf(block: ScheduledBlock): Interval {
  return { from: minutesOf(block.start), to: minutesOf(block.end) }
}
