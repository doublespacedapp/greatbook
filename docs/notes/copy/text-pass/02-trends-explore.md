---
title: Text pass sheet 2, Trends and the table
---

Proposed wording for `src/copy/trends.ts` and `src/copy/explore.ts`, against the rules in `docs/copy.md`.
Strings not listed stay as they are.
Applied on 2026-11-30.

## Three places this differs from the samples approved

The approved samples put the name after a colon ("Time lost to behaviors: Maya").
The cards already join the title, the name and the grading period with a middle dot ("Required minutes · Maya · Quarter 1"), so the sheet uses that for every card rather than a colon on two of them.

"What Maya misses when not with the class" was approved as "Time out of class".
The card also counts time in a group inside the room, and the table already calls the same figures "Teaching missed", so the sheet uses "Teaching missed".

"Up to 4 at a time so the lines stay readable." was approved as "4 at most."
Unchanged; listed here only because the number is a parameter.

## Trends, shared and grades

| Key            | Before                                        | After               | Note |
| -------------- | --------------------------------------------- | ------------------- | ---- |
| `grades.upTo`  | Up to 4 at a time so the lines stay readable. | 4 at most.          |      |
| `grades.empty` | No scored work to chart yet.                  | No scored work yet. |      |

## Trends, time

| Key                                 | Before                                                                                        | After                                       | Note                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------- |
| `schedule.overDays`                 | Over 12 school days                                                                           | 12 school days                              |                                             |
| `schedule.empty`                    | No school days with a schedule in this range.                                                 | No scheduled days in this range.            |                                             |
| `schedule.services`                 | Time out of class, against what is required                                                   | Required minutes                            |                                             |
| `schedule.noTarget`                 | No required minutes set                                                                       | None set                                    | Beside one student's name                   |
| `schedule.required`                 | 60 min a week required                                                                        | 60 min/wk required                          | `/wk` is already used in the student column |
| `schedule.noServices`               | No activities set up for this class yet.                                                      | No activities yet.                          |                                             |
| `schedule.noRequirements`           | No required minutes set for any activity yet. They are set under Setup.                       | No required minutes yet. Set them in Setup. |                                             |
| `schedule.noneFor`                  | Maya is not scheduled out of class in this range.                                             | None in this range.                         |                                             |
| `schedule.metIn`                    | met in 3 of 5 full weeks                                                                      | met 3 of 5 full weeks                       |                                             |
| `schedule.noFullWeeks`              | No full week in this range to measure against.                                                | No full week in this range.                 |                                             |
| `schedule.byTopic`                  | Where the time goes                                                                           | Time by subject                             | The bars also include activities            |
| `schedule.other`                    | Everything else                                                                               | Other                                       |                                             |
| `schedule.missed`                   | What Maya misses when not with the class                                                      | Teaching missed                             | Name follows as `· Maya`                    |
| `schedule.missedHint`               | Minutes of what the class did while they were out of class or in a group.                     | While out of class or in a group.           |                                             |
| `schedule.missesNothing`            | Maya misses no teaching in this range.                                                        | None in this range.                         |                                             |
| `schedule.missedToBehaviors`        | What Maya misses to behaviors                                                                 | Time lost to behaviors                      | Name follows as `· Maya`                    |
| `schedule.missedToBehaviorsHint`    | Minutes of teaching lost to interfering behaviors, from the records with a time and a length. | Only records with a time and a length.      |                                             |
| `schedule.missesNothingToBehaviors` | Maya misses no teaching to behaviors in this range.                                           | None in this range.                         |                                             |
| `schedule.whoMisses`                | Who misses the most                                                                           | Most time missed                            |                                             |
| `schedule.nobodyMisses`             | Nobody misses any teaching in this range.                                                     | None in this range.                         |                                             |

## Trends, benchmarks

| Key                       | Before                                                           | After                          | Note                                                |
| ------------------------- | ---------------------------------------------------------------- | ------------------------------ | --------------------------------------------------- |
| `benchmarks.none.title`   | No benchmarks to chart yet                                       | No benchmarks yet              |                                                     |
| `benchmarks.none.body`    | Set one up under the Benchmarks tab and record a session or two. | Add one in the Benchmarks tab. |                                                     |
| `benchmarks.everySubject` | Every subject                                                    | All                            | Becomes `common.all`; the picker is labeled Subject |
| `benchmarks.wholeYear`    | Grading periods do not narrow a benchmark.                       | Shows the whole year.          |                                                     |
| `benchmarks.empty`        | No results to chart yet.                                         | No results yet.                |                                                     |

## Trends, behaviors

| Key                          | Before                                                                     | After                                      | Note         |
| ---------------------------- | -------------------------------------------------------------------------- | ------------------------------------------ | ------------ |
| `behaviors.everyBehavior`    | Every behavior                                                             | All                                        | `common.all` |
| `behaviors.everyAntecedent`  | Every antecedent                                                           | All                                        | `common.all` |
| `behaviors.kind.all`         | Interfering and desired                                                    | All                                        | `common.all` |
| `behaviors.kind.interfering` | Interfering only                                                           | Interfering                                |              |
| `behaviors.kind.desired`     | Desired only                                                               | Desired                                    |              |
| `behaviors.noTerms.body`     | Add your quarters or terms under Setup.                                    | Add them in Setup.                         |              |
| `behaviors.nothing`          | Nothing recorded for Maya in Quarter 1                                     | No records in this range.                  |              |
| `behaviors.weekByWeek`       | Week by week                                                               | By week                                    |              |
| `behaviors.weekByWeekHint`   | Each bar is one school week, interfering above the line and desired below. | Interfering above the line, desired below. |              |
| `behaviors.whatWasRecorded`  | What was recorded                                                          | Behaviors                                  |              |
| `behaviors.outOfBehaviors`   | Out of 12 behaviors named.                                                 | Of 12 named.                               |              |
| `behaviors.whatCameBefore`   | What came before                                                           | Antecedents                                |              |
| `behaviors.noAntecedents`    | No antecedents recorded yet.                                               | No antecedents yet.                        |              |
| `behaviors.nothingThatDay`   | Nothing recorded on this day.                                              | No records.                                |              |
| `behaviors.noTimes`          | No times recorded yet.                                                     | No times yet.                              |              |

