import { type Result, err, ok } from 'neverthrow'

import { benchmarks } from '@/copy'

import { benchmarkInClass, windowGroup } from '../copies'
import type { CalendarDate } from '../dates'
import type { BenchmarkId, BenchmarkWindowId, SectionId, StudentId, SubjectId } from '../ids'
import { benchmarkResultKey } from '../ids'
import { enrollmentsForSection } from '../query'
import { type ScoreFormat, parseScore, scoreText } from './benchmark-score'
import type {
  Benchmark,
  BenchmarkBand,
  BenchmarkResult,
  BenchmarkWindow,
  Gradebook,
  Student,
} from '../schema'

// Everything a benchmark result means. Kept apart from the grading computations on
// purpose: nothing here is ever asked for by a course grade, a standard level, or a
// report card, and nothing here reads a grading policy.

// The ranges that apply to one sitting: the window's own if it set any, otherwise the
// test's. One function, so no caller has to remember which way round the fallback goes.
export function bandsFor(
  benchmark: Benchmark,
  window: BenchmarkWindow | undefined,
): BenchmarkBand[] {
  return window?.bands ?? benchmark.bands
}

// The band a raw score falls in: the highest band whose lowest score it reaches.
//
// Total by construction. A band list always has at least one entry, and a score under the
// lowest of them falls in the lowest band, because that is what a lowest score means: the
// bottom band is "below all of this" and a screener's bottom band is the one that says a
// student needs help. Returning nothing for a low score would leave the cell that most
// needs a color without one.
export function bandFor(bands: readonly BenchmarkBand[], score: number): BenchmarkBand {
  let match = bands[0]
  for (const band of bands) if (score >= band.minScore) match = band
  // The list is non-empty by schema, which the type cannot see.
  if (match === undefined) throw new Error(benchmarks.noRanges)
  return match
}

// The same ranges read the other way: every range keeps the scores it covers, and the
// names and colors swap ends. What a test's ranges become when it changes from higher is
// better to lower is better, or back.
//
// The scores stay where they are because they are the half a teacher typed from a table,
// and the list has to go on ascending. "At benchmark" over a mile is a different stretch of
// the clock than it is over words a minute, but which stretch is theirs to say; this keeps
// the cut points and turns round what each side of one is called.
export function invertBands(bands: readonly BenchmarkBand[]): BenchmarkBand[] {
  return bands.map((band, i) => {
    const from = bands[bands.length - 1 - i] ?? band
    return {
      label: from.label,
      minScore: band.minScore,
      ...(from.color === undefined ? {} : { color: from.color }),
    }
  })
}

// How good a range is among its own, 0 for the one that says a student needs help. The
// ranges are stored lowest score first, so this is the one place that turns "where in the
// list" into "how well", and nothing else should read an index as a verdict.
export function bandRank(
  bands: readonly BenchmarkBand[],
  band: BenchmarkBand,
  lowerIsBetter: boolean | undefined,
): number {
  const index = Math.max(0, bands.indexOf(band))
  return lowerIsBetter === true ? bands.length - 1 - index : index
}

// The bottom and top of the range a chart draws this test across.
//
// Uses the test's ceiling when it has one. A fluency count has no ceiling, so the top
// band's lowest score stands in for one, with headroom above it: a student who reads well
// past it should not be pinned to the top of the chart. One function so that the axis and
// the dots on it cannot come from two different readings of the same rule.
function benchmarkSpan(
  bands: readonly BenchmarkBand[],
  max: number | undefined,
): { floor: number; ceiling: number } {
  const top = bands[bands.length - 1]
  return {
    floor: bands[0]?.minScore ?? 0,
    ceiling: max ?? (top === undefined ? 1 : top.minScore * 1.25),
  }
}

