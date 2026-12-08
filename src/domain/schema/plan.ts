import { z } from 'zod'

import { CalendarDate, Instant } from '../dates'
import { AssignmentId, LessonKey, SectionId, StandardId, TimeBlockId } from '../ids'

// What the class is doing in one block on one date.
//
// The Calendar says when a class meets and the grid says what work was given; between
// them there was nowhere to write down what a lesson is for, which is the thing a teacher
// writes most days and the one an administrator asks for by name.
//
// One row per meeting, not per block. A block is a repeating shape -- Math, 9:00, every
// weekday until January -- and editing it changes every Tuesday of the year. A plan is
// about one Tuesday and must never repeat, so it cannot live on the block, and a field
// there would mean a teacher writing Monday's lesson and finding it on all thirty
// Mondays.

export const Lesson = z.object({
  // Keyed by the block and the date. See LessonKey for why it holds no id of its own.
  key: LessonKey,
  // Which class's plan it is.
  //
  // On the row rather than reached through the block, for the reason a block carries it
  // rather than reaching through a schedule: every screen's first question is "which are
  // this class's", and lifting a class into a bundle has to be able to ask it without
  // resolving anything.
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  // What the lesson is for, and what the class will be doing.
  //
  // There was a third box for homework. It went, because homework a teacher sets is an
  // assignment: it has a due date, it may be marked, and it belongs in the gradebook rather
  // than in a sentence nothing can read back. The lesson already names the assignments it
  // set, which is the same fact recorded once instead of twice.
  //
  // Plain strings rather than NonEmptyString, the call DayPlan.note makes: the document
  // is asserted valid on every change, so a stricter type here would turn a teacher
  // emptying a box into a crash rather than into nothing happening.
  //
  // Nothing counts these. They carry no structure and cannot be totalled or filtered, so
  // anything a teacher wants read back belongs in the two lists below instead.
  objective: z.string().optional(),
  activities: z.string().optional(),
  // What this meeting covers. An array on the row, the way an assignment and a benchmark
  // already name their standards; there is no join table in this document.
  //
  // Deliberately without a minimum, the call assignment.standardIds makes: withoutTheId
  // can only ever leave a row shorter, so a plan that named two standards and lost one to
  // a framework re-import must still be a document that opens.
  standardIds: z.array(StandardId).default([]),
  // The work set at this meeting.
  //
  // Named here rather than worked out from an assignment's assignedDate, for two reasons.
  // A class can have two Math blocks in one day, and a date alone cannot say which of them
  // set the quiz. And a teacher who later moves the due date has not changed which lesson
  // the work came out of, which a derived link would silently get wrong.
  assignmentIds: z.array(AssignmentId).default([]),
  createdAt: Instant,
  // When the plan was last written in.
  //
  // A lesson is keyed by its block and its date, so removals.ts dates the row to decide
  // whether a note about its removal still speaks for it -- and createdAt dates it to the
  // morning it was first opened, not to the evening it was rewritten. A plan deleted on
  // one computer and then rewritten on the other was dropped, and lessons are one of the
  // maps the app classes as holding marking: nobody can reconstruct them.
  //
  // Optional, so a document written before this field existed still parses.
  updatedAt: Instant.optional(),
})
export type Lesson = z.infer<typeof Lesson>

// There is no note field here, and that is deliberate. A note about the whole day is
// DayPlan.note, which already exists and which the Calendar already writes; Plan edits
// that same row. A second field would mean a teacher writing "picture day" in one mode
// and not seeing it in the other, which is the failure a shared row exists to prevent.
