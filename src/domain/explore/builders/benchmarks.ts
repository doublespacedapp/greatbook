import { common, explore, trends } from '@/copy'

import {
  bandRange,
  bandRank,
  bandsFor,
  benchmarkWindowRows,
  benchmarksForSection,
  windowsForBenchmark,
} from '../../compute/benchmark'
import { scoreText } from '../../compute/benchmark-score'
import { type CalendarDate } from '../../dates'
import { formatDate } from '../../format'
import { lastFirst } from '../../names'
import { subjectName } from '../../standard-text'
import type { Gradebook } from '../../schema'
import type { Dataset, ExploreInput, Row } from '../dataset'
import { type CellValue, type FieldId, fieldId } from '../field'
import { placed } from './order'

// Every benchmark result as a row: one child, one sitting.
//
// The date range is deliberately ignored, which is the one place this viewer disobeys the
// filter the rest of the tab obeys. A screener is given three or four times a year and is
// read across the whole of it, so narrowing it to a quarter would leave one sitting and
// nothing to compare it against. The chart already says so on the card, and the dataset
// says the same thing in its note rather than quietly returning less than a teacher asked
// for.

const STUDENT = fieldId('student')
const BENCHMARK = fieldId('benchmark')
const SUBJECT = fieldId('subject')
const SITTING = fieldId('sitting')
const GIVEN = fieldId('given')
const RANGE = fieldId('range')
const SCORE = fieldId('score')
const SITTINGS = fieldId('sittings')

const text = (value: string): CellValue => ({ kind: 'text', text: value })
const on = (value: CalendarDate): CellValue => ({
  kind: 'date',
  date: value,
  text: formatDate(value),
})

export function buildBenchmarkResults(gb: Gradebook, input: ExploreInput): Dataset {
  const rows: Row[] = []
  // The units of every screener that reaches this column, so it can be named "Score
  // (wcpm)" when they agree and left plain when they do not. A reading screener in words a
  // minute and a math one in facts land in the same column, and one heading cannot be true
  // of both -- the reason summaryNeeds exists, said again about the label.
  const units = new Set<string | undefined>()
  for (const [position, benchmark] of benchmarksForSection(gb, input.sectionId).entries()) {
    units.add(benchmark.unit)
    const subject = gb.subjects[benchmark.subjectId]
    // A screener's sessions in the order it holds them, so Autumn, Winter, Spring read
    // that way across every screener rather than alphabetically.
    for (const [session, window] of windowsForBenchmark(gb, benchmark.id).entries()) {
      const bands = bandsFor(benchmark, window)
      for (const { student, result, band } of benchmarkWindowRows(gb, window.id)) {
        if (input.scope.kind === 'student' && student.id !== input.scope.studentId) continue
        const cells = new Map<FieldId, CellValue>()
        cells.set(STUDENT, text(lastFirst(student)))
        cells.set(BENCHMARK, placed(benchmark.name, position))
        if (subject !== undefined)
          cells.set(SUBJECT, placed(subjectName(subject), subject.sortOrder))
        cells.set(SITTING, placed(window.label, session))
        cells.set(GIVEN, on(window.givenDate))
        // The range that needs help first, whichever end of the scores that is.
        if (band !== undefined)
          cells.set(
            RANGE,
            placed(
              bandRange(bands, benchmark.max, band, benchmark.scoreFormat),
              bandRank(bands, band, benchmark.lowerIsBetter),
            ),
          )
        if (result !== undefined)
          // The raw score in the test's own units, not the 0..1 position the chart draws.
          // That position is an artifact of plotting and is not a number the screener ever
          // reported, so it is not a figure to hand a teacher in a spreadsheet.
          cells.set(SCORE, {
            kind: 'number',
            value: result.score,
            text: scoreText(result.score, benchmark.scoreFormat),
            // The ranges of this session, which are what the Range column beside it was
            // read from.
            shade: { kind: 'bands', bands },
          })
        cells.set(SITTINGS, { kind: 'number', value: 1, text: '1' })
        rows.push({ key: `${student.id}:${window.id}`, cells })
      }
    }
  }

  return {
    id: 'benchmarkResults',
    title: explore.sets.benchmarkResults.title,
    grain: explore.sets.benchmarkResults.grain,
    note: undefined,
    // One column per session, so a summary opens as each child's score at each sitting.
    across: SITTING,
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
      { role: 'dimension', id: BENCHMARK, label: common.benchmark, kind: 'text', fanOut: false },
      { role: 'dimension', id: SUBJECT, label: common.subject, kind: 'text', fanOut: false },
      {
        role: 'dimension',
        id: SITTING,
        label: explore.column.sitting,
        kind: 'text',
        fanOut: false,
      },
      {
        role: 'dimension',
        id: GIVEN,
        label: explore.column.date,
        kind: 'date',
        fanOut: false,
        picker: 'dates',
      },
      { role: 'dimension', id: RANGE, label: explore.column.range, kind: 'text', fanOut: false },
      {
        role: 'measure',
        id: SCORE,
        label: trends.benchmarks.column.score(units.size === 1 ? [...units][0] : undefined),
        kind: 'number',
        aggregate: 'mean',
        windowed: false,
        // Screeners are not scored on one scale. A reading screener out of two hundred and
        // a math screener out of fifty both land in this column, so an average across the
        // two puts a number in a cell that stands for nothing -- and it looks exactly like
        // a real one.
        //
        // The session as well. A child's fall and spring scores on one screener are that
        // child measured twice, and the average of the two is a score they never had on
        // either day -- it also hides the change between them, which is what the screener
        // is given twice to show.
        settleFirst: [BENCHMARK, SITTING],
      },
      {
        // No settleFirst: counting results does not care what they were scored out of, so
        // "how many sittings has each child had" is a fair question across every screener.
        role: 'measure',
        id: SITTINGS,
        label: explore.column.results,
        kind: 'number',
        aggregate: 'count',
        windowed: false,
      },
    ],
    rows,
  }
}