// Where a score sits across the whole range, 0..1, for placing a point on a trend line.
//
// Up is better, always. A test where less is better is drawn the other way up, so a child
// whose mile is coming down is a line going up like every other line of improvement in the
// app, and nobody has to check which kind of chart they are looking at before reading it.
export function benchmarkFraction(
  bands: readonly BenchmarkBand[],
  max: number | undefined,
  score: number,
  lowerIsBetter?: boolean,
): number {
  const { floor, ceiling } = benchmarkSpan(bands, max)
  const up =
    ceiling <= floor
      ? score >= ceiling
        ? 1
        : 0
      : Math.min(1, Math.max(0, (score - floor) / (ceiling - floor)))
  return lowerIsBetter === true ? 1 - up : up
}

export type BenchmarkAxis = {
  // Round scores to rule the chart at, each with the 0..1 height to draw it at.
  readonly ticks: readonly { readonly score: number; readonly at: number }[]
  // Where each range begins, for drawing the thresholds across the plot. The bottom band
  // is left out: its line would lie along the floor of the chart, and "this is where well
  // below benchmark starts" is not a reading worth an axis line.
  //
  // The band named on a line is the one drawn above it. Where less is better the chart is
  // the other way up, so that is the range the line ends rather than the one it begins.
  //
  // The band itself rather than its label and color, so the caller names and colors it the
  // one way the rest of the app does.
  readonly marks: readonly { readonly band: BenchmarkBand; readonly at: number }[]
}

// The ticks and thresholds for a benchmark's axis, in the test's own units.
//
// Round scores rather than quarters of the range, because a tick is a number a teacher
// reads off the chart and compares against what the screener reported. Quartering a
// fluency range gives 0, 24, 48, 71, 95, and the top of it is the stand-in ceiling above
// -- numbers with a precision the test never claimed.
export function benchmarkAxis(
  bands: readonly BenchmarkBand[],
  max: number | undefined,
  lowerIsBetter?: boolean,
  format?: ScoreFormat,
): BenchmarkAxis {
  const { floor, ceiling } = benchmarkSpan(bands, max)
  const at = (score: number) => benchmarkFraction(bands, max, score, lowerIsBetter)
  const span = ceiling - floor
  // A range with no height to it: one tick, because an axis ruled nowhere is still an axis
  // that has to say what it is measuring.
  if (span <= 0) return { ticks: [{ score: floor, at: 0 }], marks: [] }

  const step = format === 'time' ? clockStep(span / 4) : niceStep(span / 4)
  const first = Math.ceil(floor / step) * step
  const ticks: { score: number; at: number }[] = []
  // Counted rather than accumulated, so a fractional step cannot drift as it adds up.
  for (let i = 0; first + i * step <= ceiling + step / 1000; i += 1) {
    const score = round(first + i * step)
    ticks.push({ score, at: at(score) })
  }

  return {
    ticks,
    marks: bands.flatMap((band, i) => {
      if (!(band.minScore > floor && band.minScore <= ceiling)) return []
      const above = lowerIsBetter === true ? bands[i - 1] : band
      return above === undefined ? [] : [{ band: above, at: at(band.minScore) }]
    }),
  }
}

// One, two or five times a power of ten -- the steps a reader counts in without being
// told the step. The smallest such number at or above the span asked for, so four ticks
// is the most a chart gets and never more.
function niceStep(rough: number): number {
  if (!(rough > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(rough))
  for (const multiple of [1, 2, 5]) if (power * multiple >= rough) return power * multiple
  return power * 10
}

// The same for a time, where the round numbers are the ones on a clock face: a chart of
// mile times ruled every 200 seconds would be ruled at 3:20, 6:40 and 10:00.
const CLOCK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
function clockStep(rough: number): number {
  if (!(rough > 0)) return 1
  const step = CLOCK_STEPS.find((s) => s >= rough)
  // Past an hour a line, whole hours in the steps a number is counted in.
  return step ?? niceStep(rough / 3600) * 3600
}

// Floating point leaves 0.30000000000000004 on a step of 0.1, and that is a tick label.
function round(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

// How a benchmark score reads out: "87 wcpm · At benchmark", or "7:42 · At benchmark".
export function benchmarkText(
  bands: readonly BenchmarkBand[],
  unit: string | undefined,
  score: number,
  format?: ScoreFormat,
): string {
  return `${scoreText(score, format)}${unit === undefined ? '' : ` ${unit}`} · ${bandFor(bands, score).label}`
}

// The range of raw scores a band covers, for a legend or an editor: "70-94", or
// "95 and up" for the top one.
export function bandRange(
  bands: readonly BenchmarkBand[],
  max: number | undefined,
  band: BenchmarkBand,
  format?: ScoreFormat,
): string {
  const said = (score: number) => scoreText(score, format)
  const index = bands.indexOf(band)
  const next = index < 0 ? undefined : bands[index + 1]
  if (next === undefined)
    return max === undefined
      ? benchmarks.covers.andUp(said(band.minScore))
      : benchmarks.covers.fromTo(said(band.minScore), said(max))
  return benchmarks.covers.fromTo(said(band.minScore), said(next.minScore - 1))
}

export class BenchmarkInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BenchmarkInputError'
  }
}

