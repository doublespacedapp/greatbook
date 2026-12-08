import { z } from 'zod'

import { calendar } from '@/copy'

import { CalendarDate, Instant, TimeOfDay } from '../dates'
import {
  AdultId,
  CopyGroupId,
  DayPlanKey,
  SectionId,
  PulloutId,
  ServiceMinutesKey,
  StudentId,
  SubjectId,
  TimeBlockId,
  RotationId,
} from '../ids'
import { HexColor, NonEmptyString, SortOrder, Symbol } from './common'

// When a class meets, what it is doing, and who is not in the room.
//
// The whole of this file turns on one decision: a block says who it is for and whether
// those people are with the class. Two fields on one row rather than two kinds of row,
// and it is what makes the hard parts cheap. Math, the class walking down to Art, a
// speech pull-out and a guided reading group on the rug are the same shape with different
// answers, so there is one editor, one resolver and one renderer rather than three of
// each -- and the side rail of students who are out needs no grouping pass, because a
// block that took three students to speech is one row that already names them.

// Who a block is for.
export const BlockAudience = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('wholeClass') }),
  // Deliberately allowed to be empty, and refused empty by the editor instead.
  //
  // withoutTheId in references.ts can only ever leave a row shorter -- it has no way to
  // remove one -- so a block that named three students and then lost one to a roster
  // change can arrive here with an empty list. A minimum would make that a gradebook
  // that saves and then will not open, which is the one outcome worth avoiding above
  // tidiness. standardIds on an assignment has no minimum for the same reason, and the
  // resolver drops a block naming nobody rather than drawing it.
  z.object({ kind: z.literal('theseStudents'), studentIds: z.array(StudentId) }),
  // No children at all: a prep period, a staff meeting, professional development, an IEP
  // meeting with two specialists and no child in the room.
  //
  // A third answer rather than an empty list, which already means something else -- see the
  // note above: an empty list is a whole-class block that lost its last named child to a
  // roster change, and the resolver drops it rather than drawing a block for nobody. The
  // two could not be told apart if they shared a shape, and they are opposites: one is a
  // block that should not be on the week and the other is one a teacher put there on
  // purpose.
  //
  // A teacher's week is not only the time they spend with children, and before this there
  // was nowhere to put the rest of it. The nearest a teacher could get was a whole-class
  // block they marked themselves away from, which says the children went somewhere -- so
  // "all in class" lost a stretch it should not have, and a prep period counted as time
  // this class got. Both of those are wrong in a report.
  z.object({ kind: z.literal('nobody') }),
])
export type BlockAudience = z.infer<typeof BlockAudience>

// Whether those people are with the class during it.
//
// Not implied by the audience, and that is what earns it a field of its own. A
// whole-class block can be away: the class walks to PE and the teacher has nobody. A
// block for some students can be here: guided reading on the rug, or a therapist who
// comes into the room rather than taking the student out.
//
// Only the four combinations together answer the two questions this feature exists for.
// "All in class" has to subtract the students who are out and must not subtract
// the ones sitting on the rug. "How much Math does Maya miss" has to overlap her absences
// with the subject blocks the rest of the class was here for. Either question read off
// the audience alone gets the push-in case backwards.
export const BlockPlace = z.enum(['here', 'away'])
export type BlockPlace = z.infer<typeof BlockPlace>

// Whether the class's own teacher is with those people.
//
// The second question about who is there, and independent of the first in both directions,
// which is what earns it a field beside `place` rather than two more values inside it. The
// class walks to PE and the teacher walks with them; the class walks to Art and the teacher
// gets forty minutes in their own room; an aide covers the room while the teacher is at a
// meeting; a therapist comes in and the teacher goes on teaching. Neither answer implies the
// other, and before this only one of them could be written down -- so recess and a
// specialist period were the same row, which is a duty and forty minutes of prep recorded
// as though they were the same morning.
//
// Two words rather than a boolean, for the reason `place` is two words: a teacher at an IEP
// meeting is not the absence of a teacher, and a field named for one of its two answers
// makes the other one a setting left off.
//
// Not `here`/`away`, which is the field above's vocabulary and would be wrong here. A
// teacher sitting in their own room while the class is at Art is in every ordinary sense
// here, and is not with them: this axis is company, not location.
export const BlockTeacher = z.enum(['withThem', 'notWithThem'])
export type BlockTeacher = z.infer<typeof BlockTeacher>

