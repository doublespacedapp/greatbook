---
title: Plan, a second way of reading the Calendar
---

# Plan, a second way of reading the Calendar

Built. This note is what was decided and why; what it says in the present tense is in the app.

## What it is for

A teacher's week has two halves the app can already hold and one it cannot.
The Calendar says _when_ the class meets: a `TimeBlock` is a recurring slot with a topic and a rhythm, and `scheduleForDay` resolves it into concrete occurrences.
The Grades tab says what work was _given_: an assignment with a subject, a due date and standards.
Nothing says what the class is _doing_ in a particular block on a particular day, which is the thing a teacher writes down most often and the one artifact an administrator asks for by name.

Plan is that, and it is not a tab.
It is a second way of reading the Calendar, chosen from a Show dropdown beside the Day / Week / Month switch, because the two are the same blocks on the same dates and a teacher should not have to decide which tab Tuesday is in.

Mockups: `docs/ux/canvas/PlanWeek.dc.html`, `PlanLesson.dc.html`, `PlanDay.dc.html`, `PlanMonth.dc.html`, generated from `docs/ux/canvas/src/plan.mjs`.

The first two still describe the app.
`PlanDay` and `PlanMonth` do not: both spans were rebuilt after they were drawn — see Phase 4 — and the artboards show the shapes that were replaced, a day of read-only rows beside a rail and a month listing objectives over seven columns the app has never had.
Read them as the record of a decision that was taken and then changed, not as a picture of the screen.

## The two rules about what Plan leaves out

Anything the class is out of the room for is not drawn.
Recess, lunch and the walk down to Art are on the Schedule, where the question is where everybody is.
Plan shows the blocks this teacher is teaching and nothing else.

Students being pulled out are not drawn either, for the same reason.
Who is in speech on Tuesday is a fact about the schedule, and the Schedule mode already has a rail for it.

A block the teacher is in the room for but does not plan — homeroom, pack-up — draws as one muted line, so the day keeps its shape without giving space to a block nobody writes about.
The rule that decides this: a block with a subject gets a card, everything else gets a line.

## Why it is a mode and not a tab

The Schedule draws time to scale, so a block is as tall as it is long.
Plan draws a table, so a card is as tall as its writing.
That is the whole reason one week needs two drawings: to scale, homeroom gets twenty minutes of height and Math gets sixty-five, which puts the space where the time is rather than where the writing is.

The Show control is a labeled dropdown rather than a second segmented switch.
Two segmented controls side by side in one bar is the near-miss `calendar-existing-parts.md` already rejected once, and the span and the mode are not the same kind of question.

The mode is orthogonal to the span, so it has to work in all three, and the three are three different jobs rather than three sizes of one.
Week is the planbook: a table of cards to be scanned, five days at a time.
Day is the page the writing is done on, with the boxes in the page rather than behind a press.
Month answers the one question neither can, which is how far ahead the planning actually goes.
See Phase 4, which is where that stopped being a claim and became three files.

## The scope trap, and the one control that closes it

The Calendar's block editor changes Math on _every_ Tuesday of the year; a plan changes _one_ Tuesday.
Those are opposite scopes over the same box on the screen, and merging them carelessly is how a teacher writes Monday's lesson and finds it on all thirty Mondays.

The answer decided on was a band under the panel's heading saying "This Tuesday only", with a link to "Edit Math on every Tuesday" that opens the existing block panel.

**That band was never built.**
Its words are still in `src/copy/calendar.ts` — `plan.thisDayOnly` and `plan.editTheBlock`, beside `plan.moveOn`, `plan.moveNowhere` and `plan.moved`, which are dead for the same reason — and nothing in `src/` reads any of them.
What stands in for it today is that each surface names its date: the panel's heading, and the day's toolbar.
Left here as the open question it is rather than quietly dropped, because the risk it was written against is real.

## The model: a Lesson

One new entity, keyed by the block and the date rather than by an id of its own.

```ts
// src/domain/schema/plan.ts (new file)
export const Lesson = z.object({
  key: LessonKey, // `${timeBlockId}:${date}`
  sectionId: SectionId,
  timeBlockId: TimeBlockId,
  date: CalendarDate,
  // Three boxes rather than one, because those are the three a lesson-plan template
  // already asks for. Plain strings rather than NonEmptyString, the call DayPlan.note
  // makes: a teacher emptying a box is nothing happening, not a document that will not
  // parse.
  objective: z.string().optional(),
  // There was a third box, for homework. It went before this shipped: homework a teacher
  // sets is an assignment, and assignmentIds below already names those.
  activities: z.string().optional(),
  // An array on the row, the way an assignment and a benchmark already name their
  // standards. There is no join table in this document.
  standardIds: z.array(StandardId).default([]),
  // The work set at this meeting. Named explicitly rather than derived from
  // assignedDate, because the request was assignments per *block* and a class can have
  // two Math blocks in one day.
  assignmentIds: z.array(AssignmentId).default([]),
  createdAt: Instant,
})
```

