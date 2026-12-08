import {
  type MinutesByTopic,
  type MissedTopic,
  type ScheduledDay,
  type ServiceWeek,
  minutesByTopic,
  minutesMissed,
  missedWithClass,
  ownBlockMinutes,
  requiredMinutes,
  scheduleForDay,
  serviceWeeks,
  rotationFor,
} from '@/domain/compute'
import { type CalendarDate, shiftDays, weekdaysBetween } from '@/domain/dates'
import type { SectionId, AdultId, PulloutId, StudentId, SubjectId } from '@/domain/ids'
import type { Adult, Gradebook, Pullout, Rotation } from '@/domain/schema'

import { memoizeByGradebook } from './memo'

// What the Schedule tab reads, memoized by gradebook version.
//
// Every one of these is a thin wrapper over src/domain/compute/schedule, which holds the
// rules. What the store adds is the cache: a week view asks for five days and each day
// walks every block in the class, so an un-memoized read would redo that on every
// keystroke elsewhere in the app.

// The teacher's other classes are passed as a key rather than a list, because the memo
// compares its arguments: a fresh array every render would miss the cache every time. The
// caller joins the ids it already holds, which is one string and cheap to compare.
export const selectScheduleForDay = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, date: CalendarDate, alsoKey: string): ScheduledDay =>
    scheduleForDay(gb, sectionId, date, sectionsIn(alsoKey)),
)

// One week, Monday to Friday, as five resolved days.
//
// Built on the same function the day view reads rather than a resolver of its own, which is
// the whole reason scheduleForDay exists: a week that worked out its own blocks would be a
// second place for the override rules to live and a second place for them to be wrong.
export const selectScheduleForWeek = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    weekStart: CalendarDate,
    alsoKey: string,
  ): readonly ScheduledDay[] => {
    const also = sectionsIn(alsoKey)
    return weekdaysBetween(weekStart, endOfWeek(weekStart)).map((date) =>
      scheduleForDay(gb, sectionId, date, also),
    )
  },
)

// The other classes a view asked for, back out of the key it passed.
//
// The key is what the memo compares, and this turns it into the list the resolver wants.
// Joining and splitting rather than passing the array is the smaller of two evils: the
// alternative is a memo that never hits, which on this tab means every day of the week
// walking every block in five classes on every keystroke elsewhere in the app.
function sectionsIn(key: string): readonly SectionId[] {
  return key === '' ? [] : (key.split(',') as SectionId[])
}

export function alsoKeyFor(ids: readonly SectionId[]): string {
  return [...ids].sort().join(',')
}

// The class's rotation, if it runs one. Undefined is the ordinary week, and there is no
// longer a list of schedules to show: a block says when it repeats.
export const selectRotation = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): Rotation | undefined => rotationFor(gb, sectionId),
)

// What a student leaves the room for, in the order the teacher arranged.
export const selectPullouts = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): Pullout[] =>
  Object.values(gb.pullouts)
    .filter((s) => s.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// The same list with how many blocks each pullout is on.
//
// The count comes back beside the pullout rather than being asked for per row, the way
// selectBehaviors returns its own: the Setup list shows it in place of a delete control,
// so the two are read in one glance and fetched in one pass.
export const selectPulloutsWithUse = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { pullout: Pullout; used: number }[] => {
    const used = new Map<PulloutId, number>()
    for (const block of Object.values(gb.timeBlocks)) {
      const pulloutId = block.topic.pulloutId
      if (pulloutId === undefined) continue
      used.set(pulloutId, (used.get(pulloutId) ?? 0) + 1)
    }
    return selectPullouts(gb, sectionId).map((pullout) => ({
      pullout,
      used: used.get(pullout.id) ?? 0,
    }))
  },
)

// The class's other adults, in the order the teacher put them in.
export const selectAdults = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): Adult[] =>
  Object.values(gb.adults)
    .filter((a) => a.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// The same list with how many blocks each adult is named on, for the Setup list -- which
// shows the count beside the row the way the activities above do.
//
// Unlike an activity, a count here does not stop the row being removed: the blocks are
// shortened instead. It is shown because a teacher about to take an adult off the list
// should be able to see how much of their week says their name. See removeAdult.
export const selectAdultsWithUse = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { adult: Adult; used: number }[] => {
    const used = new Map<AdultId, number>()
    for (const block of Object.values(gb.timeBlocks)) {
      for (const adultId of block.adultIds) used.set(adultId, (used.get(adultId) ?? 0) + 1)
    }
    return selectAdults(gb, sectionId).map((adult) => ({
      adult,
      used: used.get(adult.id) ?? 0,
    }))
  },
)

