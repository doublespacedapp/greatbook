import { useState } from 'react'

import { bullets, common, trends } from '@/copy'
import {
  type BenchmarkTrendPoint,
  type ScoreFormat,
  bandRange,
  benchmarkAxis,
  benchmarkTrend,
  scoreText,
} from '@/domain/compute'
import { todayLocal } from '@/domain/dates'
import type { BenchmarkId, StudentId, SubjectId } from '@/domain/ids'
import { firstLast, lastFirst } from '@/domain/names'
import type { Section } from '@/domain/schema'
import { selectBenchmarks, selectRoster, selectSubjectsForSection } from '@/store'

import { useGradebook } from '../app-context'
import { bandStroke, bandsBestFirst } from '../benchmarks/band-color'
import { Empty } from '../components/empty'
import { Field } from '../components/field'
import { Checkbox } from '../components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { type ChartSeries, LineChart, type YAxis } from './line-chart'
import { type ScopeProps, modeOf } from './scope'

const studentColor = '#2a78d6'
const classColor = '#6b6b6b'

type Mode = 'student' | 'class'

// One student's screening across the year, which is what a teacher is asked for at every
// intervention meeting, with the class beside it for context.
//
// One test at a time, because a line joining words a minute to a rubric level would be a
// line through two different measurements. Never narrowed by grading period either: the
// sittings across the year are the series.
export function BenchmarkTrends({ section, scope, onScope }: { section: Section } & ScopeProps) {
  const gb = useGradebook()
  // Who is being read comes from the tab, so a child picked on another source is still the
  // child here. See ./scope.ts.
  const mode = modeOf(scope, 'student')
  const { studentId } = scope
  const [benchmarkId, setBenchmarkId] = useState<BenchmarkId | undefined>()
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>()
  const [compare, setCompare] = useState(true)

  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  const student = roster.find((r) => r.student.id === studentId)?.student ?? roster[0]?.student
  const subjects = selectSubjectsForSection(gb, section.id)
  const subject = subjects.find((s) => s.id === subjectId)
  // The chart's own subject select, which chooses one at a time, so the narrowing is a
  // list of one or of none.
  const benchmarks = selectBenchmarks(gb, section.id, {
    subjectIds: subject === undefined ? [] : [subject.id],
  })
  const benchmark = benchmarks.find((b) => b.id === benchmarkId) ?? benchmarks[0]

  if (benchmarks.length === 0)
    return <Empty title={trends.benchmarks.none.title} body={trends.benchmarks.none.body} />
  if (benchmark === undefined) return null

  const forStudent =
    mode === 'student' && student !== undefined
      ? benchmarkTrend(gb, { benchmarkId: benchmark.id, studentId: student.id })
      : []
  const forClass =
    mode === 'class' || compare ? benchmarkTrend(gb, { benchmarkId: benchmark.id }) : []

  const series: ChartSeries[] = []
  if (mode === 'student' && student !== undefined)
    series.push({
      id: 'student',
      label: firstLast(student),
      color: studentColor,
      points: forStudent.map(toPoint(benchmark.unit, benchmark.scoreFormat)),
    })
  if (mode === 'class' || compare)
    series.push({
      id: 'class',
      label: trends.classAverage,
      color: classColor,
      muted: mode === 'student',
      points: forClass.map(toPoint(benchmark.unit, benchmark.scoreFormat)),
    })

  const dates = [...forStudent, ...forClass].map((p) => p.givenDate).sort()
  const range = {
    start: dates[0] ?? todayLocal(),
    end: dates[dates.length - 1] ?? todayLocal(),
  }

  // The side of the chart, in the test's own units: round scores to read off, the ranges
  // ruled across the plot in the legend's colors, and the unit said once.
  const axis = benchmarkAxis(
    benchmark.bands,
    benchmark.max,
    benchmark.lowerIsBetter,
    benchmark.scoreFormat,
  )
  const yAxis: YAxis = {
    ticks: axis.ticks.map((tick) => ({
      at: tick.at,
      label: scoreText(tick.score, benchmark.scoreFormat),
    })),
    caption: trends.benchmarks.axis(benchmark.unit, benchmark.lowerIsBetter),
    marks: axis.marks.map((mark) => ({
      at: mark.at,
      label: mark.band.label,
      color: bandStroke(mark.band),
    })),
  }

  const title = bullets(
    [
      mode === 'student' ? (student === undefined ? '' : firstLast(student)) : section.name,
      benchmark.name,
    ].filter((x) => x !== ''),
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className="bg-card flex w-64 flex-none flex-col gap-4 overflow-y-auto border-r p-4">
        <Tabs
          value={mode}
          onValueChange={(v) => {
            onScope({ ...scope, mode: v as Mode })
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="student">{trends.mode.student}</TabsTrigger>
            <TabsTrigger value="class">{trends.mode.class}</TabsTrigger>
          </TabsList>
        </Tabs>
        {mode === 'student' && (
          <Field label={common.student}>
            <Select
              value={student?.id ?? ''}
              onValueChange={(v) => {
                onScope({ mode: 'student', studentId: v as StudentId })
              }}
            >
              <SelectTrigger aria-label={common.student}>
                <SelectValue placeholder={common.choose} />
              </SelectTrigger>
              <SelectContent>
                {roster.map((r) => (
                  <SelectItem key={r.student.id} value={r.student.id}>
                    {lastFirst(r.student)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {subjects.length > 1 && (
          <Field label={common.subject}>
            <Select
              value={subject?.id ?? 'all'}
              onValueChange={(v) => {
                setSubjectId(v === 'all' ? undefined : (v as SubjectId))
                setBenchmarkId(undefined)
              }}
            >
              <SelectTrigger aria-label={common.subject}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{trends.benchmarks.everySubject}</SelectItem>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.symbol !== undefined ? `${s.symbol} ` : ''}
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {benchmarks.length > 1 && (
          <Field label={common.benchmark}>
            <Select
              value={benchmark.id}
              onValueChange={(v) => {
                setBenchmarkId(v as BenchmarkId)
              }}
            >
              <SelectTrigger aria-label={common.benchmark}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {benchmarks.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {trends.benchmarks.named(b.name, b.unit)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {mode === 'student' && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={compare}
              onCheckedChange={(v) => {
                setCompare(v === true)
              }}
            />
            {trends.compare}
          </label>
        )}
        <Field label={trends.benchmarks.ranges}>
          <div className="flex flex-col gap-1">
            {bandsBestFirst(benchmark.bands, benchmark.lowerIsBetter).map(
              ({ band, index, color }) => (
                <span key={index} className="flex items-center gap-2 text-xs">
                  <span
                    className="inline-block size-3 flex-none rounded-sm border"
                    style={{ background: color }}
                  />
                  <span className="min-w-0 flex-1 truncate">{band.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {bandRange(benchmark.bands, benchmark.max, band, benchmark.scoreFormat)}
                  </span>
                </span>
              ),
            )}
          </div>
        </Field>
        <span className="text-muted-foreground text-xs">{trends.benchmarks.wholeYear}</span>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <section className="bg-card rounded-lg border px-5 pt-4 pb-2">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold">{title}</h2>
            <div className="flex items-center gap-3 text-xs">
              {series.map((s) => (
                <span key={s.id} className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3.5" style={{ background: s.color }} />
                  {s.label}
                </span>
              ))}
            </div>
          </div>
          {series.every((s) => s.points.length === 0) ? (
            <Empty compact title={trends.benchmarks.empty} />
          ) : (
            <LineChart
              series={series}
              start={range.start}
              end={range.end}
              ariaLabel={trends.benchmarks.chartLabel(title)}
              yAxis={yAxis}
            />
          )}
        </section>
      </div>
    </div>
  )
}

// The chart draws a 0..1 position, but every figure a teacher reads off it -- on hover, at
// the end of the line -- is the raw score in the test's own units, because that is what the
// screener reported. The position is an artifact of plotting and is not a number anyone
// ever gave them.
function toPoint(unit: string | undefined, format: ScoreFormat) {
  return (p: BenchmarkTrendPoint) => ({
    x: p.givenDate,
    y: p.value,
    title: trends.benchmarks.sitting(p.label, scoreText(p.score, format), unit, p.band.label),
    value: trends.benchmarks.value(scoreText(p.score, format), unit),
  })
}