`LessonKey` is the sixth compound key in `src/domain/ids.ts`, for the reason the other five have one: a class has one Tuesday Math, so two computers that both wrote a plan for it have to come back to one row.

What is deliberately not on the row:

The day note is not here.
It is `DayPlan.note`, which already exists and is already written by the Calendar, and Plan edits that same row.
A second note field would mean a teacher writing "picture day" in one mode and not seeing it in the other.

No benchmark link.
A `BenchmarkWindow` already carries `givenDate`, so a screener falling on a date is derivable; the panel offers "Give a screener" and opens the existing window panel with the date filled in.

No `copyGroupId`.
Every other cross-class join in this app is live and a lesson cannot be, because two classes meet the same subject on different dates.
Copying a lesson is a one-way copy and the panel has to say so.

## What a delete owes the plans

The reference table in `src/domain/schema/references.ts` says what a dangling plan should
become, and the merge reads it -- but a teacher deleting something in front of them never
goes through the merge, so the delete actions do it themselves.
That is the arrangement every other cascade in this app already has, and it matters more
here than it would for a row nothing checks: a plan naming a block, a standard or an
assignment the document does not have is refused by `checkReferences`, so a missed cleanup
is not an untidy document but a gradebook that saves and then will not open.
The four helpers are at the top of `src/store/actions/plan.ts` and are called from
`removeAssignment`, `removeStandard`, `removeBlock`, `removeBlocksForSubject` and
`removeScheduleForSection`.

## Phase 1 — the row

Pure model work, no screen. Each bullet is its own commit.

1. `src/domain/ids.ts` — `LessonKey` and `lessonKey(timeBlockId, date)`, beside `dayPlanKey`.
2. `src/domain/schema/plan.ts` — the entity above; export from `src/domain/schema/index.ts`.
3. `src/domain/schema/gradebook.ts` — `lessons: entityMap(Lesson)` in `GradebookShape` and `lessons: true` in `everyEntityMap`; neither compiles without the other. Add the key check beside the one `checkSchedule` does for `dayPlans`.
4. `src/domain/defaults.ts` — `lessons: {}` in `emptyEntityMaps`, which is what `src/persistence/legacy.ts` relies on.
5. `src/domain/schema/references.ts` — four declarations: to `sections` (`refused: false`, as `dayPlans` does), to `timeBlocks` (`takesTheRowWithIt`), to `standards` and `assignments` (both `withoutTheId`).
6. `src/persistence/migrations/index.ts` — the map is added by the step that produces version 20, rather than by a version 21 of its own. Version 20 had not shipped: v0.9.3 is a version 19 document, so no gradebook anywhere had been stamped 20 and would therefore skip the step. Once a version has gone out, a map added to it is a map no migration will ever fill in, because `migrate` runs no step when the stored version already matches — so the next one after this has to be 21.
7. `tests/domain/a-gradebook-with-something-everywhere.ts` — two lesson rows, or every map sweep goes vacuous.
8. `src/store/actions/plan.ts`, `src/store/selectors/plan.ts`.

One supporting change in `src/domain/compute/schedule.ts`: export `nextMeetingAfter(gb, sectionId, blockId, date)`, built on the existing internal `fallsOn`, bounded to a 400-day forward walk.
Phases 3 and 6 both need it and it belongs where recurrence is already decided.

## Phase 2 — the mode and the week

No tab registration at all, which is most of what this phase would otherwise have been.
`TabKey`, `TAB_STARTS_ON`, `tabSpecs` and the `View` union are untouched.

- `src/store/ui-prefs-store.ts` — a `calendarMode: 'schedule' | 'plan'` pref, added to `partialize`, with a version bump and a `migrate` block (not `merge`, which is only for shape repairs).
- `src/ui/calendar/calendar-view.tsx` — the Show control in the toolbar, and the mode chosen there picking which body to draw. The existing day/week/month state stays exactly as it is.
- `src/ui/calendar/plan/plan-week.tsx`, `plan-day.tsx`, `plan-month.tsx`, `plan-shared.ts`, `lesson-panel.tsx`, `lesson-fields.tsx`.
- Strings go in `src/copy/calendar.ts` under a `plan` group, not a new copy file, because this is the Calendar tab. Grep `src/copy` before inventing a label.

The day note in every span is the same `DayPlan.note` row the Calendar already writes, with the interaction `src/ui/calendar/day-marks.tsx` already uses: blur writes, Enter writes and closes.

## Phase 3 — assignments from a lesson

The panel gains an Assignments section and an Add assignment button that opens the existing `AssignmentPanel` through its existing host, pre-filled with `sectionId`, `subjectId` from the block's topic, `assignedDate` as the lesson's date, and `dueDate` as `nextMeetingAfter(...)` — due next class.
That default is the reason this link is worth building: it is the one thing the app knows and the teacher would otherwise work out by counting on a calendar.
On save the new id goes onto `assignmentIds`.

Separately and read-only, the panel lists assignments _due_ on this date in this block's subject, from `selectAssignments`.
Given here and due here are different facts and the screen must not conflate them.

