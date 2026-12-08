import { common, explore } from '@/copy'

import { assignmentScoreRows } from '../../compute/assignment-summary'
import { lateDeduction, scoredFraction } from '../../compute/normalize'
import { levelCell, marksOf, offersLevel, offersPercent, percentCell } from './marks'
import { type CalendarDate } from '../../dates'
import { formatDate } from '../../format'
import { lastFirst } from '../../names'
import { assignmentInRange, assignmentsForSection } from '../../query'
import { subjectName } from '../../standard-text'
import type { Gradebook } from '../../schema'
import type { Dataset, ExploreInput, Row } from '../dataset'
import { type CellValue, type FieldId, fieldId } from '../field'
import { placed } from './order'

// Every score as a row.
//
// The grain is one piece of work for one child, which is the finest fact the gradebook
// holds about marks. The class average per assignment that the chart draws is this
// dataset grouped by date, and a teacher can group it by child, by category
// or by day of the week instead -- none of which the table under the chart could do.

const STUDENT = fieldId('student')
const ASSIGNMENT = fieldId('assignment')
const DUE = fieldId('due')
const SUBJECT = fieldId('subject')
const CATEGORY = fieldId('category')
const STATUS = fieldId('status')
const LATE = fieldId('late')
const SCORE = fieldId('score')
const LEVEL = fieldId('level')
const WORK = fieldId('work')

const text = (value: string): CellValue => ({ kind: 'text', text: value })
const on = (value: CalendarDate): CellValue => ({
  kind: 'date',
  date: value,
  text: formatDate(value),
})