// Whether the block is one the teacher writes a plan for.
//
// A third question, and not answered by the two above. Recess is the class away with the
// teacher on duty beside them, and nobody plans recess; a prep period is the teacher's own
// time and may or may not want a line. So the teacher says so on the block, and Plan draws
// only the blocks marked in.
//
// Two words rather than a boolean, for the reason the fields above are two words. Optional,
// and missing reads as `include`: every block written before this was drawn in Plan, and a
// file that gained the field on every row when it was opened would differ from the same file
// opened on a computer that had not yet been updated.
export const BlockPlanner = z.enum(['include', 'leaveOut'])
export type BlockPlanner = z.infer<typeof BlockPlanner>

// What the block is: a subject, an activity, or both.
//
// Three fields rather than three cases, and the pair is the whole point of the change. It
// was a union -- subject, or pullout, or a typed name -- so a block was exactly one of them
// and the commonest things a teacher wanted to write down could not be written: Maya leaves
// Math for Speech, the assembly ate Reading, the class has Reading in the library. Each of
// those is a subject *and* an activity, and a union made them a choice between.
//
// What each combination says:
//
//   subject alone        Math. An ordinary lesson.
//   activity alone       Speech, Lunch, Assembly. No subject attached to it.
//   both                 Math during Speech; Reading as an assembly. Which lesson the
//                          activity displaces or accompanies.
//   label alone          something that is neither, named here because it is a one-off and
//                          not worth a row in the class's list.
//
// At least one of the three, which is the only combination refused: a block with no subject,
// no activity and no name is a box on the week with nothing written in it, and there is no
// screen on which that would read as anything but a fault.
export const BlockTopic = z
  .object({
    // A subject this class already teaches, so minutes per subject joins onto the gradebook
    // rather than onto a second list of subject names that could disagree with it.
    subjectId: SubjectId.optional(),
    // Speech, OT, Band, Lunch, Recess, Assembly: the class's own list of things that happen
    // which are not a subject. Neutral about whether the student leaves the room -- that is
    // `place`, and it has to be separate, because a therapist who comes in and a child who
    // goes out are the same activity with different answers.
    pulloutId: PulloutId.optional(),
    // What the teacher wants this one block called, whatever else it names.
    //
    // Always available rather than only where the other two are empty. It began as the third
    // case of the union -- the thing that was neither a subject nor an activity -- and it is
    // more useful than that: "Fall assembly" on a block that is Reading and an Assembly says
    // which assembly, and no list should have to gain a row for it. So it is an override of
    // the name and nothing more. See titleOf: a block with one is called it, and the subject
    // and activity underneath go on counting exactly as they would without it.
    //
    // Nothing counts the name itself. It carries no required minutes and cannot be renamed in
    // one place, so anything a teacher wants totalled belongs in the lists instead.
    label: NonEmptyString.optional(),
  })
  .refine((t) => t.subjectId !== undefined || t.pulloutId !== undefined || t.label !== undefined, {
    message: calendar.blockNeedsWhat,
    path: ['label'],
  })
export type BlockTopic = z.infer<typeof BlockTopic>

