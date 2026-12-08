import {
  type BlockTopicHere,
  blockGroup,
  blockTopicFor,
  pruneLoneGroups,
  rotationGroup,
  rotationLike,
  sameName,
} from '@/domain/copies'
import { meetingsFrom } from '@/domain/compute/schedule'
import {
  type CalendarDate,
  type Instant,
  type TimeOfDay,
  shiftDays,
  weekdayOf,
} from '@/domain/dates'
import {
  type SectionId,
  type AdultId,
  type PulloutId,
  type StudentId,
  type SubjectId,
  type TimeBlockId,
  type RotationId,
  type DayPlanKey,
  dayPlanKey,
  newId,
  serviceMinutesKey,
} from '@/domain/ids'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import type {
  Adult,
  BlockAudience,
  TimeBlock,
  BlockWhen,
  BlockPlace,
  BlockPlanner,
  BlockTeacher,
  BlockTopic,
  DayPlan,
  Pullout,
  Rotation,
} from '@/domain/schema'

import { carryPlans, dropPlansForBlock, dropPlansForSection } from './plan'
import { type Draft, touch } from './shared'

// Building a class's week, and taking it apart when the thing it was about goes.
//
// The removals come first in this file because the rest of the app needs them whether or
// not the tab exists: a class, a subject or a student going has to reach into the week.

export type NewBlock = {
  sectionId: SectionId
  when: BlockWhen
  start: TimeOfDay
  end: TimeOfDay
  topic: BlockTopic
  audience?: BlockAudience
  place?: BlockPlace
  teacher?: BlockTeacher
  planner?: BlockPlanner
  adultIds?: readonly AdultId[]
  note?: string
}

// One block.
//
// One where there used to be one per day, because a block that repeats on Monday,
// Wednesday and Friday is now one row that says so. Returns its id so the panel can
// select what it just made.
export function addBlock(gb: Draft, input: NewBlock, at: Instant): TimeBlockId {
  const id = newId.timeBlock()
  gb.timeBlocks[id] = {
    id,
    sectionId: input.sectionId,
    when: input.when,
    start: input.start,
    end: input.end,
    topic: input.topic,
    audience: input.audience ?? { kind: 'wholeClass' },
    place: input.place ?? 'here',
    teacher: input.teacher ?? 'withThem',
    // Written only when it is out. In is what a block with no field means, so a block that
    // was never taken out has no field to differ over between two computers.
    ...(input.planner === 'leaveOut' ? { planner: 'leaveOut' as const } : {}),
    adultIds: [...(input.adultIds ?? [])],
    ...(input.note === undefined || input.note === '' ? {} : { note: input.note }),
  }
  touch(gb, at)
  return id
}

// The same block in several classes: lunch, homeroom, a duty, a period every class shares.
//
// One row per class, joined by a copy group, with each class's row naming that class's own
// subject or pullout -- resolved by name, the way a quiz set in three periods is. A class
// that has nothing by that name is skipped here and said to be unavailable in the panel,
// rather than being given a block pointing at another class's subject.
//
// Returns the row for the class the teacher is in, because that is the one the panel selects.
export function addBlockToClasses(
  gb: Draft,
  input: NewBlock,
  alsoSections: readonly SectionId[],
  at: Instant,
): TimeBlockId {
  const mine = addBlock(gb, input, at)
  const others = alsoSections.filter((id) => id !== input.sectionId)
  if (others.length === 0) return mine

  const group = newId.copyGroup()
  const here = gb.timeBlocks[mine]
  if (here !== undefined) here.copyGroupId = group
  for (const sectionId of others) {
    const topic = blockTopicFor(gb, sectionId, input.topic)
    if (!topic.ok) continue
    const theirs = topicHere(gb, sectionId, topic.value, at)
    if (theirs === undefined) continue
    const id = addBlock(gb, { ...input, sectionId, topic: theirs }, at)
    const row = gb.timeBlocks[id]
    if (row !== undefined) row.copyGroupId = group
  }
  pruneLoneGroups(gb.timeBlocks)
  return mine
}

// The destination's own version of a topic, with any activity it was missing created there.
//
// The reading half of this is blockTopicFor, which cannot write and so only says which
// activity is wanted; this is the writing half. A close name in the destination is merged
// onto rather than duplicated -- see addPullout -- so a class that already has "Resource
// room" does not gain a second row for "Resource Room".
//
// The two rows are joined by a copy group, so renaming the activity later renames it in both.
// The required minutes are deliberately not carried across: a number of minutes a week is
// what one class has undertaken to provide, and copying it would put a commitment in another
// class's shortfall report that nobody made there.
function topicHere(
  gb: Draft,
  sectionId: SectionId,
  wanted: BlockTopicHere,
  at: Instant,
): BlockTopic | undefined {
  if (wanted.fromActivity === undefined) return wanted.topic
  const source = gb.pullouts[wanted.fromActivity]
  if (source === undefined) return wanted.topic
  const made = addPullout(gb, sectionId, source.name, at)
  if (made === undefined) return undefined
  const group = source.copyGroupId ?? newId.copyGroup()
  const from = gb.pullouts[wanted.fromActivity]
  if (from !== undefined) from.copyGroupId = group
  const to = gb.pullouts[made]
  if (to !== undefined) to.copyGroupId = group
  pruneLoneGroups(gb.pullouts)
  return { ...wanted.topic, pulloutId: made }
}

