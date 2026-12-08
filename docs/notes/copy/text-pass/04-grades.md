---
title: Text pass sheet 4, Grades
---

Proposed wording for `src/copy/grid.ts`, `scores.ts`, `assignments.ts`, `grading.ts`, `curriculum.ts` and `copies.ts`.
Strings not listed stay as they are; `grading.ts` and `curriculum.ts` have no changes.
Applied on 2026-11-30.

Three rows fix a plural that was wrong ("1 students", "1 scores", "1 assignments"); they are from `docs/notes/copy/consolidation-backlog.md`.

## The grid

| Key                         | Before                                               | After                       | Note                                |
| --------------------------- | ---------------------------------------------------- | --------------------------- | ----------------------------------- |
| `header.everyGradingPeriod` | Every grading period                                 | All grading periods         |                                     |
| `header.studentCount`       | 1 students                                           | 1 student                   | Plural fix; "24 students" unchanged |
| `clipboard.nothingToPaste`  | Nothing on the clipboard could be read as a score.   | No scores on the clipboard. |                                     |
| `cellHints.ariaLabel`       | What this cell will take                             | Accepted entries            | Read by a screen reader only        |
| `cellHints.scoreAriaLabel`  | What this score counts for                           | Score details               | Read by a screen reader only        |
| `cellHints.typeTitle`       | You can type                                         | Type                        | Heading beside "Keys"               |
| `cellHints.typed.percent`   | A percent                                            | Percent                     |                                     |
| `cellHints.typed.level`     | A level from 1 to 4                                  | Level 1 to 4                |                                     |
| `cellHints.typed.levelName` | A level by name                                      | Level name                  |                                     |
| `cellHints.typed.late`      | Handed in late                                       | Late                        |                                     |
| `cellHints.typed.clear`     | Clear the score                                      | Clear score                 | The cell menu's words               |
| `display.noScale`           | This class has no level scale, so nothing is shaded. | No level scale to shade by. |                                     |
| `empty.noMatch`             | Nothing matches these filters                        | No matches.                 | `common.nothingMatches`             |
| `empty.noAssignmentsBody`   | Add the first assignment and scores can go in.       | Add one to enter scores.    |                                     |
| `standardPicker.search`     | Search by code or name                               | Search                      | `common.search`                     |
| `standardPicker.none`       | No matching standard.                                | No matches.                 | `common.nothingMatches`             |

## The assignment panel

| Key                            | Before                                                                      | After                                                              | Note                            |
| ------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------- |
| `assignment.rescoreTitle`      | Change how "Quiz 3" is scored?                                              | Convert scores for "Quiz 3"?                                       | The button already says Convert |
| `assignment.rescoreBody`       | 18 scores marked in points will be converted to percent.                    | Converts 18 scores from points to percent.                         |                                 |
| `assignment.rescoreCoarse`     | Each score keeps the grade it earned. The marks behind it do not come back. | Each score keeps its grade. The original marks cannot be restored. |                                 |
| `assignment.rescoreCleared`    | 2 scores cannot be carried across and will be erased.                       | 2 scores cannot be converted and will be erased.                   |                                 |
| `assignment.totalChanged`      | 18 scores are already marked and will be out of the new total.              | 18 existing scores will be out of the new total.                   |                                 |
| `assignment.deletedWithScores` | Deleted "Quiz 3" and 1 scores.                                              | Deleted "Quiz 3" and 1 score.                                      | Plural fix                      |

## Score entry

| Key                    | Before                              | After                                 | Note             |
| ---------------------- | ----------------------------------- | ------------------------------------- | ---------------- |
| `input.outOfZero`      | Marks must be out of more than zero | Total must be more than zero          |                  |
| `input.levelAmbiguous` | Type more letters to pick one level | Type more letters to choose one level | Choose, not pick |

## The assignments list

| Key              | Before                                                      | After                                 | Note                    |
| ---------------- | ----------------------------------------------------------- | ------------------------------------- | ----------------------- |
| `total`          | 1 assignments                                               | 1 assignment                          | Plural fix              |
| `hideScores`     | Hide the scores                                             | Hide scores                           |                         |
| `showScores`     | Show every score                                            | Show all scores                       |                         |
| `empty.noMatch`  | Nothing matches.                                            | No matches.                           | `common.nothingMatches` |
| `empty.none`     | No assignments yet. Add the first one and scores can go in. | No assignments yet.                   |                         |
| `nobodyEnrolled` | Nobody was in the class when this was due.                  | No students enrolled on the due date. |                         |

## One assignment in several classes

| Key                 | Before                                         | After                                  | Note                         |
| ------------------- | ---------------------------------------------- | -------------------------------------- | ---------------------------- |
| `noSubject`         | Does not teach Math                            | No Math                                | Why a class cannot be chosen |
| `noCycle`           | Runs no cycle                                  | No cycle                               |                              |
| `otherCycle`        | Runs a 6-day cycle                             | 6-day cycle                            |                              |
| `noBenchmark`       | Has not set DIBELS up                          | No DIBELS                              |                              |
| `removeBody`        | 12 scores recorded there will be erased.       | Erases 12 scores recorded there.       |                              |
| `removeBodyResults` | 12 results recorded there will be erased.      | Erases 12 results recorded there.      |                              |
| `deleteBody`        | 12 scores recorded in Room 14 will be erased.  | Erases 12 scores recorded in Room 14.  |                              |
| `deleteBodyResults` | 12 results recorded in Room 14 will be erased. | Erases 12 results recorded in Room 14. |                              |

## Left alone on purpose

"Show grades as", "Class average", "Extra credit", the score counts line, "A grade covers one subject at a time.", "Pasted 3 scores.", the key and code names, the cell menu, "Display", "Shade cells by level", "Show editor controls", "No assignments yet", the assignment panel's field labels, "Counts toward grade", "No standards for this subject yet.", the score-entry instructions ("Enter points out of 10, M for missing, or X for excused" and the lines like it), the distribution ranges, the scale and date validation lines, and "No level scale" already follow the rules.