export type BenchmarkInput = { kind: 'set'; score: number } | { kind: 'clear' }

// What a teacher types into a benchmark cell: the raw number the screener gave them, or
// the start of a band's name when the screener reports a band and no number. Blank clears
// the cell, which for a benchmark means the student was not assessed.
//
// There is no missing and no excused, unlike a score: a benchmark enters no grade, so
// there is nothing for either to protect a student from.
export function parseBenchmarkInput(
  raw: string,
  bands: readonly BenchmarkBand[],
  max: number | undefined,
  unit: string | undefined,
  lowerIsBetter?: boolean,
  format?: ScoreFormat,
): Result<BenchmarkInput, BenchmarkInputError> {
  const text = raw.trim().toLowerCase()
  if (text === '') return ok({ kind: 'clear' })

  const typed = parseScore(text, format)
  if (typed.isOk()) {
    const score = typed.value
    if (max !== undefined && score > max)
      return err(new BenchmarkInputError(benchmarks.input.aboveMax(scoreText(max, format))))
    return ok({ kind: 'set', score })
  }
  // A time with tenths in it is a time, not the start of a range's name, so it is told
  // what is wrong with it rather than that no range is called that.
  if (typed.error === 'fraction') return err(new BenchmarkInputError(benchmarks.input.wholeSeconds))

  // A band's name, typed far enough to name one band only. The score recorded is the
  // least good one in the band, which is the least the teacher can be said to have
  // reported: its lowest score, or where less is better the last score before the next
  // band begins. The last band of those has no end to take, so it gives where it starts.
  const matches = bands.filter((b) => b.label.toLowerCase().startsWith(text))
  if (matches.length === 1 && matches[0] !== undefined) {
    const next = bands[bands.indexOf(matches[0]) + 1]
    const score =
      lowerIsBetter === true && next !== undefined ? next.minScore - 1 : matches[0].minScore
    return ok({ kind: 'set', score: Math.max(score, matches[0].minScore) })
  }
  if (matches.length > 1) return err(new BenchmarkInputError(benchmarks.input.rangeAmbiguous))
  return err(
    new BenchmarkInputError(
      format === 'time'
        ? benchmarks.input.whatTime(bands.map((b) => b.label))
        : benchmarks.input.what(
            unit,
            bands.map((b) => b.label),
          ),
    ),
  )
}

export function benchmarkResultFor(
  gb: Gradebook,
  studentId: StudentId,
  windowId: BenchmarkWindowId,
): BenchmarkResult | undefined {
  return gb.benchmarkResults[benchmarkResultKey(studentId, windowId)]
}

// What putting a sitting under a different test changes, for saying so before the save.
//
// Nothing here is a loss: the results go with the sitting as they are. Each field is one
// thing a teacher would otherwise find out afterwards, by a color in the grid being
// different from the one they remember.
export type MoveChanges = {
  // What each test counts in, when the two differ. Undefined when they agree.
  units: { from: string | undefined; to: string | undefined } | undefined
  // Results that land in a range of a different name.
  changingRange: number
  // Results above the highest score the new test allows, and that score.
  aboveMax: number
  max: number | undefined
  // Classes that sat this sitting and have no copy of the new test. Their sitting stays
  // where it is; see moveBenchmarkWindow.
  stayingBehind: { sectionId: SectionId; name: string }[]
}