// How often a block comes round.
//
// The teacher's own answer to "Repeats", chosen per block when they add one, which is
// what removes the schedule a block used to have to belong to. A block says when it
// happens; nothing else has to.
export const BlockRepeat = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('weekdays'),
    // Weekdays, 0 to 6 as weekdayOf reports them. Deliberately allowed to be empty and
    // refused empty by the editor, the same call audience.studentIds makes: the resolver
    // draws nothing for a block on no days rather than the document failing to open.
    days: z.array(z.number().int().min(0).max(6)),
    // How often it comes round: every `every` weeks, or every `every` months.
    //
    // Weeks are counted from the week `from` falls in -- a biweekly band lesson, an
    // A/B lunch. Months are counted from its month and keep its place in the month: a
    // block starting on the second Monday of September is the second Monday of every
    // month after, which is how a monthly assembly or a first-Friday staff meeting is
    // actually described. Not the date of the month, because a schedule hangs off
    // weekdays and "the 14th" lands on a Saturday four times a year.
    //
    // Stored even where it is every week, and this is the one field here that could not
    // be added afterwards: "every other week" needs a week to count from, and a migration
    // onto existing blocks would have to invent which one the teacher had meant.
    every: z.number().int().min(1).max(12).default(1),
    unit: z.enum(['weeks', 'months']).default('weeks'),
  }),
  // A place in the class's rotation: day C of A-G, day 3 of six. Holds no rotation id
  // because a class has one rotation, and a block that outlives a change of rotation is
  // what `until` is for.
  z.object({ kind: z.literal('cycleDay'), slot: z.number().int().min(0).max(9) }),
  // Just the one day, on `from`. An assembly, a one-off test, a visitor.
  z.object({ kind: z.literal('once') }),
])
export type BlockRepeat = z.infer<typeof BlockRepeat>

// When a block happens.
//
// Flat fields rather than a union, because there is only one kind of block left. There was
// a second -- one that belonged to a single rearranged day -- from when a class kept a
// "usual week" row and a day could be given its own frozen copy of it. Both are gone:
// every block repeats and says how, and a day that differs is said with the three fields
// below rather than with a parallel kind of row.
//
// What a teacher does to one date, and why none of it needs a second shape:
//
//   this lesson is off        the date goes on `except`
//   this lesson moves        `except` the date, and a `once` block on the new one
//   it stops here            `until` the day before
//   the rhythm has shifted   `until`, and a second block starting a week later
//
export const BlockWhen = z.object({
  repeats: BlockRepeat,
  // When it starts. Required, unlike `until`, and that is what pays for biweekly: a block
  // always knows which week it began in, so "every other week" is always answerable
  // without a second anchor field. The editor fills it in, so a teacher who does not care
  // never types a date.
  from: CalendarDate,
  // When it stops, if it does. This is the semester change: Math ends on the 23rd of
  // January and a second Math starts on the 26th, in one place, said in the teacher's own
  // terms. It is why a class needs no second schedule and no schedule at all.
  until: CalendarDate.optional(),
  // Dates this block does not happen on, while carrying on either side. Speech is
  // canceled on the 9th of October.
  except: z.array(CalendarDate).default([]),
})
export type BlockWhen = z.infer<typeof BlockWhen>

export const TimeBlock = z
  .object({
    id: TimeBlockId,
    // Which class's block it is.
    //
    // On the row rather than reached through anything, because a block belongs to no
    // schedule and to no day: this is the only thing that says whose it is. Removing a
    // class, lifting one into a bundle, and every screen's first question are all "which
    // blocks are this class's".
    sectionId: SectionId,
    when: BlockWhen,
    start: TimeOfDay,
    end: TimeOfDay,
    topic: BlockTopic,
    audience: BlockAudience,
    place: BlockPlace,
    teacher: BlockTeacher,
    planner: BlockPlanner.optional(),
    // Which other adults are there: the specialist taking them, the aide covering the room,
    // the therapist who comes in, the student teacher on a Tuesday. A list, because two of
    // them in one room is ordinary.
    //
    // Deliberately not folded into `audience`, which is who the block is *for*. An adult on
    // a speech block is not a third child in speech, and a list holding both would undo the
    // split the audience exists to make.
    //
    // Empty is allowed and means nothing is claimed either way, the call `except` makes
    // above: most blocks name nobody, and a box that had to be answered before a block could
    // be saved is a box in the way.
    adultIds: z.array(AdultId).default([]),
    // A period number, a room, who else is in there. Never required: the topic names most
    // blocks, and a box a teacher has to fill in to save a block they have just drawn is
    // a box in the way.
    note: z.string().optional(),
    // Overrides what the topic would have been drawn in. A subject already carries a
    // color, so this is for the blocks whose topic carries none.
    color: HexColor.optional(),
    // The same block kept in several classes: lunch, homeroom, a duty, a period whose bell
    // times every class shares.
    //
    // This is where the bell schedule went. It used to be a copy group on the timetable a
    // block belonged to -- one row per class, joined, so five classes shared one set of
    // period times. Timetables went when a block started saying its own recurrence, and
    // for a while nothing carried the idea: a teacher with five classes had to enter lunch
    // five times and could not move it once.
    //
    // Real rows per class, joined, exactly as an assignment in three periods is: each
    // block names its own class's subject, resolved by name when the copy is made. See
    // src/domain/copies.ts.
    copyGroupId: CopyGroupId.optional(),
  })
  .refine((b) => b.start < b.end, { message: calendar.blockBackwards, path: ['end'] })
