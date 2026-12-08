---
title: Data model
---

# Data model

This document describes the entities in a gradebook document and the rules used to derive grades from them.
The Zod schemas under `src/domain/schema` are authoritative; this document explains intent.

## Conventions

Every entity id is a branded string generated with nanoid.
Calendar dates such as due dates and term bounds are `YYYY-MM-DD` strings with no timezone.
Timestamps such as `updatedAt` are ISO datetime strings.
The two are separate branded types so they cannot be mixed.
The root document carries a `schemaVersion` and every change to the shape of the document ships with a migration.
Score rows are sparse: a missing row means the assignment has not been graded for that student.

## Entities

A gradebook is the root document for one teacher and one school year.
It holds sections, enrollments, terms, students, subjects, standards, frameworks, categories, scales, assignments, scores, report cards, and comment templates, plus metadata including the time of the last backup.

A section is a class: a name, a grade level, a grading policy, and the subjects it teaches.
A class owns what it teaches with: its subjects, standards, categories, and scales, along with its grading policy.
Two classes can therefore be organized and graded completely differently, and editing one never disturbs the other.

An enrollment links one student to one section with a status of active, withdrawn, or transferred, an optional start date, and a roster position.
Enrollment lives on the link rather than on the student because a student can leave one class and stay in another.
Assignments due before the enrollment start date are treated as excused for that student.

A term is a grading period such as a quarter or trimester with a start date and an end date.
Terms are global to the gradebook.

A student has a first name, a last name, an optional preferred name, an optional external id, and free notes.
The external id is for the number the office gave the teacher; a student brought in from a Google Classroom download separately records which download they came from, so a later one finds them again rather than adding them twice.
Students are global so the same child in two of a teacher's classes is one record.

A subject has a name, a color, an optional symbol, and a sort order.
Subjects belong to a class.

A standard has a label, an optional code, an optional description, a subject, an optional parent standard, optional grade levels, and optional color and symbol that fall back to those of the subject.
There is one kind of standard: a domain, a cluster and the standard under them are all standards, nested through the parent link, and any of them can be tagged on work.
A standard without a code is written by its label wherever the code would have stood alone, and is matched by its label where a code would have been the key (copying work to another class, bringing two computers together).
Standards belong to a class, so two classes teaching the same course can hold different sets.
Work tagged with a standard counts for every standard above it.
A standard's level is the running average of the work tagged with it or with anything under it, each assignment counted once however many of its tags sit in that branch.
A standard imported from a framework records the framework id and its external id so a later import updates rather than duplicates.

An assignment brought in from a Google Classroom download records which download it came from, in the same way and for the same reason.
That link is unique within a class, is not carried onto a copy of the assignment in another class, and does not travel inside a class template.

A framework records the name, publisher, and version of an imported standards set.

A category is an assignment type such as homework or test with an optional weight and an optional number of lowest scores to drop.
Categories belong to a class, so weights can differ between classes.

A scale is either a letter scale or a mastery scale: an ordered list of levels with a label, a minimum percent, and an optional color.
The highest level whose minimum is at or below the rounded percent is the match.
Scales belong to a class, so one class can mark on four levels while another uses letters.

An assignment belongs to one section and one term and has a subject, a title, a due date, an optional assigned date, a category, a list of standards, a score type, and two flags: counts toward grade and extra credit.
Every standard on an assignment must belong to the subject of the assignment.
The score type is one of points with a total, percent, mastery level on a named scale, or complete or incomplete.
An assignment copied to another class records the assignment it was copied from.

A score is keyed by student and assignment.
Its status is scored with a value, missing, or excused.
Late is a separate flag because a late paper still has a score.
The value is interpreted through the score type of the assignment and normalized to a percent by the domain layer.
What a late paper counts for depends on the class: the grading policy may dock it, and the flag is what says whether the deduction applies.

A grading policy belongs to a section and holds the course grade mode (total points or weighted categories), optional letter and mastery scale references, the standards aggregation rule, how missing work is treated in the course grade and separately in standards rollups, what a late paper is docked, and rounding rules.

A report card belongs to one student and one term.
For each subject it stores a computed snapshot, an optional assigned grade, and an optional comment, plus an overall comment.
A draft report card recomputes live.
A finalized report card renders the stored snapshot until it is reopened.

A time block is one thing the class does at one time of day: a subject, a reason a student is out of the room, or something named in words such as lunch or homeroom.
It belongs to a class and says when it happens itself, as a recurrence: which weekdays or which day of a rotating cycle, how often those come round, the date it starts, an optional date it stops, and the dates it skips.
There is no timetable row above it; a block that repeats on Monday, Wednesday and Friday is one block, and moving a semester's worth of lessons is one edit to one row.
Two fields decide what a block means to every figure derived from it: who it is for, the whole class or named students, and whether those people are in the room.
The four combinations are the class itself, the class away from the room, a student pulled out, and a group working in the room.

A day plan is what is different about one date in one class: whether the school was closed, whether the class was not meeting, a note, and an optional shift of the rotating cycle.
It is keyed by class and date rather than carrying an id, so two computers that both wrote something about the same Tuesday converge on one Tuesday.
The two ways a day can be empty are stored apart because only a closure passes a repeat's turn on: a class that went on a trip while the school was open did not stop the rotation, and a snow day did.

