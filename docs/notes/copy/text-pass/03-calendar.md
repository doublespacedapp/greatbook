---
title: Text pass sheet 3, Calendar
---

Proposed wording for `src/copy/calendar.ts` and `src/copy/dates.ts`.
Strings not listed stay as they are.
Applied on 2026-11-30.

## Two places this differs from the samples approved

"Who it is for" was approved as "Students".
That section of the block panel already has a row labeled Students, and also holds the place, the teacher and the other adults, so the sheet proposes "People".

"How often" was approved as "Every".
The word Every already sits beside the number under that label ("Every 2 weeks"), so the sheet proposes "Interval" for the label.

## Words made the same as elsewhere

Taking a block off is "Remove", the word the toast after it already uses, and changing one is "Edit", per `docs/copy.md`.
The place, teacher and adult words match the table columns approved on sheet 2.
A search box says "Search".
An add button has no article ("Add block", "Add standard" are the existing pattern); "Add a filter" from sheet 2 becomes "Add filter" with this batch.

## The calendar

| Key                    | Before                                                                | After                                  | Note             |
| ---------------------- | --------------------------------------------------------------------- | -------------------------------------- | ---------------- |
| `empty.title`          | Nothing on the calendar yet                                           | No blocks yet                          |                  |
| `nothing.nothingSetUp` | Nothing set up                                                        | No blocks                              |                  |
| `block.takeOffDay`     | Take this block off Tuesday                                           | Remove from Tuesday                    |                  |
| `behaviors.opens`      | Press to edit this in Behaviors                                       | Edit in Behaviors                      |                  |
| `behaviors.noTime`     | No time noted                                                         | No time recorded                       | The table's word |
| `others.hint`          | Shown behind this class's own blocks, and not counted in its minutes. | Not counted in this class's minutes.   |                  |
| `others.from`          | From Room 12. Switch to that class to change it.                      | From Room 12. Edit it in that class.   |                  |
| `dropped.skipIt`       | Reading skipped this once                                             | Reading skipped once                   |                  |
| `dropped.moveTheRest`  | Reading moved on a week, and every one after it                       | Reading and all following moved a week |                  |
| `dayNote`              | A note about this day                                                 | Day note                               |                  |

## Plan

| Key                    | Before                                                                | After                                  | Note                    |
| ---------------------- | --------------------------------------------------------------------- | -------------------------------------- | ----------------------- |
| `plan.dayNote`         | A note about this day                                                 | Day note                               |                         |
| `plan.findWork`        | Search the assignments                                                | Search                                 | `common.search`         |
| `plan.noWorkMatches`   | No matching assignment.                                               | No matches.                            | `common.nothingMatches` |
| `plan.moveNowhere`     | No later meeting to move this to                                      | No later meeting                       |                         |
| `plan.moved` (one)     | Moved to Thursday. One later plan moved with it.                      | Moved to Thursday, with 1 later plan.  |                         |
| `plan.moved` (several) | Moved to Thursday. 3 later plans moved with it.                       | Moved to Thursday, with 3 later plans. |                         |
| `plan.empty.title`     | Nothing planned yet                                                   | No plans yet                           |                         |
| `plan.empty.body`      | Choose a block to say what the class is doing.                        | Choose a block to plan it.             |                         |
| `plan.noBlocks.body`   | Plan reads the blocks on the schedule. Add one and it will show here. | Add a block in Schedule first.         |                         |
| `plan.moveThis`        | Drag to move this plan                                                | Drag to move                           |                         |

## The block panel

