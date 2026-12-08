import { z } from 'zod'

import { CalendarDate, Instant } from '../dates'
import { ContactMethodId, ContactRecordId, SectionId, StudentId } from '../ids'
import { NonEmptyString, SortOrder } from './common'

// A contact record is a note that a family was reached: this student, this day, this way.
// Like a behavior record it is not a score, and nothing here enters a course grade, a
// standard level, or a report card. Keeping contacts in their own entities is what makes
// that true by construction rather than by remembering to filter them out wherever a grade
// is worked out.
//
// What it is for is the question asked at the worst moment: at a conference, or when a
// parent says nobody ever called. A teacher needs to be able to answer it from the same
// place they keep everything else about the class.
//
// The split is the one behavior.ts holds, between the vocabulary and the log. A teacher
// reaches families the same few ways all year, so the way is an entity and a record points
// at it. That is what makes a rename a rename: one field changes and every contact already
// logged reads the new word.

// One way of reaching a family, in one class's list: "Phone call", "ClassDojo message".
//
// No kind, unlike a behavior. A phone call is neither good nor bad -- what it was about is
// the note, and the note is on the record rather than on the name.
export const ContactMethod = z.object({
  id: ContactMethodId,
  sectionId: SectionId,
  name: NonEmptyString,
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type ContactMethod = z.infer<typeof ContactMethod>

// One contact, once.
//
// An id of its own, for BehaviorRecord's reason: a teacher can ring a family twice in a
// week, so there is no student-and-day pair to key by, and inventing one would cap what a
// teacher is allowed to have done.
//
// No sectionId: the class is the method's class. One fact in one place cannot go out of
// agreement with itself.
//
// Everything after the date is optional on purpose. A contact is usually written up
// afterwards, between lessons, and a form that refuses to save without a note is a form
// that gets an invented note.
export const ContactRecord = z.object({
  id: ContactRecordId,
  studentId: StudentId,
  methodId: ContactMethodId,
  date: CalendarDate,
  // Who was actually spoken to: "Mum", "Grandad", "Ms Adams". Free text, because this app
  // has no guardian entity, and adding one to hold a single word would be a roster feature
  // wearing a contact log's clothes. A teacher who needs the full name can write it.
  contacted: z.string().optional(),
  // Free text, and deliberately uncapped, for the reason a behavior record's note is. This
  // is the sentence that makes the record worth having six months later.
  note: z.string().optional(),
  // Both, as BehaviorRecord keeps both. Two contacts on one day still have an order, and
  // the order they were written in is the only honest one.
  createdAt: Instant,
  updatedAt: Instant,
})
export type ContactRecord = z.infer<typeof ContactRecord>