A pullout is a reason a student leaves the room, such as speech, resource room, or a band lesson, with an optional number of minutes a week the paperwork requires.
It is a list the class keeps, like its categories, so the rail beside the week groups by it and minutes missed can be cut by it.

A rotation is the cycle a class runs on, where it runs one: how many days are in it, what the school calls each of them, and one date pinned to one day of the cycle.
A class has one rotation or none, and a class on an ordinary week says so by having none.
Which day of the cycle a date is counts school days from the anchor, skipping weekends and closures, plus any one-off shift a day plan records.

A list is a column a teacher defines for themselves: a name, optional color and symbol, an optional note, and the kind of answer it takes.
The kind is one of a check mark, choosing from a set the class shares, a number with an optional unit, text on one line or several, a calendar date, a time of day, or naming one student or several.
Choosing and naming each carry a flag for whether more than one answer may be held, so a column that turns out to allow two clubs keeps every answer it had.
Lists belong to a class, and unlike the things above they carry no copy group id: a list is about where a child sits in one room, so a child in two of the teacher's classes has two independent answers.

A list option is one of the answers a choosing list offers, with a label, optional color and symbol, and a sort order.
Options are rows of their own rather than a list inside the column, so an answer points at an option by id: a teacher dragging Group 3 above Group 1 renames nothing and moves nobody, and removing an option a student still holds is refused rather than leaving an answer pointing at nothing.

A list entry is one student's answer on one list, keyed by list and student so two computers that both wrote one converge on one row.
It carries the moment it was last set, because what a list records is the change — the day she was made star student, the day the slip came back — rather than when the column was first filled.
The answer is read through the same kind the column declares, so an answer of the wrong shape for its column is refused.
A missing row means the teacher has not looked, which is what keeps "eighteen slips in, six not asked yet" sayable.
An answer reaches the roster twice and the two behave oppositely: losing the child whose answer it is takes the row, while losing a child the answer names strikes the name out and keeps the row, because the buddy column still applies to Maya after Sam leaves.

## Kept in several classes

A class owns everything it teaches with, so one thing kept in several classes is real rows per class, linked.
Assignments, tests, test sessions, pullouts, rotations, day plans and time blocks each carry an optional copy group id, and rows sharing one are the same thing in different classes.
Editing any member edits the group; a group with one member left in it is dropped, because a group of one is not a group.
A copy is resolved against the class it lands in by the name a teacher reads rather than by id, so a block or an assignment in another class names that class's own subject, and a class with nothing by that name is said to be unavailable rather than being given something that nearly fits.

## Grade derivation

Every score is first normalized to either excluded or a percent between zero and one.
A scored paper marked late is docked first, by the class's late penalty, so everything downstream reads what the work counts for rather than what was typed.
The penalty is a number of points or a percent of what the assignment is worth; it never takes a score below zero, and what it reports as taken off is what actually came off.
Levels and complete or incomplete are not quantities and are never docked, and a paper marked missing is answered by the missing treatment instead.
Excused scores are excluded everywhere.
Scores on assignments that do not count toward the grade are excluded everywhere.
Scores due before the enrollment start of the student are excluded.

The course grade in total points mode divides earned points by possible points across counted, non-extra-credit assignments, then adds extra credit earned to the numerator only.
Missing work is treated per the policy: zero, excluded, or a floor percent.
In weighted categories mode each category computes its own total points percent, drops its configured number of lowest scores (missing zeros are droppable), and the category percents are combined by weight.
Weights are renormalized across categories that have at least one counted score so an empty category never caps the grade.

Standards rollups answer what a student can do, so they use per-assignment percents rather than points, and assignments of different sizes count equally.
Extra credit assignments are excluded from standards rollups.
Missing work is excluded from standards rollups by default because a missing paper is not evidence; a policy toggle can count it as zero.
Contributing percents are ordered by due date, then assigned date, then creation time.
The aggregation rule is one of mean, most recent n, highest n, or decaying average.
Decaying average with factor f starts at the first percent and then for each later percent s computes r = previous r times (1 - f) plus s times f; the default factor is 0.65.
A rollup with no contributing scores reports no evidence, never zero.
The rollup carries the count of contributing scores, the list of contributions, and the running series so the interface can explain the result and draw trends without recomputing.

Rounding is applied before a percent is matched against a letter or mastery scale, using the decimal count and rounding mode from the policy.

## Deferred

Points split across standards within one assignment.
Attendance.
Curving, replaced by a bulk add points action.
Score change history.
Multi-device sync.

## A class as a unit

Because a class owns its subjects, standards, categories, and scales, a class can be lifted out whole.
One bundle type carries the class, the things it owns, and copies of the grading periods it points at.
Duplicating a class, saving one to a file, and opening a file all go through that one pair of functions in `src/domain/transfer`, so a template can never carry less than a duplicate does.
Everything the class owns takes a fresh id when a bundle lands, so the same file can be opened twice.
Students are matched by name, so re-opening a class does not double the roster.