| Key                     | Before                                                                 | After                                 | Note            |
| ----------------------- | ---------------------------------------------------------------------- | ------------------------------------- | --------------- |
| `panel.notASchoolDay`   | Pick a school day. A block on a Saturday or a Sunday is shown nowhere. | Choose a school day.                  |                 |
| `panel.whatItIs`        | What it is                                                             | Block                                 |                 |
| `panel.whenItHappens`   | When it happens                                                        | Time                                  |                 |
| `panel.whoItIsFor`      | Who it is for                                                          | People                                | See above       |
| `panel.howOften`        | How often                                                              | Interval                              | See above       |
| `panel.sameWeekOfMonth` | On the second such day of the month, counting from the date it starts. | On the second such day of each month. |                 |
| `panel.labelWins`       | Shown instead of the subject and activity.                             | Replaces the subject and activity.    |                 |
| `panel.findStudent`     | Search the class                                                       | Search                                | `common.search` |
| `panel.findAdult`       | Search adults                                                          | Search                                | `common.search` |
| `panel.removeWhich`     | Taking off Oct 14:                                                     | Remove Oct 14:                        |                 |
| `panel.removeChosen`    | Taking off 3 blocks:                                                   | Remove 3 blocks:                      |                 |
| `panel.droppedChosen`   | Took 3 blocks off.                                                     | Removed 3 blocks.                     |                 |
| `panel.changeWhich`     | Changing Oct 14:                                                       | Edit Oct 14:                          |                 |
| `panel.changeWhichMany` | Changing 3 blocks:                                                     | Edit 3 blocks:                        |                 |
| `panel.where`           | Where                                                                  | Place                                 |                 |
| `panel.you`             | You                                                                    | Teacher                               |                 |
| `panel.withThem`        | With them                                                              | With class                            |                 |
| `panel.notWithThem`     | Somewhere else                                                         | Elsewhere                             |                 |
| `panel.noAdults`        | Nobody else                                                            | None                                  |                 |

## Calendar setup

| Key                        | Before                                                                                                  | After                                                                      | Note |
| -------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---- |
| `setup.addPullout`         | Add an activity                                                                                         | Add activity                                                               |      |
| `setup.addAdult`           | Add an adult                                                                                            | Add adult                                                                  |      |
| `setup.addStudentMinutes`  | Add a student                                                                                           | Add student                                                                |      |
| `setup.adultRoleHint`      | Optional. Speech, 1:1 aide, Art -- whatever you would call it.                                          | Optional                                                                   |      |
| `setup.adultRemoved`       | Ms. Lee was taken off the list and off 2 blocks.                                                        | Removed Ms. Lee from the list and 2 blocks.                                |      |
| `setup.minutesPerWeekHint` | Leave blank where no number is required. Applies to every student unless one is given their own figure. | Blank if none required. Applies to every student without their own figure. |      |
| `setup.perStudentHint`     | For a student owed a different amount from the rest.                                                    | For a student with a different requirement.                                |      |
| `setup.sameAsClass`        | Same as the class                                                                                       | Same as class                                                              |      |
| `setup.noClassFigure`      | No minutes required for this yet.                                                                       | No minutes required yet.                                                   |      |
| `setup.onABlockFix`        | Take them off the block on the Calendar tab, or give them their own minutes.                            | Remove them from the block in Calendar, or set their own minutes.          |      |
| `setup.rotationHint`       | Only for a school that runs A/B days or numbered days.                                                  | For A/B or numbered days.                                                  |      |
| `setup.rotationNameLabel`  | What the school calls it                                                                                | Name                                                                       |      |
| `setup.removeRotation`     | Turn off Rotation? Blocks on its days will stop showing.                                                | Turn off Rotation? Its blocks stop showing.                                |      |
| `setup.onACycle`           | The class runs on a cycle                                                                               | Uses a cycle                                                               |      |
| `setup.dayNames`           | What each day is called                                                                                 | Day names                                                                  |      |
| `setup.cycleStartsOn`      | The cycle starts on                                                                                     | Cycle starts on                                                            |      |

## Dates

| Key                 | Before        | After            | Note |
| ------------------- | ------------- | ---------------- | ---- |
| `clockField.noTime` | No time noted | No time recorded |      |

## Left alone on purpose

"Add block", the previous and next buttons, "No school", "Not a school day", "Stop adding this block", the three validation lines ("A block must end after it starts" and the two beside it), "Show the calendar by", "Add a plan", "Objective", "Activities", "Repeats", "Does not repeat", "Days of the cycle", "Choose at least one day.", "Starts", "Stops", "Only this block", "Shift schedule by a week", "All following occurrences", "All occurrences", "Other classes", "Hours", "Minutes a week", "Per student", "Nothing scheduled yet", "Leave blank to number them." and the date and clock formats already follow the rules.