// Which classes keep this block, changed after the fact: ticking a class adds its copy,
// unticking one takes that class's row away.
//
// The whole group is rewritten rather than the difference applied, because the group is
// what the teacher is looking at in the picker and a block is cheap to write.
export function setBlockClasses(
  gb: Draft,
  blockId: TimeBlockId,
  sectionIds: readonly SectionId[],
  at: Instant,
): void {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return
  const kept = new Set(sectionIds)
  kept.add(block.sectionId)

  for (const row of blockGroup(gb, block)) {
    if (row.id === block.id || kept.has(row.sectionId)) continue
    // That class's copy of the block goes, and so does what it had planned on it. This is
    // the one removal that takes a row out of a class the teacher is not looking at, and
    // a plan left behind would name a block the document no longer has.
    dropPlansForBlock(gb, row.id)
    delete gb.timeBlocks[row.id]
  }
  const have = new Set(blockGroup(gb, gb.timeBlocks[blockId] ?? block).map((r) => r.sectionId))
  const group = block.copyGroupId ?? newId.copyGroup()
  if (kept.size > 1) {
    const here = gb.timeBlocks[blockId]
    if (here !== undefined) here.copyGroupId = group
  }
  for (const sectionId of kept) {
    if (have.has(sectionId)) continue
    const topic = blockTopicFor(gb, sectionId, block.topic)
    if (!topic.ok) continue
    const theirs = topicHere(gb, sectionId, topic.value, at)
    if (theirs === undefined) continue
    const id = addBlock(
      gb,
      {
        sectionId,
        when: block.when,
        start: block.start,
        end: block.end,
        topic: theirs,
        place: block.place,
        // Where the teacher is travels with the copy; the adults do not, because the list
        // they are named from is this class's own. See oneBlock.
        teacher: block.teacher,
        // And whether it is planned, which is the teacher's call about the block, not the
        // class's: recess needs no plan in any of them.
        ...(block.planner === undefined ? {} : { planner: block.planner }),
        ...(block.note === undefined ? {} : { note: block.note }),
      },
      at,
    )
    const row = gb.timeBlocks[id]
    if (row !== undefined) row.copyGroupId = group
  }
  pruneLoneGroups(gb.timeBlocks)
  touch(gb, at)
}

// What a teacher can change about a block without it becoming a different block.
//
// `when` is on the list now, and that is the difference recurrence made: changing the days
// a block repeats on used to mean deleting five rows and making three, and is now one
// edit to one row. What is still not on the list is the class, because a block moved into
// another class's week would take that class's subject with it.
export type BlockPatch = {
  start?: TimeOfDay
  end?: TimeOfDay
  topic?: BlockTopic
  audience?: BlockAudience
  place?: BlockPlace
  teacher?: BlockTeacher
  planner?: BlockPlanner
  adultIds?: readonly AdultId[]
  note?: string
  when?: BlockWhen
}

// Both times together, or neither.
//
// The reason is in the schema: a block whose end precedes its start is refused by
// parseGradebook, so a teacher retyping a start time must not pass through a document
// where only one of the two has moved. The panel holds a draft and commits it whole, and
// this signature is what makes that the only way to call it.
// Every class that keeps the block is changed, not just the one in view. A block kept in
// five classes that moved in one of them would be five different blocks wearing one name,
// and nothing on the screen would say which.
//
// The topic is resolved per class, so renaming what the block is about moves each class's
// copy onto its own subject of that name -- and a class that has none keeps the topic it
// had rather than being pointed at another class's row.
export function updateBlock(gb: Draft, blockId: TimeBlockId, patch: BlockPatch, at: Instant): void {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return
  for (const other of blockGroup(gb, block)) {
    if (other.id === blockId) continue
    // Everything but the audience, which names one class's children. See oneBlock.
    const forThem =
      patch.topic === undefined ? undefined : blockTopicFor(gb, other.sectionId, patch.topic)
    oneBlock(gb, other.id, {
      ...(patch.start === undefined ? {} : { start: patch.start }),
      ...(patch.end === undefined ? {} : { end: patch.end }),
      ...(patch.place === undefined ? {} : { place: patch.place }),
      ...(patch.teacher === undefined ? {} : { teacher: patch.teacher }),
      ...(patch.planner === undefined ? {} : { planner: patch.planner }),
      ...(patch.when === undefined ? {} : { when: patch.when }),
      ...(patch.note === undefined ? {} : { note: patch.note }),
      ...(forThem?.ok === true
        ? ((theirs) => (theirs === undefined ? {} : { topic: theirs }))(
            topicHere(gb, other.sectionId, forThem.value, at),
          )
        : {}),
    })
  }
  oneBlock(gb, blockId, patch)
  touch(gb, at)
}

// One row, with no group and no clock: the part of an edit that is the same whichever class
// it lands in.
//
// The audience is deliberately not shared. A block for some students names children on one
// class's roster, which is why such a block is not offered across classes at all.
//
// The adults are not shared either, and for the same reason rather than a weaker one: the
// list is the class's own, so the id on this row means nothing in the next class's week.
// Where the teacher is does travel, because it is a fact about the teacher rather than
// about a class -- a shared lunch duty is a duty in all five of them. So does whether it is
// planned, for the same reason.
function oneBlock(gb: Draft, blockId: TimeBlockId, patch: BlockPatch): void {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return
  if (patch.start !== undefined) block.start = patch.start
  if (patch.end !== undefined) block.end = patch.end
  if (patch.topic !== undefined) block.topic = patch.topic
  if (patch.audience !== undefined) block.audience = patch.audience
  if (patch.place !== undefined) block.place = patch.place
  if (patch.teacher !== undefined) block.teacher = patch.teacher
  // In is stored as no field at all, the shape every block had before the field existed.
  if (patch.planner === 'include') delete block.planner
  if (patch.planner === 'leaveOut') block.planner = 'leaveOut'
  if (patch.adultIds !== undefined) block.adultIds = [...patch.adultIds]
  if (patch.when !== undefined) block.when = patch.when
  if (patch.note !== undefined) {
    if (patch.note === '') delete block.note
    else block.note = patch.note
  }
}

// Taken out of every class that kept it, for the reason an edit reaches all of them: a
// teacher deleting lunch from a shared block means lunch, not lunch in this class only.
// Unticking the other classes first is how one class keeps it -- see setBlockClasses.
export function removeBlock(gb: Draft, blockId: TimeBlockId, at: Instant): void {
  const block = gb.timeBlocks[blockId]
  if (block !== undefined)
    for (const other of blockGroup(gb, block)) {
      dropPlansForBlock(gb, other.id)
      delete gb.timeBlocks[other.id]
    }
  // What each class had planned for it goes with it, in every class that kept it: a plan
  // is one meeting of one block, and with the block gone there is no meeting for it to be
  // about.
  dropPlansForBlock(gb, blockId)
  delete gb.timeBlocks[blockId]
  pruneLoneGroups(gb.timeBlocks)
  touch(gb, at)
}