## Phase 4 — the day and the month

Both were built thin first — the day as one column of the week drawn wider, the month as a list of objectives — and both were rebuilt once it was clear that made them zoom levels rather than spans of their own.
Each span is its own file now: `plan-week.tsx`, `plan-day.tsx`, `plan-month.tsx`, over `plan-shared.ts`.

Day: the page the plan is written on.
One row per meeting, with the objective, the activities, the standards and the work editable in place; no panel, because a panel over the day would cover the very date it is about.
A row with writing in it opens by default and an empty one is a single line until it is asked for, so a day of blocks can be read as well as written on; Done closes one again.
Leaving a box writes it, which is what the day note does and for the same reason — the boxes are the page, so there is nothing to pass through, and a Save button per meeting would be one per block down the screen.
The panel keeps its draft-until-Save for the opposite reason, and that one difference is the whole shape of `lesson-fields.tsx`, which both surfaces draw their fields from.

There is no rail of facts and no Print for a substitute.
"Next Math" and the grading period stay in the panel on the week: the day is a surface being written on, and a row per block repeating them is furniture between the boxes.

Month: how far ahead the planning goes.
A date says how much of itself is planned — a dot per meeting and the figures under them — rather than listing objectives, which overflowed a date with seven blocks and made finding the edge of the planning a matter of reading twenty-five cells of prose.
What counts as planned is `lesson !== undefined`: `dropIfItSaysNothing` deletes a row that says nothing, so the row existing _is_ the answer, and activities alone or an attached quiz alone counts.
Each dot is its meeting: coloured by the block, filled when planned and hollow when not, named on its hover, and a press opens that meeting on the day.
Closed days are drawn closed and the dates either side of the month draw their number alone.
The run-of-dates drag is shared with the Schedule's month through `use-date-run.ts`, so Mark day works here too — it did not, and the button silently marked whatever date the month was anchored to.

The month cannot move a plan, and that is settled rather than missing: a press in a cell already means "start a run of dates", and `movePlanTo` needs a target meeting, which a date does not name.
Plans move on the day and the week, where there are whole cards to drag.

## Phase 5 — standards, and giving a screener

Standards on a lesson, using `StandardPicker` from `src/ui/grid/standard-picker.tsx` unchanged, constrained to the block's subject the way an assignment's are.

The benchmark link and only this much of it: a date carrying a `BenchmarkWindow` shows it, and the panel offers "Give a screener", opening the existing `window-panel.tsx` with `givenDate` set.
Derived from `givenDate`, nothing stored on the lesson.
No coverage view.

## Phase 6 — moving and copying

Move to the next meeting.
The commonest thing a teacher does to a plan: the lesson did not finish, so it slides.
Move the row to `nextMeetingAfter`, and if that meeting already has a plan, push that one along too, stopping at the first meeting with no plan.
The chain terminates naturally, which is what a teacher means by "everything shifts a day", and it is one undoable commit with a toast from `use-undo-toast.ts` whose sentence names what else moved rather than only what was asked for.

What moves is the writing — objective, activities, homework, standards.
What stays is whatever the date owns: an assignment due that day does not move, because it did not.

This rule is worth a dev-only case harness showing every shape of chain, for the reason a previous feature needed one: a green suite did not catch the defect a page of cases did.

Copy to other classes.
`ClassPicker` in the panel, copying the three fields onto the same date in each chosen class, into the block whose subject matches by name — the by-name resolution `src/domain/copies.ts` already uses.
A one-way copy, not a live join, and the panel says so.
Classes with no matching block on that date are named in the result rather than silently skipped.

## Premium

Recommend free, flagged for a decision rather than assumed.
Nothing is premium today except Google Drive as a copy destination, so a paid Plan would be the first `PaidOnly` outside Settings.
If it is made paid later, the decision is read once at store construction in `src/store/create-stores.ts` and the component reads the derived list, never the license.

## Verification

- `tests/domain/plan.test.ts` — the key round-trips; references cascade when a block, a standard and an assignment go; the chain shift in every shape, including one that runs past the end of the schedule.
- `tests/persistence/migrations.test.ts` — a v20 document built by hand _without_ a `lessons` map opens at v21. Built by hand, or it passes vacuously because the fixture already has the field.
- `tests/ui/calendar-plan.test.tsx` — the Show control switches the body; the week draws only the blocks the teacher teaches; a plan saves and reads back; the day note written in Plan shows in Schedule; adding an assignment from a lesson defaults its due date to the next meeting.

Run with `pnpm vitest run --maxWorkers=2 tests/... > out.txt 2>&1; echo $?` — the default worker count is flaky here, and a piped vitest exits 0 whatever happened.
Gate on `pnpm check` before pushing, with `.env.local` hidden so premium tests match CI.

Then a walk in the real app, because jsdom cannot reach the layout: a script in `scripts/` that switches Show to Plan, writes a plan, sets an assignment from it and reads the due date back.
It must wait for the tab's lazy chunk rather than sleeping after the tab click.
