---
title: Text pass sheet 6, Setup and imports
---

Proposed wording for `src/copy/setup/*.ts` and `src/copy/imports.ts`.
The Categories panel and the calendar's part of Setup are included; the calendar's own rows are on sheet 3.
Strings not listed stay as they are.
Applied on 2026-11-30.

Six rows fix a plural that was wrong and two add a missing full stop; they are from `docs/notes/copy/consolidation-backlog.md`.

## Class and grading periods

| Key                        | Before                                                                                 | After                                                                      | Note                                      |
| -------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------- |
| `class.contents`           | 1 students, 1 assignments, 1 subjects, 1 standards.                                    | 1 student, 1 assignment, 1 subject, 1 standard.                            | Plural fix                                |
| `class.classroomBody`      | Bring your class list, assignments and grades in from a Google Classroom download.     | Imports students, assignments and grades from a Google Classroom download. |                                           |
| `class.deleteClass`        | Delete this class                                                                      | Delete class                                                               |                                           |
| `class.deleteBody`         | This removes 1 students, 1 assignments, and 1 scores.                                  | Deletes 1 student, 1 assignment, and 1 score.                              | Plural fix; Delete, since nothing is left |
| `class.deleteConfirm`      | Delete the class                                                                       | Delete class                                                               |                                           |
| `gradingPeriods.backwards` | A grading period has to end on or after it starts.                                     | A grading period must end on or after it starts.                           |                                           |
| `gradingPeriods.overlaps`  | These dates overlap "Quarter 2". Grading periods cannot share days.                    | These dates overlap "Quarter 2".                                           |                                           |
| `gradingPeriods.holdsFix`  | They are still there, and count toward no grading period until one covers their dates. | They are kept, outside any grading period until one covers their dates.    |                                           |
| `gradingPeriods.none`      | This class has no grading periods.                                                     | No grading periods yet.                                                    |                                           |

## Students

| Key                    | Before                                        | After                               | Note |
| ---------------------- | --------------------------------------------- | ----------------------------------- | ---- |
| `students.description` | 24 in Room 14. Already in order by last name. | 24 in Room 14. Sorted by last name. |      |
| `students.sorted`      | Sorted the class by last name.                | Sorted by last name.                |      |
| `students.addOne`      | Add one student                               | Add student                         |      |
| `students.addMany`     | Add many at once                              | Add several                         |      |

## Subjects and standards

| Key                                      | Before                                                                                                          | After                                                                          | Note       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------- |
| `subjects.usage`                         | 1 assignments · 1 standards                                                                                     | 1 assignment · 1 standard                                                      | Plural fix |
| `subjects.removeBody`                    | 3 standards and 12 assignments are filed under it, and they go too, along with the scores on those assignments. | Also removes 3 standards, 12 assignments, and the scores on those assignments. | Plural fix |
| `subjects.removeConfirm`                 | Remove it all                                                                                                   | Remove all                                                                     |            |
| `standards.none`                         | No standards for Math yet. Add one, or import a set.                                                            | No standards for Math yet.                                                     |            |
| `standardEditor.standardHint`            | Students get a level on it.                                                                                     | Students get a level.                                                          |            |
| `standardEditor.groupHint`               | Organizes the standards under it, with no level of its own.                                                     | Holds standards. No level of its own.                                          |            |
| `standardEditor.topLevel`                | Nothing (top level)                                                                                             | None (top level)                                                               |            |
| `standardEditor.useSubjectColor`         | Use the subject color                                                                                           | Use subject color                                                              |            |
| `standardEditor.moves` (second sentence) | 3 Math assignments will lose the tag.                                                                           | Removes the tag from 3 Math assignments.                                       |            |
| `standardEditor.usage` (unused)          | Not used by any assignment yet.                                                                                 | Not used yet.                                                                  |            |

## Categories

| Key                                             | Before                                                                                                                   | After                                                        | Note               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------ |
| `categories.standardsModeDescription`           | In Standards mode categories have no weights.                                                                            | No weights in Standards mode.                                |                    |
| `categories.weightedDescription`                | Room 14 grades by weighted categories: weights are shares of the total (120 right now) and do not have to add up to 100. | Weights are shares of the total (120), not percents.         | Class name dropped |
| `categories.weightedDescription` (blank weight) | A category with no weight counts as the average of the others (30 right now).                                            | A blank weight counts as the average of the others (30).     |                    |
| `categories.description`                        | Weights only matter if a class grades by weighted categories, set under Grading.                                         | Weights apply only with weighted categories, set in Grading. |                    |
| `categories.removedMoved`                       | Removed Quizzes. 1 assignments moved to Tests.                                                                           | Removed Quizzes. 1 assignment moved to Tests.                | Plural fix         |

## Grading

| Key                              | Before                                                                                | After                                                                      | Note |
| -------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---- |
| `grading.standardsModeBody`      | On, every score becomes a level and no percents or letter grades are shown.           | Every score becomes a level. No percents or letter grades.                 |      |
| `grading.totalPointsHint`        | Points earned out of points possible across everything that counts.                   | Points earned out of points possible.                                      |      |
| `grading.weightedCategoriesHint` | Each category is graded on its own, then combined using the weights under Categories. | Each category is graded alone, then combined by the weights in Categories. |      |
| `grading.latePenaltyNone`        | Nothing                                                                               | None                                                                       |      |

## Names for behaviors, contacts and lists