// The three things "remove this one" can mean for a repeating block, which is the choice
// every calendar app puts to the teacher and which must not be guessed at.
//
// A biweekly band lesson canceled on one date is the case that shows why: skipping it
// leaves the next one where it was, and shifting the rhythm moves every one after it. A
// wrong guess costs a term of lessons in the wrong week.
// How far a split carries the plans written on a block.
//
// Past the end of any school year for a block that meets every day, so the bound is never
// what stops an honest carry -- it is there so that a damaged document cannot make the walk
// run forever. See nextMeetingAfter, which bounds itself for the same reason.
const PLANS_CARRIED = 400

export type OneOccurrence = 'skipIt' | 'moveTheRest' | 'endItHere'

// Drop one date out of a repeating block, or stop the block at it.
//
// skipIt      the date goes on `except`; everything after it is unchanged.
// endItHere   the block stops the day before, so the history either side stays true.
// moveTheRest the block stops the day before and a copy starts a week later, carrying its
//             own rhythm. Two rows rather than a moved anchor, because one anchor would
//             have flipped the parity of every occurrence already past -- the same way a
//             six-day cycle used to drift on a field trip.
export function dropOccurrence(
  gb: Draft,
  blockId: TimeBlockId,
  date: CalendarDate,
  how: OneOccurrence,
  at: Instant,
): TimeBlockId | undefined {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return undefined

  if (how === 'skipIt') {
    // A block that happens once and is skipped on the one day it happens is removed, not
    // excepted. Excepted it would be a row that falls on no date at all: drawn nowhere,
    // reachable from nothing, and counted in nothing.
    //
    // Unreachable while the only way here was the editor, which offers the four answers
    // only to a block that repeats and a plain Delete to one that does not. Taking several
    // blocks off at once is what makes it reachable: one answer covers a sweep that may
    // hold both kinds, and the one-off in it has to mean the obvious thing.
    if (block.when.repeats.kind === 'once') {
      // The row goes, so its plan goes with it: unlike the excepting below, there is no
      // date left for the plan to be about and putting it back is not on offer.
      dropPlansForBlock(gb, blockId)
      delete gb.timeBlocks[blockId]
      touch(gb, at)
      return undefined
    }
    if (!block.when.except.includes(date)) block.when.except.push(date)
    touch(gb, at)
    return undefined
  }

  // The dates this block still had, read before the window is closed on it: once `until`
  // is set the resolver stops answering for them, and these are the meetings whose plans
  // are moving. Only for the split -- ending a block here leaves its later plans where they
  // are, so that putting the end date back brings them with it.
  const carrying =
    how === 'moveTheRest'
      ? meetingsFrom(gb, block.sectionId, blockId, shiftDays(date, -1), PLANS_CARRIED)
      : []

  const dayBefore = shiftDays(date, -1)
  // A block asked to end before it began is removed instead. Otherwise the row would be a
  // window holding nothing, drawn nowhere and impossible to find again.
  if (dayBefore < block.when.from) {
    delete gb.timeBlocks[blockId]
    if (how === 'endItHere') {
      // The row is gone rather than shortened, so its plans have no block to belong to.
      // Ending a block that still has a window leaves them where they are on purpose --
      // putting the end date back brings them with it -- but there is no row to put back.
      dropPlansForBlock(gb, blockId)
      touch(gb, at)
      return undefined
    }
  } else {
    block.when.until = dayBefore
  }
  if (how === 'endItHere') {
    touch(gb, at)
    return undefined
  }

  const id = newId.timeBlock()
  const from = shiftDays(date, 7)
  gb.timeBlocks[id] = {
    ...block,
    id,
    when: { repeats: block.when.repeats, from, except: [] },
  }
  // What was planned for each meeting goes to the meeting that replaced it: the lesson
  // written for the first one happens at the first one of the moved block, and so on down.
  // Without this the whole term's writing stayed on a row that had just been told to stop.
  carryPlans(
    gb,
    blockId,
    id,
    zipDates(carrying, meetingsFrom(gb, block.sectionId, id, shiftDays(from, -1), PLANS_CARRIED)),
    at,
  )
  // Whatever the carry did not reach, when the old row was removed rather than shortened.
  // The carry pairs the meetings it could work out; a plan on a date outside that list
  // would be left naming a block that is no longer in the document.
  if (gb.timeBlocks[blockId] === undefined) dropPlansForBlock(gb, blockId)
  touch(gb, at)
  return id
}

// Two runs of dates paired off in order, as far as the shorter one goes.
const zipDates = (
  was: readonly CalendarDate[],
  now: readonly CalendarDate[],
): (readonly [CalendarDate, CalendarDate])[] =>
  was.flatMap((from, i) => {
    const to = now[i]
    return to === undefined ? [] : [[from, to] as const]
  })

// Which occurrences of a repeating block an edit reaches.
//
// Three, against the delete popover's four, and the missing one is deliberate. Deleting
// offers "move this and the rest on a week", which is the snow day: this Tuesday does not
// happen and the term slides. Attached to an edit it means "this Tuesday does not happen,
// and from next Tuesday the block is half an hour longer" -- which is two answers welded
// together and no answer to the question a teacher just asked by dragging an edge. It was
// offered for a while because the edit menu was built as a copy of the delete menu, and a
// teacher asked what moving a block by a week had to do with changing its time.
//
// The other three line up with delete's, which is the part worth keeping: a teacher who has
// learned that taking a block off asks which ones should not find that changing one does not.
//
// justThisOne    the date goes on `except`, and a one-off carrying the edit takes its place.
// thisWeekdayOnward  the same split, and then the weekday's own row is split at the date,
//                  so the weekday's past occurrences keep what they had.
// thisWeekday    the date's weekday comes off the block's days, and a copy that repeats on
//                  that weekday alone carries the edit. See splitWeekday.
// thisAndTheRest the block stops the day before and a copy carrying the edit starts on the
//                  date, so every occurrence already past keeps the roster it had.
// everyOne       the row itself is edited, which is what saving has always done.
export type WhichOnes =
  'justThisOne' | 'thisWeekdayOnward' | 'thisWeekday' | 'thisAndTheRest' | 'everyOne'

// Whether a block has a weekday that can be given a row of its own.
//
// Weekly blocks on more than one day. A block on one day already is "every Tuesday", a
// monthly block names a place in the month rather than a day of the week, and a cycle day
// is already a row each.
export function canSplitWeekday(block: TimeBlock): boolean {
  const { repeats } = block.when
  return repeats.kind === 'weekdays' && repeats.unit === 'weeks' && repeats.days.length > 1
}