// Which children one activity concerns: everybody the timetable names on it, and everybody
// the paperwork gives a figure of their own.
//
// Two lists rather than one, because either alone is wrong. A child on a block and no row is
// getting the service and is read against the class's figure, so they belong in the list a
// teacher types figures into; a child with a row and no block is the entitlement nothing
// else records, and is the shortfall most worth finding.
//
// A block for the whole class does not put the whole roster in here. An assembly or a lunch
// concerns everybody, and twenty-four rows to type minutes into is not a list anybody reads
// -- the class-wide figure is the right tool for those, and the picker still offers any
// child who needs one of their own.
// True against a child the timetable names, false against one who is here only because
// somebody wrote down what they are owed -- which is the difference a screen says out loud,
// because a requirement with nothing scheduled against it is the shortfall worth finding.
export const selectStudentsOnActivity = memoizeByGradebook(
  (gb: Gradebook, pulloutId: PulloutId): ReadonlyMap<StudentId, boolean> => {
    const on = new Map<StudentId, boolean>()
    for (const row of Object.values(gb.serviceMinutes)) {
      if (row.pulloutId === pulloutId) on.set(row.studentId, false)
    }
    for (const block of Object.values(gb.timeBlocks)) {
      if (block.topic.pulloutId !== pulloutId) continue
      if (block.audience.kind !== 'theseStudents') continue
      for (const id of block.audience.studentIds) on.set(id, true)
    }
    return on
  },
)

// Who has a figure of their own on one activity, and what it is.
//
// Off the rows rather than the roster, so a child who has left the class but still holds a
// requirement is visible rather than silently ignored -- the row cascades when the child
// goes, so one that is still here belongs to somebody who is.
export const selectServiceMinutesFor = memoizeByGradebook(
  (gb: Gradebook, pulloutId: PulloutId): ReadonlyMap<StudentId, number> =>
    new Map(
      Object.values(gb.serviceMinutes)
        .filter((m) => m.pulloutId === pulloutId)
        .map((m) => [m.studentId, m.minutesPerWeek]),
    ),
)

// What one child is owed of one activity each week, their own figure or the class's.
export const selectRequiredMinutes = memoizeByGradebook(
  (gb: Gradebook, pulloutId: PulloutId, studentId: StudentId): number | undefined =>
    requiredMinutes(gb, pulloutId, studentId),
)

export const selectMinutesMissed = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    weekStart: CalendarDate,
  ): ReadonlyMap<StudentId, ReadonlyMap<SubjectId, number>> =>
    minutesMissed(gb, sectionId, weekdaysBetween(weekStart, endOfWeek(weekStart))),
)

// The Sunday that ends the week a Monday starts, which weekdaysBetween then trims to the
// five school days between them.
const endOfWeek = (weekStart: CalendarDate): CalendarDate => shiftDays(weekStart, 6)

// The three totals, over whatever stretch of calendar a screen is narrowed to.
//
// The dates are two strings rather than the array the rules want, and derived in here. The
// memo compares its arguments with JSON.stringify, so a caller that built the array would
// hand over a fresh one on every render and miss the cache every time -- the same reason
// selectMinutesMissed above takes a Monday rather than five dates, and the same reason the
// other classes on a week are passed as alsoKey.
//
// A range can be long: a grading period is around forty-five school days and a year is nearer
// two hundred, each resolved by scheduleForDay. That first pass is real work, which is why
// these are memoized at all -- and scheduleForDay is itself memoized per date underneath, so
// the week view and these share the answers for the days they have in common.
export const selectMinutesByTopic = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, start: CalendarDate, end: CalendarDate): MinutesByTopic =>
    minutesByTopic(gb, sectionId, weekdaysBetween(start, end)),
)

// Minutes out of class, week by week, which is the shape a weekly requirement is read in.
//
// Not a range total. A term's minutes divided by its school days and multiplied back up to
// five reported a minute-a-week shortfall that was really one public holiday, on a screen
// whose whole purpose is to be trusted in a meeting. The weeks come back whole so the view
// can judge the ones that could have delivered a week's service and name the rest.
export const selectServiceWeeks = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): ReadonlyMap<StudentId, ReadonlyMap<PulloutId, readonly ServiceWeek[]>> =>
    serviceWeeks(gb, sectionId, weekdaysBetween(start, end)),
)

export const selectMinutesMissedOver = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): ReadonlyMap<StudentId, ReadonlyMap<SubjectId, number>> =>
    minutesMissed(gb, sectionId, weekdaysBetween(start, end)),
)

// How long each child has on each block of their own, which a behavior during one is read
// against.
export const selectOwnBlockMinutesOver = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): ReadonlyMap<StudentId, ReadonlyMap<string, number>> =>
    ownBlockMinutes(gb, sectionId, weekdaysBetween(start, end)),
)

// What each child misses of what the class does, by subject and activity, with what had them.
export const selectMissedWithClassOver = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    start: CalendarDate,
    end: CalendarDate,
  ): ReadonlyMap<StudentId, readonly MissedTopic[]> =>
    missedWithClass(gb, sectionId, weekdaysBetween(start, end)),
)