// ownBands is what the sitting will carry after the save, which is the panel's unsaved
// choice rather than what the document holds: a teacher who ticks the box to keep the old
// ranges should watch the count of results changing range go to nothing.
export function whatAMoveChanges(
  gb: Gradebook,
  window: BenchmarkWindow,
  target: Benchmark,
  ownBands: readonly BenchmarkBand[] | undefined,
): MoveChanges {
  const from = gb.benchmarks[window.benchmarkId]
  const changes: MoveChanges = {
    units:
      from === undefined || from.unit === target.unit
        ? undefined
        : { from: from.unit, to: target.unit },
    changingRange: 0,
    aboveMax: 0,
    max: target.max,
    stayingBehind: [],
  }
  for (const member of windowGroup(gb, window)) {
    const was = gb.benchmarks[member.benchmarkId]
    if (was === undefined) continue
    const found = was.sectionId === target.sectionId ? target : copyIn(gb, was.sectionId, target)
    if (found === undefined) {
      changes.stayingBehind.push({
        sectionId: was.sectionId,
        name: gb.sections[was.sectionId]?.name ?? '',
      })
      continue
    }
    const before = bandsFor(was, member)
    const after = ownBands ?? found.bands
    for (const r of Object.values(gb.benchmarkResults)) {
      if (r.windowId !== member.id) continue
      if (bandFor(before, r.score).label !== bandFor(after, r.score).label)
        changes.changingRange += 1
      if (found.max !== undefined && r.score > found.max) changes.aboveMax += 1
    }
  }
  return changes
}

function copyIn(gb: Gradebook, sectionId: SectionId, test: Benchmark): Benchmark | undefined {
  const found = benchmarkInClass(gb, sectionId, test)
  return found.ok ? found.value : undefined
}

// Whether a move changes anything worth saying.
export function moveChangesNothing(changes: MoveChanges): boolean {
  return (
    changes.units === undefined &&
    changes.changingRange === 0 &&
    changes.aboveMax === 0 &&
    changes.stayingBehind.length === 0
  )
}