// One weekday of a repeating block onto a row of its own, carrying an edit.
//
// A block on Monday to Friday whose Tuesdays run half an hour longer becomes two rows: the
// block on its other four days, and a Tuesday block with the new hours. The whole series is
// split rather than the part from the date on, which keeps it to two rows where a dated
// split would need three; a teacher who means "from now on" answers "all following" first.
//
// The new row keeps the block's own `from`, because an every-other-week block counts its
// turns from the week `from` is in and a later start would move every turn.
//
// Returns the row the edit landed on.
function splitWeekday(
  gb: Draft,
  block: TimeBlock,
  date: CalendarDate,
  patch: BlockPatch,
  at: Instant,
): TimeBlockId {
  const { repeats } = block.when
  const weekday = weekdayOf(date)
  // Nothing to split off: the edit is to the row, which is what it would have been.
  if (!canSplitWeekday(block) || repeats.kind !== 'weekdays' || !repeats.days.includes(weekday)) {
    updateBlock(gb, block.id, patch, at)
    return block.id
  }

  const onIt = (on: CalendarDate) => weekdayOf(on) === weekday
  const id = newId.timeBlock()
  const copy: TimeBlock = {
    ...block,
    id,
    when: {
      repeats: { ...repeats, days: [weekday] },
      from: block.when.from,
      // The cancellations on this weekday go with it, and the rest stay: each is a date
      // one of the two rows no longer reaches.
      except: block.when.except.filter(onIt),
      ...(block.when.until === undefined ? {} : { until: block.when.until }),
    },
  }
  // Out of its copy group, for the reason editOccurrence gives: one class's Tuesday going
  // its own way is the opposite of these classes keeping the same block.
  delete copy.copyGroupId
  gb.timeBlocks[id] = copy
  oneBlock(gb, id, patch)

  block.when.repeats = { ...repeats, days: repeats.days.filter((day) => day !== weekday) }
  block.when.except = block.when.except.filter((off) => !onIt(off))

  // Every plan written on that weekday follows it, read off the plans themselves rather
  // than off the dates the new row meets: a plan on a date that was skipped still belongs
  // to the row that now holds the date.
  carryPlans(
    gb,
    block.id,
    id,
    Object.values(gb.lessons)
      .filter((lesson) => lesson.timeBlockId === block.id && onIt(lesson.date))
      .map((lesson) => [lesson.date, lesson.date] as const),
    at,
  )
  touch(gb, at)
  return id
}

// An edit to one occurrence of a repeating block, to it and the ones after it, or to all.
//
// This is what lets a roster differ by date without the schema holding a roster per date:
// a Tuesday whose speech group is one child larger becomes its own row, which is the shape
// the app already uses for every other way one date differs from the rest. See BlockWhen.
//
// Returns the row the edit landed on, which is a new one for three of the four.
export function editOccurrence(
  gb: Draft,
  blockId: TimeBlockId,
  date: CalendarDate,
  how: WhichOnes,
  patch: BlockPatch,
  at: Instant,
): TimeBlockId | undefined {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return undefined
  if (how === 'everyOne') {
    updateBlock(gb, blockId, patch, at)
    return blockId
  }
  if (how === 'thisWeekday') return splitWeekday(gb, block, date, patch, at)
  if (how === 'thisWeekdayOnward') {
    // Two splits, each one the app already makes: the weekday onto a row of its own with
    // nothing changed, and then that row at the date, carrying the edit. A block that
    // meets on this weekday alone has nothing to take off, and is split at the date as it is.
    const weekdayRow = splitWeekday(gb, block, date, {}, at)
    const landed = editOccurrence(gb, weekdayRow, date, 'thisAndTheRest', patch, at)
    // The row in between is removed when it holds no date: a block that starts on a Monday
    // and is changed from its first Tuesday would otherwise leave a Tuesday row that ends
    // before any Tuesday, drawn nowhere and impossible to find again.
    const between = gb.timeBlocks[weekdayRow]
    if (weekdayRow !== blockId && between?.when.until !== undefined) {
      const weekday = weekdayOf(date)
      let first = between.when.from
      while (weekdayOf(first) !== weekday) first = shiftDays(first, 1)
      if (first > between.when.until) {
        dropPlansForBlock(gb, weekdayRow)
        delete gb.timeBlocks[weekdayRow]
      }
    }
    return landed
  }

  // What the new row repeats on, and from when. A one-off for the single date; the block's
  // own rhythm, starting on the date, for the one that carries the rest of the year.
  const when: BlockWhen =
    how === 'justThisOne'
      ? { repeats: { kind: 'once' }, from: date, except: [] }
      : {
          repeats: block.when.repeats,
          from: date,
          // The cancellations still ahead come with it. They are dates this block does not
          // happen on, and a teacher who called off the 9th of October in September did not
          // mean to un-call it by changing the roster in the meantime.
          except: block.when.except.filter((off) => off >= date),
          ...(block.when.until === undefined ? {} : { until: block.when.until }),
        }

  if (how === 'justThisOne') {
    if (!block.when.except.includes(date)) block.when.except.push(date)
  } else {
    const dayBefore = shiftDays(date, -1)
    // A block asked to end before it began is removed instead, the call dropOccurrence
    // makes: the row would otherwise be a window holding nothing, drawn nowhere and
    // impossible to find again.
    if (dayBefore < block.when.from) delete gb.timeBlocks[blockId]
    else {
      block.when.until = dayBefore
      block.when.except = block.when.except.filter((off) => off < date)
    }
  }

  const id = newId.timeBlock()
  const copy: TimeBlock = { ...block, id, when }
  // Out of its copy group, for the reason a landed class's blocks are: the group means
  // these classes keep the same block, and one class's Tuesday going its own way is the
  // opposite of that. The other classes keep the block they had.
  delete copy.copyGroupId
  gb.timeBlocks[id] = copy
  oneBlock(gb, id, patch)
  // The plans follow the row that now holds these dates. Both shapes keep the dates they
  // had -- a one-off sits on the date it replaced, and the copy carrying the rest starts on
  // it -- so each plan moves to the same day on the new block rather than to a new day.
  carryPlans(
    gb,
    blockId,
    id,
    (how === 'justThisOne'
      ? [date]
      : meetingsFrom(gb, block.sectionId, id, shiftDays(date, -1), PLANS_CARRIED)
    ).map((on) => [on, on] as const),
    at,
  )
  // Whatever the carry did not reach, when the old row was removed rather than shortened.
  // The pairing only covers the dates the new row meets, so plans held on an excepted date
  // or beyond the meetings counted here would name a block that is gone.
  if (gb.timeBlocks[blockId] === undefined) dropPlansForBlock(gb, blockId)
  touch(gb, at)
  return id
}

