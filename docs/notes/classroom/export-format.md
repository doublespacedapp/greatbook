---
title: The Google Classroom grade export
---

## Why the file and not the API

Google Classroom has a perfectly good API, and this app does not use it.

Every `classroom.*` OAuth scope is sensitive, and there is no narrow, non-sensitive one — no `classroom.file` answering to `drive.file`.
Using any of them means OAuth app verification, a privacy policy and homepage, possibly an annual security assessment, and, under Google Workspace for Education's third-party access controls, a district administrator allowlisting the OAuth client id before a teacher's consent counts at all.
A blocked teacher gets `Error 400: admin_policy_enforced` or `access_not_configured`, and there is nothing the app can do about it.

That is the opposite of the reasoning written into `src/premium/config.ts` about why `drive.file` is the only scope this app asks for.
Requesting Classroom scopes from the same project would also put the shipped Drive feature behind a review it does not currently need.

The export a teacher can already download carries the roster, the assignments with what each is out of, and every mark — for no scope, no client id, no review, and no network code.
The cost is one download before each import, and two fields the file does not carry.

## Where a teacher finds it

There is no class-level export button, and the Grades tab has none either, which is where a teacher looks first.
The download sits on an assignment: Classwork, open an assignment, and the gear on the student work page offers "Copy all grades to Google Sheets", "Download all grades as CSV" and "Download these grades as CSV".
"All grades" means the whole class across every assignment, so any assignment is as good as another as a way in; "these grades" is that one assignment only.
A class with no assignments yet has nowhere for the menu to live, and so nothing to export.

That path is what `setup.classroomImport.description` and `firstRun.classroom.where` say, and it is the sentence to keep true if Google moves the menu.

## What the file does not carry

- Turn-in state. Nothing says whether a paper was handed in, so nothing is ever inferred as Missing.
- The late flag. `Score.late` is left at whatever the teacher set, and a re-import does not clear it.

Both are read off `StudentSubmission.state` and `.late` in the API, and neither appears in a grade download.
If a real export turns out to have a status column, `readMark` and `ClassroomCell` are where it would go.

## How it reads a file

Google does not document the column layout anywhere this app can rely on, and there is more than one shape.
So `fromClassroomCsv` reads by shape rather than against a fixed list of headings: some columns are recognized as being about the student, the rows above the roster are recognized as saying what each assignment is out of and when it was due, a few columns are recognized as totals and skipped, and everything left over is an assignment.

`all-grades.csv` and `single-assignment.csv` under `tests/fixtures/classroom/` are hand-written and stand for shapes nobody here has downloaded.
`real-export.csv` follows a real one, written down in full below.
What is still unproved is the single-assignment download, "Download these grades as CSV": get one, anonymise it, and replace that fixture with it.

## The layout, from a real download

A teacher's export of a real course, seen 2026-09-10, is laid out like this:

```
Last Name,First Name,Email Address,"""The Wind in His Mustache"" Essay",Lebanon ,Reading Blooket,Reading Blooket,...
Date,,,,,,,"Oct 10, 2025",...
Points,,,,,,,100.0,
Alvarez,Adrian,35aaalvarez@example.org,,,8,9,95,
```

`tests/fixtures/classroom/real-export.csv` is that file with the names and addresses replaced and most of its forty-five assignments dropped.
The columns, the two rows above the roster and their wording are as they came.
It carries no marks, because the course it came from had none entered, so the fixture's marks are written in.

What that settles:

- There are two rows above the roster, not one: `Date` and `Points`, each naming itself in the Last Name column and blank across the rest of the student columns. Before this file was seen only an unnamed points row was recognized, so both of these were read as students, one of them called Date, and no assignment got its points or its due date. `readMetaRows` reads any run of such rows and stops at the first row that is a student.
- A due date is in the Date row as `Oct 10, 2025`, not in the heading. `readDate` takes that, ISO, and `10/10/2025`.
- What an assignment is out of is in the Points row as `100.0`. Nothing was in a heading as `(out of 20)`; that reading is kept as a fallback and costs nothing.
- There is an `Email Address` column, so a student survives a rename.
- Most assignments have neither points nor a date: an ungraded Classroom assignment carries neither. Those import with no `pointsPossible`, and the dialog's fallback date.
- Two assignments can share a title, in this class twice over, and titles carry inner quotes and trailing spaces.
- Nothing names the course, and there is no overall or total column at all, so the dialog's fall back to the file name is the only answer.

Still unanswered, because this file has no marks in it: what an ungraded, missing or excused cell holds.
Blank is treated as not graded and writes nothing, which is the safe reading; anything else lands in the plan's `skipped` list and is counted for the teacher rather than dropped.

One known sharp edge: `parseDelimited` in `src/domain/frameworks/from-csv.ts` decides comma against tab from the first physical line, so a quoted newline inside a heading would confuse it.
No export seen so far has one.

## Where the code is

- `src/domain/classroom/sheet.ts` — the neutral shape every reader targets, like `frameworks/node.ts`.
- `src/domain/classroom/from-csv.ts` — the reader.
- `src/domain/classroom/plan-import.ts` — `planClassroomImport` works out every change and touches nothing; `applyClassroomImport` writes a plan into a draft. The same split as `frameworks/to-standards.ts`.
- `src/ui/setup/class-panel.tsx` — the way in. Under Class, not Students: a grades download brings the assignments and the marks with it, so it belongs beside Import template, the other thing that fills a whole class at once.
- `src/ui/first-run/first-run.tsx` — the same file offered on the class step of first run. It fills the roster box, so names go through the same correctable split a pasted column gets, and the assignments are applied at the end of `finish` because a grading period, a subject and a category have to exist first.
- `src/ui/setup/classroom-import-dialog.tsx` — the dialog, modeled on `standards-import-dialog.tsx`. Re-plans against the live gradebook inside `commit`, so a stale preview can never be applied, and one import is one undo step.

Matching, in both cases the same two steps the standards import uses:

- Students: the recorded download link, then first and last name within the class. A name match writes the link, so it is only ever guessed once.
- Assignments: the recorded link, then the title within the class. The title fallback is what stops a teacher who typed an assignment in by hand ending up with two of it.

A grade download has no assignment ids, so a rename in Classroom looks like new work.
Nothing clever is attempted: the assignment that has gone missing is named in the dialog, the teacher ticks the column that is really the same thing, and their answer is written into `source.externalId` and never asked again.