// The tests a class gives, in the order the teacher put them in.
export function benchmarksForSection(gb: Gradebook, sectionId: SectionId): Benchmark[] {
  return Object.values(gb.benchmarks)
    .filter((b) => b.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

// The sittings of one test, in the order they were given. Date order rather than
// sortOrder, because a window's whole meaning is where it sits in the year.
export function windowsForBenchmark(gb: Gradebook, benchmarkId: BenchmarkId): BenchmarkWindow[] {
  return Object.values(gb.benchmarkWindows)
    .filter((w) => w.benchmarkId === benchmarkId)
    .sort((a, b) =>
      a.givenDate === b.givenDate ? a.sortOrder - b.sortOrder : a.givenDate < b.givenDate ? -1 : 1,
    )
}

export type BenchmarkTrendPoint = {
  windowId: BenchmarkWindowId
  label: string
  givenDate: CalendarDate
  // The raw score, in the test's own units, which is what a teacher reads off the chart.
  score: number
  // The same score as a 0..1 position across the test's own ranges, for drawing it.
  value: number
  band: BenchmarkBand
}

export type BenchmarkTrendInput = {
  benchmarkId: BenchmarkId
  studentId?: StudentId | undefined
}

// One student's scores on one test across the year, or the class mean of them when no
// student is given.
//
// Never narrowed to a grading period: three sittings of a screener across a year are the
// series, and cutting it to one quarter leaves a single point.
//
// Each point is banded by the ranges that applied in its own window, which is the reason
// those live per window -- but its height comes from the test's own ranges, one span for
// the whole series. Those are two different questions. A window that moved its goals would
// otherwise place the same words a minute at two different heights, so a child who read
// the same in September and January would appear to have fallen, and no number up the side
// of the chart could be true of both ends of the line.
export function benchmarkTrend(gb: Gradebook, input: BenchmarkTrendInput): BenchmarkTrendPoint[] {
  const benchmark = gb.benchmarks[input.benchmarkId]
  if (benchmark === undefined) return []
  const points: BenchmarkTrendPoint[] = []
  for (const w of windowsForBenchmark(gb, benchmark.id)) {
    const score = meanScore(gb, w.id, input.studentId)
    if (score === undefined) continue
    const bands = bandsFor(benchmark, w)
    points.push({
      windowId: w.id,
      label: w.label,
      givenDate: w.givenDate,
      score,
      value: benchmarkFraction(benchmark.bands, benchmark.max, score, benchmark.lowerIsBetter),
      band: bandFor(bands, score),
    })
  }
  return points
}

// One student's score, or the mean of everyone assessed. Nothing is invented for a student
// who was not assessed: they are left out rather than counted as a zero.
function meanScore(
  gb: Gradebook,
  windowId: BenchmarkWindowId,
  studentId: StudentId | undefined,
): number | undefined {
  if (studentId !== undefined) return benchmarkResultFor(gb, studentId, windowId)?.score
  const scores = Object.values(gb.benchmarkResults)
    .filter((r) => r.windowId === windowId)
    .map((r) => r.score)
  if (scores.length === 0) return undefined
  return scores.reduce((sum, s) => sum + s, 0) / scores.length
}

// How many students landed in each band in one window, for a distribution.
export type BandCount = { band: BenchmarkBand; count: number }

export function benchmarkDistribution(
  gb: Gradebook,
  windowId: BenchmarkWindowId,
): { bands: BenchmarkBand[]; counts: BandCount[]; assessed: number } | undefined {
  const window = gb.benchmarkWindows[windowId]
  const benchmark = window === undefined ? undefined : gb.benchmarks[window.benchmarkId]
  if (window === undefined || benchmark === undefined) return undefined
  const bands = bandsFor(benchmark, window)
  const counts: BandCount[] = bands.map((band) => ({ band, count: 0 }))
  let assessed = 0
  for (const r of Object.values(gb.benchmarkResults)) {
    if (r.windowId !== windowId) continue
    assessed += 1
    const band = bandFor(bands, r.score)
    const entry = counts.find((c) => c.band === band)
    if (entry !== undefined) entry.count += 1
  }
  return { bands, counts, assessed }
}

export type BenchmarkWindowRow = {
  student: Student
  result: BenchmarkResult | undefined
  band: BenchmarkBand | undefined
}

// Who sat this sitting, in roster order, with the raw score and the band it fell in.
//
// The same active roster the benchmarks grid shows, so the list that opens under a sitting
// holds the same students as the column for it. A student with no result is kept in the
// list with nothing beside them: on a screener that is the meaningful state — not
// assessed — and dropping them would hide who still has to be seen.
export function benchmarkWindowRows(
  gb: Gradebook,
  windowId: BenchmarkWindowId,
): BenchmarkWindowRow[] {
  const window = gb.benchmarkWindows[windowId]
  const benchmark = window === undefined ? undefined : gb.benchmarks[window.benchmarkId]
  if (window === undefined || benchmark === undefined) return []
  const bands = bandsFor(benchmark, window)
  return enrollmentsForSection(gb, benchmark.sectionId)
    .filter((e) => e.status.kind === 'active')
    .map((e) => {
      const student = gb.students[e.studentId]
      const result = benchmarkResultFor(gb, e.studentId, windowId)
      return {
        student,
        result,
        band: result === undefined ? undefined : bandFor(bands, result.score),
      }
    })
    .filter((r): r is BenchmarkWindowRow => r.student !== undefined)
}

// The tests a subject has, for a filter that should not offer an empty screen.
export function benchmarksForSubject(
  gb: Gradebook,
  sectionId: SectionId,
  subjectId: SubjectId,
): Benchmark[] {
  return benchmarksForSection(gb, sectionId).filter((b) => b.subjectId === subjectId)
}