// What a student leaves the room for. Added by name, the way a behavior or a contact
// method is, so the picker in the block panel can make one without a trip to Setup.
// The same reason, on every class's list.
//
// A child in speech is in speech whichever room they are in, and a teacher naming a reason
// while building one class's week should not have to name it again in the other four. Each
// class keeps its own row -- the list is per class, like its categories and its contact
// methods -- and the rows are joined by a copy group, so renaming it later renames it
// everywhere.
//
// A class that already has one by that name keeps the row it has and joins the group with
// it, rather than ending up with two rows a teacher cannot tell apart.
//
// Returns the row for the class asked about first, which is the one the panel selects.
export function addPulloutToClasses(
  gb: Draft,
  sectionIds: readonly SectionId[],
  name: string,
  at: Instant,
): PulloutId | undefined {
  const first = sectionIds[0]
  if (first === undefined) return undefined
  const ids = sectionIds
    .map((sectionId) => addPullout(gb, sectionId, name, at))
    .filter((id) => id !== undefined)
  if (ids.length > 1) {
    const group = newId.copyGroup()
    for (const id of ids) {
      const row = gb.pullouts[id]
      if (row !== undefined) row.copyGroupId = group
    }
  }
  pruneLoneGroups(gb.pullouts)
  return addPullout(gb, first, name, at)
}

export function addPullout(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): PulloutId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  // Merged onto a close name rather than an identical one.
  //
  // It compared lowercased strings, which catches "speech" against "Speech" and nothing else:
  // "Resource Room" and "Resource room " were one row, and "Resource  Room" and "Resource
  // rooms" were two the teacher could not tell apart on the week. The same comparison the
  // rest of copying uses -- case, spaces, punctuation and the plural -- so a list a teacher
  // adds to twice in slightly different words stays one list.
  const already = Object.values(gb.pullouts).find(
    (s) => s.sectionId === sectionId && sameName(s.name, trimmed),
  )
  if (already !== undefined) return already.id
  const id = newId.pullout()
  gb.pullouts[id] = {
    id,
    sectionId,
    name: trimmed,
    sortOrder: nextSortOrderIn(gb.pullouts, sectionId),
    createdAt: at,
  }
  touch(gb, at)
  return id
}

export function updatePullout(
  gb: Draft,
  pulloutId: PulloutId,
  patch: Partial<Omit<Pullout, 'id' | 'sectionId' | 'createdAt'>>,
  at: Instant,
): void {
  const pullout = gb.pullouts[pulloutId]
  if (pullout === undefined) return
  Object.assign(pullout, patch)
  if (patch.minutesPerWeek === undefined && 'minutesPerWeek' in patch) delete pullout.minutesPerWeek
  touch(gb, at)
}

// What one child is owed of one service each week.
//
// Undefined removes the row rather than writing a zero, the way updatePullout clears the
// class-wide figure: nothing required and none required are different answers, and a child
// with no row of their own falls back to the figure on the activity. See requiredMinutes.
//
// No id is minted, because the row is keyed by the pair -- so setting the same child's
// minutes on two computers writes one row, not two the merge would have to choose between.
export function setServiceMinutes(
  gb: Draft,
  pulloutId: PulloutId,
  studentId: StudentId,
  minutesPerWeek: number | undefined,
  at: Instant,
): void {
  if (gb.pullouts[pulloutId] === undefined) return
  const key = serviceMinutesKey(pulloutId, studentId)
  if (minutesPerWeek === undefined) {
    if (gb.serviceMinutes[key] === undefined) return
    delete gb.serviceMinutes[key]
    touch(gb, at)
    return
  }
  if (!Number.isInteger(minutesPerWeek) || minutesPerWeek <= 0) return
  const already = gb.serviceMinutes[key]
  if (already !== undefined) {
    already.minutesPerWeek = minutesPerWeek
    // Both times, and this is the one that matters: the row is keyed by the activity and
    // the child, so a figure set again after the other computer deleted the row has to say
    // when it was set. See ServiceMinutes.updatedAt.
    already.updatedAt = at
  } else
    gb.serviceMinutes[key] = {
      key,
      pulloutId,
      studentId,
      minutesPerWeek,
      createdAt: at,
      updatedAt: at,
    }
  touch(gb, at)
}

// Refused while a block names it, which is what removeContactMethod and removeBehavior
// already do: the block would otherwise be left with no name to draw and no total to
// count towards. The caller says so rather than the pullout disappearing from under a
// week that still uses it.
export function removePullout(gb: Draft, pulloutId: PulloutId, at: Instant): boolean {
  const used = Object.values(gb.timeBlocks).some((b) => b.topic.pulloutId === pulloutId)
  if (used) return false
  if (gb.pullouts[pulloutId] === undefined) return false
  delete gb.pullouts[pulloutId]
  pruneLoneGroups(gb.pullouts)
  touch(gb, at)
  return true
}

export function reorderPullouts(gb: Draft, orderedIds: readonly PulloutId[], at: Instant): void {
  applyOrder(gb.pullouts, orderedIds)
  touch(gb, at)
}

// The other adults a class sees, kept the way its activities are: added by name, merged
// onto a close one, arranged by the teacher, and shareable across their classes.

export function addAdultToClasses(
  gb: Draft,
  sectionIds: readonly SectionId[],
  name: string,
  at: Instant,
): AdultId | undefined {
  const first = sectionIds[0]
  if (first === undefined) return undefined
  const ids = sectionIds
    .map((sectionId) => addAdult(gb, sectionId, name, at))
    .filter((id) => id !== undefined)
  if (ids.length > 1) {
    const group = newId.copyGroup()
    for (const id of ids) {
      const row = gb.adults[id]
      if (row !== undefined) row.copyGroupId = group
    }
  }
  pruneLoneGroups(gb.adults)
  return addAdult(gb, first, name, at)
}