## The table

| Key                           | Before                                                                                                                                  | After                                                                                           | Note                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------- |
| `title`                       | The numbers                                                                                                                             | Table                                                                                           | Read by a screen reader only        |
| `noColumns`                   | Nothing                                                                                                                                 | None                                                                                            |                                     |
| `how.sum`                     | added up                                                                                                                                | total                                                                                           | Reads as "Minutes, total"           |
| `how.mean`                    | averaged                                                                                                                                | average                                                                                         |                                     |
| `how.median`                  | the middle one                                                                                                                          | median                                                                                          |                                     |
| `how.count`                   | counted                                                                                                                                 | count                                                                                           |                                     |
| `how.min`                     | the lowest                                                                                                                              | lowest                                                                                          |                                     |
| `how.max`                     | the highest                                                                                                                             | highest                                                                                         |                                     |
| `how.last`                    | final                                                                                                                                   | latest                                                                                          |                                     |
| `removeFilter`                | Remove the student filter                                                                                                               | Remove student filter                                                                           |                                     |
| `countedTwice`                | Work tagged with more than one of these is counted under each, so the totals can add up to more than the table holds.                   | Work tagged with several is counted under each.                                                 |                                     |
| `settleWhy.benchmark`         | Benchmarks are scored differently from one another, so results from two of them cannot be averaged together.                            | Results from different benchmarks cannot be averaged.                                           |                                     |
| `settleWhy.subject`           | Each subject is marked out of its own totals, so scores from two of them cannot be averaged together.                                   | Scores from different subjects cannot be averaged.                                              |                                     |
| `settleWhy.sitting`           | A score from one session and a score from another are not averaged together. To see every session side by side, set Columns to Session. | Scores from different sessions cannot be averaged. To compare sessions, set Columns to Session. |                                     |
| `settleWhy.other`             | These figures are not measured on one scale, so they cannot be averaged together.                                                       | These figures cannot be averaged.                                                               |                                     |
| `whatGoesOut`                 | 40 rows, as they are shown                                                                                                              | 40 rows, as shown                                                                               |                                     |
| `forSpreadsheet`              | For Excel or Google Sheets                                                                                                              | Excel or Google Sheets                                                                          |                                     |
| `asPlainText`                 | As a plain text file                                                                                                                    | CSV file                                                                                        |                                     |
| `asPlainTextHint`             | A CSV file, which almost anything can open.                                                                                             |                                                                                                 | cut                                 |
| `sets.scores.grain`           | One row for each piece of work, for each child.                                                                                         | One row per student per assignment.                                                             |                                     |
| `sets.standardLevels.grain`   | One row for each standard on a piece of work, so work tagged with two standards appears twice.                                          | One row per standard on each assignment.                                                        |                                     |
| `sets.benchmarkResults.grain` | One row for each child, for each session of the benchmark.                                                                              | One row per student per session.                                                                |                                     |
| `sets.behaviorRecords.grain`  | One row for each record.                                                                                                                | One row per record.                                                                             |                                     |
| `sets.scheduledBlocks.title`  | Time on the timetable                                                                                                                   | Scheduled time                                                                                  |                                     |
| `sets.scheduledBlocks.grain`  | One row for each block on each school day in the dates chosen.                                                                          | One row per block per school day.                                                               |                                     |
| `sets.scheduledBlocks.note`   | The timetable is the same for the whole class, so choosing one child does not change this.                                              | Same for every student.                                                                         |                                     |
| `sets.serviceWeeks.title`     | Time out of class                                                                                                                       | Required minutes                                                                                | Matches the card it is the table of |
| `sets.serviceWeeks.grain`     | One row for each child, for each activity, for each week.                                                                               | One row per student per activity per week.                                                      |                                     |
| `sets.minutesMissed.grain`    | One row for each child, for each subject they miss time in.                                                                             | One row per student per subject missed.                                                         |                                     |
| `column.piecesOfWork`         | Pieces of work                                                                                                                          | Assignments                                                                                     |                                     |
| `column.place`                | Where                                                                                                                                   | Place                                                                                           | Holds "In class" or "Out of class"  |
| `column.teacher`              | You                                                                                                                                     | Teacher                                                                                         |                                     |
| `column.withThem`             | With them                                                                                                                               | With class                                                                                      |                                     |
| `column.notWithThem`          | Somewhere else                                                                                                                          | Elsewhere                                                                                       |                                     |
| `column.nobodyElse`           | Nobody else                                                                                                                             | None                                                                                            |                                     |
| `column.why`                  | Why set aside                                                                                                                           | Reason                                                                                          |                                     |

## Left alone on purpose

"One student", "Whole class", "Compare with class average", "Class results", "Show this tab as", "Filters", "Add a filter", "Reset", "Swap rows and columns", "Hidden columns", "Download", "Nothing to show.", "Not recorded", "No time recorded", "Not with the class", "Day of the week", "Time of day" and every single-word column heading already follow the rules.
