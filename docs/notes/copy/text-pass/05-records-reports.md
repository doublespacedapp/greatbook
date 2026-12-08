---
title: Text pass sheet 5, Behaviors, Contacts, Benchmarks, Lists and Reports
---

Proposed wording for `src/copy/behaviors.ts`, `contacts.ts`, `benchmarks.ts`, `lists.ts`, `people.ts` and `report-card.ts`.
Strings not listed stay as they are; `people.ts` has no changes.
Applied on 2026-11-30.

## Behaviors

| Key                           | Before                                                   | After                                          | Note                         |
| ----------------------------- | -------------------------------------------------------- | ---------------------------------------------- | ---------------------------- |
| `grid.cell` (empty)           | Maya, Oct 14, nothing recorded                           | Maya, Oct 14, no records                       | Read by a screen reader only |
| `log.departed`                | Someone who has left                                     | Former student                                 |                              |
| `log.empty.title`             | Nothing recorded yet                                     | No records yet                                 |                              |
| `panel.addTitle`              | Record something                                         | Record behavior                                | The button's own words       |
| `panel.editTitle`             | Edit this record                                         | Edit record                                    |                              |
| `panel.whoAndWhen`            | Change the student or the date to record something else. | Choose another student or date to record more. |                              |
| `empty.noGradingPeriods.body` | Add your quarters or terms under Setup.                  | Add them in Setup.                             |                              |

## Contacts

| Key                           | Before                                    | After                     | Note                   |
| ----------------------------- | ----------------------------------------- | ------------------------- | ---------------------- |
| `log.departed`                | Someone who has left                      | Former student            |                        |
| `log.empty.title`             | No contacts logged yet                    | No contacts yet           |                        |
| `panel.addTitle`              | Record a contact                          | Record contact            | The button's own words |
| `panel.editTitle`             | Edit this contact                         | Edit contact              |                        |
| `panel.notePasteFailed`       | Nothing could be read from the clipboard. | No text on the clipboard. |                        |
| `empty.noGradingPeriods.body` | Add your quarters or terms under Setup.   | Add them in Setup.        |                        |

## Benchmarks

| Key                       | Before                                                                    | After                                                  | Note                         |
| ------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------- |
| `input.aboveMax`          | This benchmark goes up to 120                                             | Maximum is 120                                         |                              |
| `input.rangeAmbiguous`    | Type more letters to pick one range                                       | Type more letters to choose one range                  | Choose, not pick             |
| `outOf` (none)            | no ceiling                                                                | no maximum                                             | The panel's field is Maximum |
| `ownRangesHover`          | This session was scored against its own ranges: Low, On track             | Own ranges: Low, On track                              |                              |
| `gridColumn.hover`        | its own ranges / the test's ranges                                        | own ranges / benchmark ranges                          |                              |
| `panel.nameHint`          | The test, not one session of it.                                          | The benchmark, not one session.                        |                              |
| `panel.maxInvalid`        | The highest possible score has to be a number above zero.                 | Maximum must be a number above zero.                   |                              |
| `panel.topAboveMax`       | The top range starts above the highest possible score.                    | The top range starts above the maximum.                |                              |
| `sitting.noGradingPeriod` | A session belongs to the whole year, not a grading period.                | Sessions are not tied to a grading period.             |                              |
| `empty.noneBody`          | Set up a benchmark once, then add a session each time the class takes it. | Add a benchmark, then a session each time it is given. |                              |
| `empty.noMatch`           | Nothing matches                                                           | No matches.                                            | `common.nothingMatches`      |
| `empty.notGiven`          | "DIBELS" has not been given yet                                           | "DIBELS" not given yet                                 |                              |

## Lists

| Key                        | Before                                                   | After                                | Note |
| -------------------------- | -------------------------------------------------------- | ------------------------------------ | ---- |
| `empty.body`               | Add a list to record something about each student.       | A list holds one answer per student. |      |
| `taken`                    | This class already has a list called Lunch               | A list named Lunch already exists    |      |
| `choiceTaken`              | This list already has a choice called Hot                | A choice named Hot already exists    |      |
| `clipboard.nothingToPaste` | Nothing on the clipboard could be read as an answer.     | No answers on the clipboard.         |      |
| `clipboard.noSuchChoice`   | Lunch has no choice called Hot                           | Lunch has no choice named Hot        |      |
| `clipboard.noSuchStudent`  | This class has no student called Maya                    | No student named Maya in this class  |      |
| `clipboard.notANumber`     | Laps takes a number, and abc is not one                  | Laps takes a number, not abc         |      |
| `clipboard.notADate`       | Due takes a date, and abc is not one                     | Due takes a date, not abc            |      |
| `clipboard.notATime`       | Pickup takes a time, and abc is not one                  | Pickup takes a time, not abc         |      |
| `clipboard.notYesOrNo`     | Form takes Yes or No, and abc is neither                 | Form takes Yes or No, not abc        |      |
| `panel.colorForNewChoice`  | Color for the new choice                                 | Color for new choice                 |      |
| `panel.changingKindClears` | Changing this clears the 3 answers already in this list. | Clears 3 answers in this list.       |      |

## Reports

| Key                         | Before                                                  | After                      | Note                                      |
| --------------------------- | ------------------------------------------------------- | -------------------------- | ----------------------------------------- |
| `noStudents`                | Add students to this class under Setup.                 | Add students in Setup.     |                                           |
| `addReport`                 | New report                                              | Add report                 | Add is the verb on every button that adds |
| `noStandardsForBreakdown`   | No standards were tagged on this work.                  | No standards on this work. |                                           |
| `subject.noStandardsTagged` | No standards were tagged on this grading period's work. | No standards on this work. |                                           |
| `finalizedOn`               | Grades held as they stood on Oct 30.                    | Grades as of Oct 30.       |                                           |
| `comments.none`             | Nothing saved yet.                                      | No comments yet.           |                                           |
| `comments.save`             | Save the current comment to the bank                    | Save comment to bank       |                                           |

## Left alone on purpose

"Record behavior", "Record contact", "Save and record another", "Already recorded", the "Choose or add a …" pickers, "Choose a student", "Lasted (minutes)", "Add benchmark", "Add session", "Own ranges", "This session has its own", "Each range must start above the one below it.", "Add range above", "Not given yet", "No benchmarks yet", "Add list", "No lists yet", "Not set", the answer kinds, "Duplicate without answers", "Duplicate with answers", "Finalize", "Reopen", "Report card grade", "Overall level", "No graded work yet", "Nothing in these dates.", "Comments bank" and "Remove from bank" already follow the rules.