export function addAdult(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): AdultId | undefined {
  const trimmed = name.trim()
  if (trimmed === '') return undefined
  // Merged onto a close name rather than an identical one, the comparison the rest of
  // copying uses -- and it matters more for a person than for an activity: "Mrs Alvarez"
  // and "Mrs. Alvarez" are one adult, and two rows of them would split the week between
  // two people who are the same person.
  const already = Object.values(gb.adults).find(
    (a) => a.sectionId === sectionId && sameName(a.name, trimmed),
  )
  if (already !== undefined) return already.id
  const id = newId.adult()
  gb.adults[id] = {
    id,
    sectionId,
    name: trimmed,
    sortOrder: nextSortOrderIn(gb.adults, sectionId),
    createdAt: at,
  }
  touch(gb, at)
  return id
}

export function updateAdult(
  gb: Draft,
  adultId: AdultId,
  patch: Partial<Omit<Adult, 'id' | 'sectionId' | 'createdAt'>>,
  at: Instant,
): void {
  const adult = gb.adults[adultId]
  if (adult === undefined) return
  Object.assign(adult, patch)
  // Emptied rather than set, the call updatePullout makes about its minutes: a teacher
  // clearing the role box means the adult has no role written down, not that they have one
  // called nothing.
  if (patch.role === undefined && 'role' in patch) delete adult.role
  touch(gb, at)
}

// Struck off the blocks that name them, rather than refused while one does -- which is
// where this parts company with removePullout directly above it.
//
// A block whose activity has gone has no name to draw; a block whose aide has left is the
// same lesson with one fewer name on it. A teacher must not have to visit every Tuesday of
// the year before they can take a departed aide off the list, so the blocks are shortened
// here and the removal goes through. It is the call references.ts makes for a student
// leaving the roster, and this is the action's half of it.
export function removeAdult(gb: Draft, adultId: AdultId, at: Instant): boolean {
  if (gb.adults[adultId] === undefined) return false
  delete gb.adults[adultId]
  for (const block of Object.values(gb.timeBlocks)) {
    if (block.adultIds.includes(adultId)) {
      block.adultIds = block.adultIds.filter((id) => id !== adultId)
    }
  }
  pruneLoneGroups(gb.adults)
  touch(gb, at)
  return true
}

export function reorderAdults(gb: Draft, orderedIds: readonly AdultId[], at: Instant): void {
  applyOrder(gb.adults, orderedIds)
  touch(gb, at)
}

// The rotation a class runs, made on demand.
//
// Made when the teacher first says the class rotates rather than with the class, because
// having none is what an ordinary week is: see Rotation.
export function rotationFor(
  gb: Draft,
  sectionId: SectionId,
  name: string,
  at: Instant,
): RotationId {
  const existing = Object.values(gb.rotations)
    .filter((r) => r.sectionId === sectionId)
    .sort((a, b) => (a.id < b.id ? -1 : 1))[0]
  if (existing !== undefined) return existing.id
  const id = newId.rotation()
  gb.rotations[id] = {
    id,
    sectionId,
    name,
    dayCount: 6,
    dayNames: [],
    anchorDate: todayFor(at),
    anchorDay: 0,
  }
  touch(gb, at)
  return id
}

// Every class that runs the same cycle, not only the one in view.
//
// A rotation is the school's, not the class's: the same A-to-G runs in every room, and a
// teacher who corrects how many days are in it means all of them. The schema said so from
// the first commit -- "this is the school's cycle reaching all five of a teacher's classes
// in one edit" -- and nothing wrote or maintained the group, so the sentence was a promise
// the app did not keep.
export function updateRotation(
  gb: Draft,
  rotationId: RotationId,
  patch: Partial<Pick<Rotation, 'name' | 'dayCount' | 'dayNames' | 'anchorDate' | 'anchorDay'>>,
  at: Instant,
): void {
  const rotation = gb.rotations[rotationId]
  if (rotation === undefined) return
  oneRotation(gb, rotationId, patch)
  // What the other classes take is the shape of the cycle and where it is pinned. The name
  // and the day names stay where they were typed: a class calling its days 1 to 6 is
  // describing the same six steps as a class calling them A to F, which is the whole reason
  // the group matches on how many there are rather than on what they are called.
  //
  // A cycle that has just got shorter takes the extra names off every copy, so no class is
  // left holding a name for a step it no longer has.
  const shape = {
    ...(patch.dayCount === undefined ? {} : { dayCount: patch.dayCount }),
    ...(patch.anchorDate === undefined ? {} : { anchorDate: patch.anchorDate }),
    ...(patch.anchorDay === undefined ? {} : { anchorDay: patch.anchorDay }),
  }
  if (Object.keys(shape).length > 0) {
    for (const row of rotationGroup(gb, rotation)) {
      if (row.id === rotationId) continue
      oneRotation(gb, row.id, {
        ...shape,
        ...(patch.dayCount === undefined
          ? {}
          : { dayNames: row.dayNames.slice(0, patch.dayCount) }),
      })
    }
  }
  touch(gb, at)
}

function oneRotation(
  gb: Draft,
  rotationId: RotationId,
  patch: Partial<Pick<Rotation, 'name' | 'dayCount' | 'dayNames' | 'anchorDate' | 'anchorDay'>>,
): void {
  const rotation = gb.rotations[rotationId]
  if (rotation === undefined) return
  if (patch.name !== undefined) rotation.name = patch.name
  if (patch.dayCount !== undefined) rotation.dayCount = patch.dayCount
  if (patch.dayNames !== undefined) rotation.dayNames = [...patch.dayNames]
  if (patch.anchorDate !== undefined) rotation.anchorDate = patch.anchorDate
  if (patch.anchorDay !== undefined) rotation.anchorDay = patch.anchorDay
}