export type TimeBlock = z.infer<typeof TimeBlock>

// Where a student goes when they leave the room: speech, OT, resource room, ELL, a band
// lesson, an athletics dismissal, work-study.
//
// A list the class keeps rather than free text on each block, for three reasons and only
// the last is tidiness. The side rail groups the pull-outs by what they are, and "Speech"
// typed on one Tuesday and "speech" on the next would read as two. The minutes a student
// misses are reported per row here, and a report cut by free text is a report nobody can
// trust. And a student who moves from speech to OT in January is one rename here.
//
// Called a pullout in the code and "out of class" to a teacher, the way a Section is a
// class and a Term is a grading period. Pullout is the right word for the special
// education cluster -- it is the term the paperwork uses, and those are the rows that
// carry minutesPerWeek -- and the wrong word for a band lesson or a senior leaving for
// work-study, which are just as much a student out of the room. The broader phrase is what
// a teacher reads; see src/copy/calendar.ts.
export const Pullout = z.object({
  id: PulloutId,
  sectionId: SectionId,
  name: NonEmptyString,
  // Both optional, unlike a subject's required color: the rail is narrow and a pullout
  // reads perfectly well as a name on a plain ground. A teacher who wants them told apart
  // at a glance picks a color, and an emoji if they pick those for their subjects.
  color: HexColor.optional(),
  symbol: Symbol.optional(),
  // What the paperwork requires each week where every child on it is owed the same, so that
  // a shortfall is visible on the screen rather than discovered in a meeting. Optional,
  // because most pullouts have no number attached and inventing one would be worse than
  // leaving it blank.
  //
  // The class-wide figure, and the fallback rather than the whole answer: children on the
  // same service are routinely owed different amounts, which is what ServiceMinutes below
  // holds. A child with a row of their own is read against that; a child without one is read
  // against this.
  minutesPerWeek: z.number().int().positive().optional(),
  // Set when the same pullout is kept in more than one class, and shared by every copy of
  // it. See CopyGroupId. A student in speech is in speech whichever room they are in.
  copyGroupId: CopyGroupId.optional(),
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Pullout = z.infer<typeof Pullout>

// The other adults a class sees: the speech therapist, the art specialist, the one-to-one
// aide, the special education teacher who pushes in on Tuesdays.
//
// A list the class keeps rather than free text on each block, for the three reasons the
// pullout list is one, and only the last is tidiness. A block says who is in the room, so
// "Mrs Alvarez" on one Tuesday and "Alvarez" on the next would read as two people. The week
// can be read back by adult -- which afternoons have a second adult in the room and which
// do not -- and a report cut by free text is a report nobody can trust. And an aide who
// leaves in January is one rename here.
//
// Modelled on Pullout and deliberately without its minutesPerWeek. Nothing in the paperwork
// says a child is owed forty minutes of a named adult; what is owed is a service, which is
// the pullout's number and ServiceMinutes' rows. A figure here would be a total with nothing
// to hold it against.
//
// Called an adult in the code and "Other adults" to a teacher. Not staff, which claims an
// employment relationship this app cannot know -- a parent volunteer and a student teacher
// are neither staff nor specialists, and are exactly who a teacher wants to write down.
export const Adult = z.object({
  id: AdultId,
  sectionId: SectionId,
  name: NonEmptyString,
  // What they do, in the teacher's own words: "Speech", "1:1 aide", "Art". Optional, the
  // call Pullout's color and symbol make: a name is enough to put on a block, and a second
  // box to fill in before an adult can be saved is a box in the way.
  role: NonEmptyString.optional(),
  color: HexColor.optional(),
  symbol: Symbol.optional(),
  // Set when the same adult is kept in more than one of a teacher's classes, and shared by
  // every copy of them. The speech therapist is the speech therapist in all five rooms.
  copyGroupId: CopyGroupId.optional(),
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Adult = z.infer<typeof Adult>

// What one child is owed of one service each week.
//
// A row of its own rather than a number per child folded into the pullout, for two reasons.
// The smaller one is housekeeping: a row cascades when the child or the service goes, which
// is the machinery every other cross-reference in this document already uses, where a map
// inside a row would be a second kind of cleanup written by hand -- see references.ts.
//
// The larger one is that the row's existence says something no number on the service can.
// Until now nothing recorded which children were entitled to a service: the minutes were a
// figure on the activity, so a child owed speech and never put on a block was indistinguish-
// able from a child who was never meant to have it. A row here is the entitlement, so an
// empty timetable reads as the whole amount short rather than as nothing at all.
//
// Minutes rather than sessions, because that is the unit the paperwork is written in and the
// unit the timetable is measured in. No date range: an amount that changes mid-year is the
// teacher editing the figure, which is what every other requirement in this app does.
//
// Keyed by the child and the service rather than by an id of its own, like a mark and a
// screener result: the pair is what identifies it, and two computers that both wrote down
// sixty minutes of speech for the same child have to come back to one row. See
// ServiceMinutesKey.
export const ServiceMinutes = z.object({
  key: ServiceMinutesKey,
  pulloutId: PulloutId,
  studentId: StudentId,
  minutesPerWeek: z.number().int().positive(),
  createdAt: Instant,
  // When the figure was last changed. Keyed by the activity and the child rather than by a
  // minted id, so the same reasoning DayPlan.updatedAt gives applies here: removals.ts
  // dates a row to decide whether a note about its removal still speaks for it, and
  // createdAt alone dates the row to when the figure was first set rather than to when it
  // was last written. A requirement raised from 60 to 90 on one computer would have been
  // dropped by a note written on the other in between.
  //
  // Optional, so a document written before this field existed still parses.
  updatedAt: Instant.optional(),
})
export type ServiceMinutes = z.infer<typeof ServiceMinutes>

// The rotation a school runs: A/B days, Day 1 to 6, A to G.
//
// One row per class, and its presence is the whole answer to whether the class rotates --
// a class on an ordinary week has none. There is no "weekly" variant to choose because
// there is nothing to say: a block on Mondays says Mondays.
//
// It holds only what is one answer for the class. The day a block falls on is on the
// block, where a teacher chooses it; how long the rotation is, what its days are called
// and where it is pinned are the school's, and putting those on each block would mean
// forty anchor dates that have to agree with each other and a cycle shift that takes
// forty edits instead of one.
export const Rotation = z.object({
  id: RotationId,
  sectionId: SectionId,
  name: NonEmptyString,
  dayCount: z.number().int().min(2).max(10),
  // What the teacher calls them: ["A", "B"], or "1" through "6". Short, because each one
  // heads a column. A missing entry falls back to its number, so a half-named rotation
  // still reads rather than showing blanks.
  dayNames: z.array(z.string().trim().min(1).max(8)).default([]),
  // The day the teacher pointed at and said "that one was a B". See cycleDayFor: this is
  // the first anchor, and a day plan may set a later one.
  anchorDate: CalendarDate,
  anchorDay: z.number().int().min(0),
  // Set when several classes run the same rotation, and shared by every copy of it. This
  // is the school's cycle reaching all five of a teacher's classes in one edit.
  copyGroupId: CopyGroupId.optional(),
})
export type Rotation = z.infer<typeof Rotation>

// What one date does instead of the usual week.
//
// Two answers, and the pair is the whole of it: either the school ran that day or it did
// not. What this class did with a day the school ran is said by the class's own blocks.
//
// There was a third -- "this class is not meeting while the school is open", for a field
// trip or a whole-day test -- and it went because it was not a third kind of day. Set
// beside an ordinary day with every block taken off it, it spent the rotation's turn the
// same way, counted towards the minutes the same way and drew the same empty grid: the
// only thing it did that the blocks could not was print a different sentence.
//
// A shape that differs from another only in what it says is a second way to record one
// fact, and the app had two ways with an arbitrary line between them. The sample class
// kept a field trip as a day shape and an assembly as a one-off block, and which one a
// teacher reached for depended on nothing but how much of the day it ate.
export const DayShape = z.discriminatedUnion('kind', [
  // The usual week, unchanged. The row exists to carry a note, or a cycle day the teacher
  // moved: picture day, a visitor, forms due.
  z.object({ kind: z.literal('asUsual') }),
  // The school is shut. A holiday, a workday, a snow day.
  //
  // The one shape that stops the clock, and the only reason a date needs a shape at all: a
  // closure does not spend the rotation's turn and is skipped by the minutes, because
  // nothing happened anywhere. Every other thing a date can be is what its blocks say.
  z.object({ kind: z.literal('closed') }),
])
export type DayShape = z.infer<typeof DayShape>

// There was a fourth shape: a day given its own frozen copy of the week, with a way back.
// It went with the "usual week" it was a copy of.
//
// It existed because the alternative then was a set of differences replayed against a week
// that could change afterwards, which a teacher cannot predict. That is no longer the
// alternative. A block now says when it happens, so a day that differs is said on the
// blocks themselves -- a date on `except`, a `once` block, a `until` -- and each of those
// is a fact about one block that stays true whatever else is edited. Nothing is frozen and
// nothing has to be put back.

export const DayPlan = z.object({
  // Keyed by the class and the date. See DayPlanKey for why it holds no id of its own.
  key: DayPlanKey,
  sectionId: SectionId,
  date: CalendarDate,
  shape: DayShape,
  // A plain string rather than NonEmptyString, for the reason meta.name is: a teacher
  // emptying the box should be nothing happening, not a document that will not parse.
  note: z.string().optional(),
  // A one-off shift of the rotation, and an anchor for everything after it. Only ever
  // read when the class has a rotation. See cycleDayFor: making it an anchor rather
  // than a relabelling of one square is what lets "the assembly ate Thursday, so today is
  // A again" fix the rest of the year in one edit.
  cycleDay: z.number().int().min(0).optional(),
  // Set when several classes share this day, and shared by every copy of it. How winter
  // break reaches five classes in one edit.
  //
  copyGroupId: CopyGroupId.optional(),
  // When the teacher last said something about this day.
  //
  // A day is keyed by its class and its date rather than by a minted id, so the key a
  // teacher produces by marking the same date again is the key they produced the first
  // time -- and removals.ts asks whether a note about a removal still speaks for the row
  // now offered under that key. It answers that by comparing when the row was written
  // against when the note was written, and a row it cannot date is held to be still
  // removed. With no field to read, marking Dec 20 closed again on the other computer was
  // silently dropped for as long as the note stood, and nothing on screen said so.
  //
  // Optional, so a document written before this field existed still parses and keeps the
  // behaviour it had. Every write through dayFor stamps it, which is the case that matters:
  // a day that has come back is a day something wrote.
  updatedAt: Instant.optional(),
})
export type DayPlan = z.infer<typeof DayPlan>
