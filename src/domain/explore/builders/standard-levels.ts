import { common, explore } from '@/copy'

import { standardRollup, workByStandard } from '../../compute/standard-rollup'
import { levelCell, marksOf, offersLevel, offersPercent, percentCell } from './marks'
import { assignmentsForSection, enrollmentsForSection } from '../../query'
import { type CalendarDate } from '../../dates'
import { formatDate } from '../../format'
import { lastFirst } from '../../names'
import { standardName, subjectName } from '../../standard-text'
import type { Gradebook } from '../../schema'
import { inTreeOrder } from '../../standards-tree'
import type { Dataset, ExploreInput, Row } from '../dataset'
import { type CellValue, type FieldId, fieldId } from '../field'
import { placed } from './order'

// Every piece of work that counted toward a standard.
//
// One row per standard on a piece of work, so a paper tagged with two appears twice. The
// grain is stated on screen for exactly that reason: a row count here is not a count of
// work.
//
// It carried the running level as well -- the figure the chart's line draws, which no
// grouping can produce because a running average is a window over an ordered series. That
// went: read against a single piece of work it says where the child happened to stand
// halfway through a term, which is not a thing a teacher asks a table.
//
// Which leaves this close to the scores table fanned out by standard. The difference is
// that standardRollup decides what counts toward a standard -- extra credit out, work that
// does not count toward the grade out -- where the scores table's standards column is only
// what the work was tagged with.

const STUDENT = fieldId('student')
const STANDARD = fieldId('standard')
const SUBJECT = fieldId('subject')
const ASSIGNMENT = fieldId('assignment')
const DUE = fieldId('due')
const PERCENT = fieldId('percent')
const LEVEL = fieldId('level')

const text = (value: string): CellValue => ({ kind: 'text', text: value })
const on = (value: CalendarDate): CellValue => ({
  kind: 'date',
  date: value,
  text: formatDate(value),
})

export function buildStandardLevels(gb: Gradebook, input: ExploreInput): Dataset {
  const policy = gb.sections[input.sectionId]?.gradingPolicy
  const marks = marksOf(policy, gb.scales)
  // Every standard, the ones that hold others included: such a standard's rows are the work
  // tagged anywhere under it, which is the work its level is the average of.
  //
  // In the order of the standards tree, each one followed by what sits under it, and each
  // cell says where in that order it stands. So the rows arrive as the tree reads, a
  // summary across or down by standard draws its headings that way, and pressing the
  // Standard heading sorts by the tree rather than by spelling.
  const standards = inTreeOrder(
    Object.values(gb.standards).filter((s) => s.sectionId === input.sectionId),
  ).map((row, position) => ({ ...row.standard, position }))
  const roster = enrollmentsForSection(gb, input.sectionId)
    .filter((e) => e.status.kind === 'active')
    .flatMap((e) => {
      const student = gb.students[e.studentId]
      return student === undefined ? [] : [student]
    })
    .filter((s) => input.scope.kind === 'class' || s.id === input.scope.studentId)

  // The class's work filed under each standard, once, rather than the whole year's work
  // walked again for every child against every standard. Thirty children and a hundred and
  // fifty standards is four and a half thousand of those walks.
  const byStandard = workByStandard(gb, input.sectionId)
  // Where each piece of work stands in the order the grid draws its columns in.
  const workOrder = new Map(
    assignmentsForSection(gb, input.sectionId).map((a, position) => [a.id, position]),
  )

  const rows: Row[] = []
  for (const student of roster) {
    for (const standard of standards) {
      const rollup = standardRollup(gb, {
        studentId: student.id,
        standardId: standard.id,
        sectionId: input.sectionId,
        range: input.range,
        candidates: byStandard.get(standard.id) ?? [],
      })
      if (rollup.kind === 'noEvidence') continue
      const subject = gb.subjects[standard.subjectId]
      for (const contribution of rollup.contributing) {
        const cells = new Map<FieldId, CellValue>()
        cells.set(STUDENT, text(lastFirst(student)))
        cells.set(STANDARD, placed(standardName(standard), standard.position))
        if (subject !== undefined)
          cells.set(SUBJECT, placed(subjectName(subject), subject.sortOrder))
        cells.set(
          ASSIGNMENT,
          placed(contribution.title, workOrder.get(contribution.assignmentId) ?? 0),
        )
        cells.set(DUE, on(contribution.dueDate))
        // What this piece of work came to, as a percent and as a level. Which of the two a
        // teacher is offered is decided once, below.
        cells.set(PERCENT, percentCell(contribution.percent, marks))
        cells.set(LEVEL, levelCell(contribution.percent, marks))
        rows.push({
          key: `${student.id}:${standard.id}:${contribution.assignmentId}`,
          cells,
        })
      }
    }
  }

  return {
    id: 'standardLevels',
    title: explore.sets.standardLevels.title,
    grain: explore.sets.standardLevels.grain,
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
      // Plain text rather than a fanned column: the fan-out already happened, because the
      // grain is one contribution to one standard.
      { role: 'dimension', id: STANDARD, label: common.standard, kind: 'text', fanOut: false },
      { role: 'dimension', id: SUBJECT, label: common.subject, kind: 'text', fanOut: false },
      { role: 'dimension', id: ASSIGNMENT, label: common.assignment, kind: 'text', fanOut: false },
      {
        role: 'dimension',
        id: DUE,
        label: explore.column.date,
        kind: 'date',
        fanOut: false,
        picker: 'dates',
      },
      // What this piece of work came to, as a percent and as a level. The percent is
      // dropped for a class that has turned percents off, and the level for a class with no
      // scale to be a level on.
      ...(offersPercent(marks)
        ? [
            {
              role: 'measure' as const,
              id: PERCENT,
              label: explore.column.score,
              kind: 'percent' as const,
              aggregate: 'mean' as const,
              windowed: false,
              // As on the scores dataset: work in one subject is marked out of what that
              // subject is marked out of, so an average across two is an average of two
              // different things.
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
              // See the same field on the scores dataset: a level combines as a fraction and
              // reads as a band.
              kind: 'level' as const,
              scale: marks.scale,
              aggregate: 'mean' as const,
              windowed: false,
              settleFirst: [SUBJECT],
            },
          ]
        : []),
    ],
    rows,
  }
}