// Which classes run this cycle.
//
// Joined, never written. A class that runs no cycle, or one of a different length, cannot
// be ticked -- see rotationLike -- because a rotation is something a teacher says about a
// class and not something the app should decide for one. Ticking a class whose cycle
// matches says the two are the same cycle; unticking it says they are not, and leaves that
// class's own rotation exactly where it was.
//
// Step to step rather than name to name: one school's Day 3 is another room's C, and each
// class keeps its own words. Only the shape -- how many steps, and where the cycle is
// pinned -- is the thing they share.
export function setRotationClasses(
  gb: Draft,
  rotationId: RotationId,
  sectionIds: readonly SectionId[],
  at: Instant,
): void {
  const rotation = gb.rotations[rotationId]
  if (rotation === undefined) return
  const kept = new Set(sectionIds)
  kept.add(rotation.sectionId)

  // A class no longer ticked keeps its cycle and comes out of the group.
  for (const row of rotationGroup(gb, rotation)) {
    if (row.id !== rotation.id && !kept.has(row.sectionId)) delete row.copyGroupId
  }

  const group = rotation.copyGroupId ?? newId.copyGroup()
  const joining = [...kept]
    .filter((sectionId) => sectionId !== rotation.sectionId)
    .map((sectionId) => rotationLike(gb, sectionId, rotation))
    .filter((found) => found.ok)
    .map((found) => found.value)

  if (joining.length > 0) {
    const here = gb.rotations[rotationId]
    if (here !== undefined) here.copyGroupId = group
    for (const theirs of joining) {
      const row = gb.rotations[theirs.id]
      if (row === undefined) continue
      row.copyGroupId = group
      // The shape, and not the words: the anchor is the same date in every class that runs
      // the cycle, and the day it names is the same step.
      row.anchorDate = rotation.anchorDate
      row.anchorDay = rotation.anchorDay
    }
  }
  pruneLoneGroups(gb.rotations)
  touch(gb, at)
}

// Turning the rotation off, which puts the class back on an ordinary week.
//
// Its blocks stay. A block on day C of a class with no rotation falls nowhere and is
// drawn nowhere, but it is still a row the teacher can find in the list and re-point, and
// deleting a term of work because a dropdown changed would be the worse answer.
export function removeRotation(gb: Draft, rotationId: RotationId, at: Instant): void {
  if (gb.rotations[rotationId] === undefined) return
  delete gb.rotations[rotationId]
  pruneLoneGroups(gb.rotations)
  touch(gb, at)
}

// The calendar date an instant falls on, for a row that needs one and has only the clock
// the commit was made at.
function todayFor(at: Instant): CalendarDate {
  return at.slice(0, 10) as CalendarDate
}

// ------------------------------------------------------------------ days that differ

// The row for one date, made if it is not there yet.
//
// Every edit to a day goes through here rather than each one checking, because a day plan
// is keyed by its class and its date: there is exactly one row per date and no id to
// invent, so "make it if it is missing" is the whole of the question.
// The row for one class's date, made if it is not there yet.
//
// Stamped on the way out, whether it was made here or found. Every caller is about to
// write to the row it gets back -- that is what this is for -- and the stamp is what lets
// removals.ts tell a day that has come back from the day a note was written about. See
// DayPlan.updatedAt.
function dayFor(gb: Draft, sectionId: SectionId, date: CalendarDate, at: Instant): DayPlan {
  const key = dayPlanKey(sectionId, date)
  const already = gb.dayPlans[key]
  if (already !== undefined) {
    already.updatedAt = at
    return already
  }
  const plan: DayPlan = { key, sectionId, date, shape: { kind: 'asUsual' }, updatedAt: at }
  gb.dayPlans[key] = plan
  return plan
}

// A day that holds nothing worth keeping is taken away again.
//
// A row saying "this day is the usual week, with no note and no shift" is a row that says
// nothing: the resolver would reach the same answer with it gone. Cleared here so that
// turning No school on and off again leaves the document as it was rather than littering
// it with a row per date a teacher happened to look at.
function dropIfItSaysNothing(gb: Draft, key: DayPlanKey): void {
  const plan = gb.dayPlans[key]
  if (plan === undefined) return
  if (plan.shape.kind !== 'asUsual') return
  if (plan.note !== undefined && plan.note !== '') return
  if (plan.cycleDay !== undefined) return
  if (plan.copyGroupId !== undefined) return
  delete gb.dayPlans[key]
}

// Which classes a mark on a date reaches, as one copy group per date.
//
// A group per date and not per edit: what two rows have in common is that they are the same
// day in two classes, so winter break across five classes is fourteen groups of five rather
// than one group of seventy. Joined this way, an edit to any of them can find the rest --
// see dayPlanGroup -- which is what makes moving a holiday move it everywhere rather than
// silently desyncing the other four classes.
//
// A single class keeps no group: a group of one is not a group. See pruneLoneGroups.
function share(gb: Draft, sectionIds: readonly SectionId[], date: CalendarDate): void {
  const keys = sectionIds.map((id) => dayPlanKey(id, date))
  if (keys.length < 2) {
    for (const key of keys) delete gb.dayPlans[key]?.copyGroupId
    return
  }
  // An existing group is kept rather than replaced, so a class added to a holiday joins the
  // one the others are already in.
  const already = keys.map((key) => gb.dayPlans[key]?.copyGroupId).find((id) => id !== undefined)
  const group = already ?? newId.copyGroup()
  for (const key of keys) {
    const plan = gb.dayPlans[key]
    if (plan !== undefined) plan.copyGroupId = group
  }
}

// The classes a date is already marked in, through whichever of them the teacher is looking
// at. Used to work out which classes are losing the mark when one is unchecked.
function sharedWith(gb: Draft, sectionId: SectionId, date: CalendarDate): SectionId[] {
  const plan = gb.dayPlans[dayPlanKey(sectionId, date)]
  if (plan?.copyGroupId === undefined) return []
  return Object.values(gb.dayPlans)
    .filter((other) => other.copyGroupId === plan.copyGroupId)
    .map((other) => other.sectionId)
}

// A class that is no longer one of the marked ones goes back to the usual week, note and
// all. Unchecking a class in the picker means the day is ordinary there, which is the only
// thing it can mean.
function unmark(gb: Draft, sectionId: SectionId, date: CalendarDate, at: Instant): void {
  const key = dayPlanKey(sectionId, date)
  const plan = gb.dayPlans[key]
  if (plan === undefined) return
  plan.shape = { kind: 'asUsual' }
  delete plan.note
  delete plan.copyGroupId
  // The row the teacher marked is stamped by dayFor on the way through; this one is not,
  // because the class losing the mark was never named. A day plan is keyed by its
  // content, so a row left holding an older time reads as older than a removal note
  // written about that key in between, and the note takes it.
  plan.updatedAt = at
  dropIfItSaysNothing(gb, key)
}