// What the score column means, and it is worth being exact about which of the two live
// definitions this is.
//
// It is assignmentSummary's: the late penalty applied, over work that was actually marked.
// It is deliberately not standardRollup's, which puts a missing paper in at zero when the
// class is set up to do that. The table is opened from a card whose chart draws the first
// of those, so carrying the second would show a teacher a class average that disagrees
// with the line they were just looking at.
export function buildScores(gb: Gradebook, input: ExploreInput): Dataset {
  const policy = gb.sections[input.sectionId]?.gradingPolicy
  const marks = marksOf(policy, gb.scales)

  const rows: Row[] = []
  // The order the grid draws its columns in, which is the teacher's own.
  const work = assignmentsForSection(gb, input.sectionId)
  for (const [position, assignment] of work.entries()) {
    if (!assignmentInRange(assignment, input.range)) continue
    const subject = gb.subjects[assignment.subjectId]
    const category = gb.categories[assignment.categoryId]
    for (const { student, score } of assignmentScoreRows(gb, assignment.id)) {
      if (input.scope.kind === 'student' && student.id !== input.scope.studentId) continue
      const cells = new Map<FieldId, CellValue>()
      cells.set(STUDENT, text(lastFirst(student)))
      cells.set(ASSIGNMENT, placed(assignment.title, position))
      cells.set(DUE, on(assignment.dueDate))
      if (subject !== undefined) cells.set(SUBJECT, placed(subjectName(subject), subject.sortOrder))
      if (category !== undefined) cells.set(CATEGORY, placed(category.name, category.sortOrder))
      // One per row, so counting a group counts the pieces of work in it. The only figure
      // this dataset can offer for work nobody has marked yet.
      cells.set(WORK, { kind: 'number', value: 1, text: '1' })
      cells.set(
        LATE,
        score?.late === true ? placed(explore.column.yes, 1) : placed(explore.column.no, 0),
      )

      // Marked, missing, excused, or nobody has looked at it yet.
      //
      // Four states and not three: a missing paper is a fact about the child, and a paper
      // nobody has marked is a fact about the teacher's own backlog. The card already
      // keeps them apart in its counts, and folding them together here would let a table
      // report a child as missing work their teacher simply has not got to.
      if (score === undefined) {
        cells.set(STATUS, placed(explore.column.notMarked, 3))
        rows.push({ key: `${student.id}:${assignment.id}`, cells })
        continue
      }
      switch (score.status.kind) {
        case 'missing':
          cells.set(STATUS, placed(explore.column.missing, 1))
          break
        case 'excused':
          cells.set(STATUS, placed(explore.column.excused, 2))
          break
        case 'scored': {
          cells.set(STATUS, placed(explore.column.marked, 0))
          const value =
            policy === undefined
              ? score.status.value
              : (lateDeduction(score, assignment, policy.latePenalty)?.adjusted ??
                score.status.value)
          const fraction = scoredFraction(
            value,
            assignment.scoreType,
            gb.scales,
            score.status.outOf,
          )
          // Both readings of the same work. Which of the two columns a teacher gets is
          // decided once, below, by what the class has percents and scales for.
          cells.set(SCORE, percentCell(fraction, marks))
          cells.set(LEVEL, levelCell(fraction, marks))
          break
        }
      }
      rows.push({ key: `${student.id}:${assignment.id}`, cells })
    }
  }

  return {
    id: 'scores',
    title: explore.sets.scores.title,
    grain: explore.sets.scores.grain,
    note: undefined,
    fields: [
      {
        role: 'dimension',
        id: STUDENT,
        label: common.student,
        kind: 'text',
        fanOut: false,
        // One child's rows all name that child, so grouping by them is a summary one row
        // deep. The column stays -- it is what names them in the download.
        groupable: input.scope.kind === 'class',
      },
      { role: 'dimension', id: ASSIGNMENT, label: common.assignment, kind: 'text', fanOut: false },
      {
        role: 'dimension',
        id: DUE,
        label: explore.column.date,
        kind: 'date',
        fanOut: false,
        picker: 'dates',
      },
      { role: 'dimension', id: SUBJECT, label: common.subject, kind: 'text', fanOut: false },
      { role: 'dimension', id: CATEGORY, label: common.category, kind: 'text', fanOut: false },
      // No standards column. A paper can be tagged with several, so grouping this dataset by
      // one counted the paper under each of them, and a teacher summarising by standard got
      // figures that added up to more work than the class did. The Standards dataset is one
      // row per standard per paper and answers the same question exactly, which is why the
      // two exist separately -- offering a rough version of it here only invited the
      // mistake.
      // No grading period column. The Date filter narrows by one by name -- Quarter 1 and
      // the rest are what it offers first -- so a column repeating which period each piece of
      // work fell in was a second way to ask the same question, and the only one of the two
      // that also took up room on the table.
      { role: 'dimension', id: STATUS, label: explore.column.status, kind: 'text', fanOut: false },
      { role: 'dimension', id: LATE, label: explore.column.late, kind: 'text', fanOut: false },
      // The mark, as a percent and as a level. A class in standards mode is offered only
      // the level, because percents are turned off for the whole class; a class with no
      // mastery scale is offered only the percent, because there is no scale to be a level
      // on. Most classes have both and can hide whichever they do not want.
      ...(offersPercent(marks)
        ? [
            {
              role: 'measure' as const,
              id: SCORE,
              label: explore.column.score,
              kind: 'percent' as const,
              aggregate: 'mean' as const,
              windowed: false,
              // Work in one subject is marked out of what that subject is marked out of, so
              // an average across two of them is an average of two different things. The
              // default summary -- a score per child over everything they have done --
              // pooled Math with Reading and drew one figure for it.
              settleFirst: [SUBJECT],
            },
          ]
        : []),
      ...(offersLevel(marks)
        ? [
            {
              role: 'measure' as const,
              id: LEVEL,
              label: explore.column.level,
              // Its own kind, carrying the scale, so a cell holding several pieces of work
              // reads as a band and not as the percentage behind it.
              kind: 'level' as const,
              scale: marks.scale,
              aggregate: 'mean' as const,
              windowed: false,
              // As above: the band is read off a fraction, and the fraction is a share of a
              // subject's own marks.
              settleFirst: [SUBJECT],
            },
          ]
        : []),
      {
        // No settleFirst: counting pieces of work does not care what they were marked out
        // of, so "how much work has each child done" is a fair question across subjects.
        role: 'measure',
        id: WORK,
        label: explore.column.piecesOfWork,
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
    ],
    rows,
  }
}
