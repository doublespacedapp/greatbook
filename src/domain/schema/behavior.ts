import { z } from 'zod'

import { CalendarDate, Instant, TimeOfDay } from '../dates'
import {
  AntecedentId,
  BehaviorId,
  BehaviorRecordId,
  ConsequenceId,
  SectionId,
  StudentId,
} from '../ids'
import { NonEmptyString, SortOrder } from './common'

// A behavior record is a note that something happened: this student, this behavior, this
// day. It is deliberately not a score. Nothing here enters a course grade, a standard
// level, or a report card, and keeping behaviors in their own entities is what makes that
// true by construction rather than by remembering to filter them out wherever a grade is
// worked out -- the same separation benchmark.ts holds, and held harder, because a
// benchmark is at least a measurement and this is not.
//
// The split is between the vocabulary and the log. A teacher names the behaviors they
// watch for once and then records them all year, so the name is an entity and a record
// points at it. That is what makes a rename a rename: one field changes and every record
// already written reads the new word. It is also the whole of "add new or choose from
// existing", because a list gathered from the records themselves could only ever offer
// what somebody had already used, and never the name added this morning for next week.

// Whether a behavior is one a teacher wants more of or one that gets in the way of
// learning.
//
// The kind lives on the name rather than on each record: calling out does not become
// encouraging on a Tuesday. A teacher decides once what a behavior is, and every record of
// it inherits that.
export const BehaviorKind = z.enum(['interfering', 'desired'])
export type BehaviorKind = z.infer<typeof BehaviorKind>

// One name in a class's list: "Calling out", "Helped a classmate".
export const Behavior = z.object({
  id: BehaviorId,
  sectionId: SectionId,
  name: NonEmptyString,
  kind: BehaviorKind,
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Behavior = z.infer<typeof Behavior>

// What was going on just before: "Transition", "Independent work", "Asked to stop".
//
// Its own list rather than a field on the behavior, because one behavior follows several
// different antecedents and that difference is the entire reason for writing it down.
//
// No kind, unlike a behavior. What comes before is neither good nor bad on its own: a
// transition precedes a shout and a kindness equally.
export const Antecedent = z.object({
  id: AntecedentId,
  sectionId: SectionId,
  name: NonEmptyString,
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Antecedent = z.infer<typeof Antecedent>

// What was done about it: "Reminder", "Moved seats", "Call home", "Named it to the class".
//
// The antecedent's shape exactly, because it is the antecedent's question asked from the
// other side, and a teacher who has learned one of the two lists has learned both. No kind
// here either: a reminder is neither good nor bad, it is what was tried.
export const Consequence = z.object({
  id: ConsequenceId,
  sectionId: SectionId,
  name: NonEmptyString,
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Consequence = z.infer<typeof Consequence>

// One thing that happened, once.
//
// An id of its own, unlike a Score or a BenchmarkResult. Those are keyed by the pair they
// belong to because a student has one mark per assignment and one score per sitting. A
// child can call out four times before lunch, so there is no pair to key by, and inventing
// one would cap what a teacher is allowed to have seen.
//
// Several behaviors, because one thing that happened is rarely one behavior. A child who
// calls out, leaves their seat and refuses the work did all three in the same moment, out
// of the same transition and met with the same reminder, and writing it up three times
// would say three things happened and ask the teacher for the surrounding detail thrice.
//
// Not optional, unlike everything below it: a record naming no behavior is not a record of
// anything. This is the one field the form refuses to save without.
//
// No sectionId: the class is the behaviors' class, the way a benchmark result's class
// comes from its window. One fact in one place cannot go out of agreement with itself.
// Every behavior on a record must come from the same class, which the integrity check in
// gradebook.ts enforces -- otherwise "the class this record belongs to" would have as many
// answers as the record has behaviors.
//
// Everything after the date is optional on purpose. What is worth recording is often
// recorded afterwards, from memory, and a form that refuses to save without a duration is
// a form that gets an invented duration.
export const BehaviorRecord = z.object({
  id: BehaviorRecordId,
  studentId: StudentId,
  behaviorIds: z.array(BehaviorId).nonempty(),
  date: CalendarDate,
  timeOfDay: TimeOfDay.optional(),
  // Whole minutes. Absent means it was not timed, which is not the same as zero.
  minutes: z.number().int().positive().optional(),
  // Several of each, because one incident rarely follows a single thing or is answered by
  // a single thing: a shout comes out of a transition in the middle of independent work,
  // and is met with a reminder and then a call home. Room for one of each would make the
  // log agree with itself and disagree with the morning.
  //
  // Absent rather than empty when there are none, so a record that says nothing about
  // either carries no key for it -- the rule every optional field here keeps.
  antecedentIds: z.array(AntecedentId).nonempty().optional(),
  consequenceIds: z.array(ConsequenceId).nonempty().optional(),
  // Free text, and deliberately uncapped. This is the sentence that makes a record mean
  // something at a meeting -- "after I asked twice" -- and a teacher who needs a paragraph
  // should be able to write one.
  note: z.string().optional(),
  // Both, unlike a BenchmarkResult, which keeps only updatedAt. Two records on one day
  // with no time between them still have an order, and the order they were written in is
  // the only honest one. Sorting on updatedAt would send the morning's record to the end
  // of the day the moment a teacher went back and added its duration.
  createdAt: Instant,
  updatedAt: Instant,
})
export type BehaviorRecord = z.infer<typeof BehaviorRecord>