// Whether the school was shut, this class was not meeting, or neither.
//
// One action for both switches, because they are the same question: a day is closed, not
// meeting, or the usual week. Two actions would let a teacher turn both on.
//
// It takes classes rather than a class, because a holiday is a fact about a school and a
// teacher with five classes has five rows to write. The first of them is the class in view;
// the rest are the ones ticked in the picker. Writing the group here rather than in the
// panel is deliberate: an editor that wrote one row would move a holiday in one class and
// leave the other four where they were, and nothing on the screen would say so.
export function setDayShape(
  gb: Draft,
  sectionIds: readonly SectionId[],
  date: CalendarDate,
  kind: 'asUsual' | 'closed',
  at: Instant,
): void {
  const inView = sectionIds[0]
  if (inView === undefined) return
  for (const leaving of sharedWith(gb, inView, date).filter((id) => !sectionIds.includes(id))) {
    unmark(gb, leaving, date, at)
  }
  for (const sectionId of sectionIds) {
    const plan = dayFor(gb, sectionId, date, at)
    plan.shape = { kind }
  }
  share(gb, sectionIds, date)
  for (const sectionId of sectionIds) dropIfItSaysNothing(gb, dayPlanKey(sectionId, date))
  pruneLoneGroups(gb.dayPlans)
  touch(gb, at)
}

export function setDayNote(
  gb: Draft,
  sectionIds: readonly SectionId[],
  date: CalendarDate,
  note: string,
  at: Instant,
): void {
  const inView = sectionIds[0]
  if (inView === undefined) return
  for (const leaving of sharedWith(gb, inView, date).filter((id) => !sectionIds.includes(id))) {
    unmark(gb, leaving, date, at)
  }
  for (const sectionId of sectionIds) {
    const plan = dayFor(gb, sectionId, date, at)
    if (note.trim() === '') delete plan.note
    else plan.note = note
  }
  share(gb, sectionIds, date)
  for (const sectionId of sectionIds) dropIfItSaysNothing(gb, dayPlanKey(sectionId, date))
  pruneLoneGroups(gb.dayPlans)
  touch(gb, at)
}

// The rotation moved on, from this date onwards. See cycleDayFor: it is an anchor rather
// than a relabelling, so one edit corrects the rest of the year.
export function shiftCycleFrom(
  gb: Draft,
  sectionId: SectionId,
  date: CalendarDate,
  cycleDay: number | undefined,
  at: Instant,
): void {
  const plan = dayFor(gb, sectionId, date, at)
  if (cycleDay === undefined) delete plan.cycleDay
  else plan.cycleDay = cycleDay
  dropIfItSaysNothing(gb, plan.key)
  touch(gb, at)
}

// Everything a class's week is made of, for when the class goes.
//
// Blocks first and by their own sectionId rather than through their owner, because that is
// the field every other sweep here uses and a block carries it for exactly this.
export function removeScheduleForSection(gb: Draft, sectionId: SectionId): void {
  dropPlansForSection(gb, sectionId)
  for (const [id, b] of Object.entries(gb.timeBlocks))
    if (b.sectionId === sectionId) delete gb.timeBlocks[id]
  for (const [id, r] of Object.entries(gb.rotations))
    if (r.sectionId === sectionId) delete gb.rotations[id]
  for (const [id, s] of Object.entries(gb.pullouts))
    if (s.sectionId === sectionId) delete gb.pullouts[id]
  for (const [id, a] of Object.entries(gb.adults))
    if (a.sectionId === sectionId) delete gb.adults[id]
  for (const [key, d] of Object.entries(gb.dayPlans))
    if (d.sectionId === sectionId) delete gb.dayPlans[key]
  // A block, rotation or pullout this class shared with another is now in one class, and
  // says so by being in no group. Nothing is broken by a group left standing, but the
  // interface would report one class as several.
  pruneLoneGroups(gb.timeBlocks)
  pruneLoneGroups(gb.rotations)
  pruneLoneGroups(gb.pullouts)
  pruneLoneGroups(gb.adults)
  pruneLoneGroups(gb.dayPlans)
}

// The blocks that taught a subject, for when the subject goes.
//
// Taken rather than refused, which is the opposite of what a pullout does and is the right
// way round for both. Removing a subject already takes its standards, its work and its
// marks: it is a cascade a teacher has confirmed, and refusing it because a block mentions
// the subject would leave them unable to remove it without first taking their week apart.
// A block whose subject is gone has nothing left to be.
export function removeBlocksForSubject(gb: Draft, subjectId: SubjectId): void {
  for (const [id, b] of Object.entries(gb.timeBlocks))
    if (b.topic.subjectId === subjectId) {
      dropPlansForBlock(gb, id as TimeBlockId)
      delete gb.timeBlocks[id]
    }
}

// One student struck off the blocks that named them, for when they leave the class.
//
// Struck off rather than taken with, the way removing a standard untags the work: a speech
// block that took three students is still a speech block when one of them leaves. A block
// left naming nobody goes, because nothing would draw it and no total would count it.
export function removeStudentFromSchedule(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
): void {
  for (const [id, b] of Object.entries(gb.timeBlocks)) {
    if (b.sectionId !== sectionId || b.audience.kind !== 'theseStudents') continue
    if (!b.audience.studentIds.includes(studentId)) continue
    const left = b.audience.studentIds.filter((x) => x !== studentId)
    if (left.length === 0) {
      // A small group is a block a teacher can plan on, so the last child leaving takes
      // the group's plans with it rather than leaving them naming a block that has gone.
      dropPlansForBlock(gb, id as TimeBlockId)
      delete gb.timeBlocks[id]
    } else b.audience.studentIds = left
  }
}

// There is no sweep for "the blocks in one schedule" any more, because there is no
// schedule to hold them: a block says when it repeats. Turning a rotation off leaves its
// blocks in the list for the teacher to re-point rather than deleting a term of work --
// see removeRotation.