| Key                             | Before                                                 | After                                            | Note                                     |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------- |
| `behaviors.newBehaviorKind`     | Kind for the new behavior                              | Kind for new behavior                            |                                          |
| `behaviors.behaviorTaken`       | Room 14 already has a behavior called "Calling out".   | A behavior named "Calling out" already exists.   | Class name dropped                       |
| `behaviors.antecedentTaken`     | Room 14 already has an antecedent called "Transition". | An antecedent named "Transition" already exists. |                                          |
| `behaviors.consequenceTaken`    | Room 14 already has a consequence called "Reminder".   | A consequence named "Reminder" already exists.   |                                          |
| `contacts.newMethodPlaceholder` | Add a method                                           | New method                                       | The placeholder every other add row uses |
| `contacts.methodTaken`          | Room 14 already has a method called "Email".           | A method named "Email" already exists.           |                                          |
| `lists.newCategoryPlaceholder`  | Add a category                                         | New category                                     |                                          |
| `lists.categoryTaken`           | Room 14 already has a category called "Forms".         | A category named "Forms" already exists.         |                                          |
| `names.onRecordsFix`            | Change or remove those first, and it can go.           | Edit or remove those first.                      |                                          |
| `names.showRecords`             | Show them                                              | Show records                                     |                                          |

## Duplicating and templates

| Key                 | Before                                         | After                                | Note |
| ------------------- | ---------------------------------------------- | ------------------------------------ | ---- |
| `transfer.linkHint` | Editing in either class will change the other. | Edits in either class apply to both. |      |

## Google Classroom import

| Key                               | Before                                                                                                                                                                | After                                                                                                                                                  | Note                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| `classroomImport.description`     | In Google Classroom, open Classwork, open any assignment, then the gear on the student work page: Download all grades as CSV. Nothing changes until you press Import. | In Google Classroom: Classwork, any assignment, the gear on the student work page, Download all grades as CSV. Nothing changes until you press Import. |                       |
| `classroomImport.work`            | Assignments to bring in                                                                                                                                               | Assignments to import                                                                                                                                  |                       |
| `classroomImport.marks`           | 1 marks                                                                                                                                                               | 1 mark                                                                                                                                                 | Plural fix            |
| `classroomImport.outOfHelp`       | Leave "out of" empty and the largest mark in the column is used.                                                                                                      | Blank uses the largest mark in the column.                                                                                                             |                       |
| `classroomImport.pairTitle`       | Who is this?                                                                                                                                                          | Unmatched students                                                                                                                                     |                       |
| `classroomImport.pairHint`        | These students in the file are not in this class under these names. If one of them is already here under another name, say which.                                     | Not in this class under these names. Match any who are here under another name.                                                                        |                       |
| `classroomImport.absentFromFile`  | Brought in from Classroom before, and not in this file: Quiz 1, Quiz 2.                                                                                               | Imported before, not in this file: Quiz 1, Quiz 2.                                                                                                     |                       |
| `classroomImport.conflicts`       | 3 marks already here are different in the file                                                                                                                        | 3 marks here differ from the file                                                                                                                      |                       |
| `classroomImport.skipped`         | 3 cells were not a mark this app understands and are left out.                                                                                                        | 3 cells skipped: not a mark.                                                                                                                           |                       |
| `classroomImport.done`            | Brought in 5 changes from Google Classroom                                                                                                                            | Imported 5 changes from Google Classroom.                                                                                                              | Full stop; "1 change" |
| `imports.classroom.headingOnly`   | That file has a heading row and nothing under it                                                                                                                      | That file has only a heading row                                                                                                                       |                       |
| `imports.classroom.noNames`       | That file has no student names in it. Check it is the grades download from Google Classroom.                                                                          | That file has no student names. Use the grades download from Google Classroom.                                                                         |                       |
| `imports.classroom.noAssignments` | That file has no assignment columns in it                                                                                                                             | That file has no assignment columns                                                                                                                    |                       |
| `imports.classroom.noStudents`    | No students were found in that file                                                                                                                                   | No students found in that file                                                                                                                         |                       |
| `imports.classroom.notAMark`      | Not a mark this app understands                                                                                                                                       | Not a mark                                                                                                                                             |                       |

## Standards import

| Key                                      | Before                                                             | After                                      | Note                    |
| ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------ | ----------------------- |
| `standardsImport.file`                   | A file                                                             | File                                       |                         |
| `standardsImport.changeGrades`           | Change                                                             | Edit                                       | Edit, not change        |
| `standardsImport.everyGrade`             | Nothing checked means every grade.                                 | None checked imports every grade.          |                         |
| `standardsImport.plan` (second sentence) | This set was imported before; importing again updates it in place. | Imported before; this updates it in place. |                         |
| `standardsImport.done`                   | Imported 40 standards from Common Core                             | Imported 40 standards from Common Core.    | Full stop; "1 standard" |
| `imports.standards.packageEmpty`         | The package has no standards in it                                 | The package has no standards               |                         |

## Left alone on purpose

The rail, the field labels, "Add class", "Duplicate", "Export template", "Import template", "Always on.", "Sort A to Z", the status names, "No students yet.", "Add subject", "Add category", "Counts toward grade" and the three lines about it added last week, "Standards mode", "Course grade", "Missing work", "Counts as 0", "Does not count", "Late penalty", the two worked examples, "Levels and done / not done are never docked.", "Add level", "Add letter grade", the checkbox list in the duplicate dialog, "Keep mine", "Use the file's", "No assignments chosen.", "Everything in this file is already here.", "Nothing changes until you press Import." and the remaining file errors already follow the rules.
