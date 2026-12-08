import { LineChart as LineChartIcon, Table2, X } from 'lucide-react'
import { useState } from 'react'

import { bullets, common, explore, trends } from '@/copy'
import {
  type DistributionBin,
  classTrend,
  countsForStandard,
  lateDeduction,
  pooledDistribution,
  scoredFraction,
  studentTrend,
} from '@/domain/compute'
import { rangeBounds, todayLocal } from '@/domain/dates'
import { isTabOn } from '@/domain/tabs'
import type { AssignmentId, StandardId, StudentId, SubjectId } from '@/domain/ids'
import { firstLast, lastFirst } from '@/domain/names'
import { scoreFor } from '@/domain/query'
import {
  selectAssignmentSummary,
  selectAssignments,
  selectRoster,
  selectStandards,
  selectSubjectsForSection,
  selectTerms,
} from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { TourHelp } from '../tour/tour-help'
import { BehaviorTrends } from './behavior-trends'
import { BenchmarkTrends } from './benchmark-trends'
import { CalendarTrends } from './calendar-trends'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { Field } from '../components/field'
import { FilterPicker } from '../components/filter-picker'
import { HoverHint } from '../components/hover-hint'
import { Checkbox } from '../components/ui/checkbox'
// The same picker the assignment panel adds standards with, so a teacher who has tagged
// one piece of work already knows how to put one on the chart.
import { StandardPicker } from '../grid/standard-picker'
import { standardName, standardShort } from '../lib/standard-text'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { useCurrentSection } from '../hooks/use-current-section'
import { DateFilter } from '../components/date-filter'
import { rangeLabel, resolveRange } from '../lib/date-range'
import { formatDate } from '../lib/format'
import { anchor } from '../tour/anchors'
import { Histogram } from './histogram'
import { type ChartSeries, LineChart } from './line-chart'
import { type TrendScope, modeOf, unchosen } from './scope'
import { WaySwitch } from '../components/layout-switch'
import type { TrendsWay } from '@/store'
import { DataView } from './table/data-view'
import { KeptPart } from '../shell/kept-view'

// Categorical series colors in the validated order (see docs/ux/canvas/src/data.mjs).
const seriesColors = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100']
const classColor = '#6b6b6b'
const MAX_SERIES = 4

// What is being charted, held as one place per color rather than as a list.
//
// A list indexed for its colors repaints every line below the one taken away, which is
// unreadable when the thing taken away is a chip the teacher just pressed the X on. A
// standard here keeps the slot it was given until it leaves, and a new one takes the
// lowest empty slot, so a color means one standard for as long as it is on the chart.
type Slots = readonly (StandardId | undefined)[]

const emptySlots: Slots = Array.from({ length: MAX_SERIES }, () => undefined)

// The slots as they stand against the standards this subject and these dates actually
// offer: anything else has left, and its color is free again.
function liveSlots(slots: Slots, offered: readonly StandardId[]): Slots {
  return emptySlots.map((_, i) => {
    const id = slots[i]
    return id !== undefined && offered.includes(id) ? id : undefined
  })
}

function addToSlots(slots: Slots, id: StandardId): Slots {
  const free = slots.indexOf(undefined)
  if (free === -1) return slots
  return slots.map((held, i) => (i === free ? id : held))
}

function removeFromSlots(slots: Slots, id: StandardId): Slots {
  return slots.map((held) => (held === id ? undefined : held))
}

type Mode = 'student' | 'class'

// Which set of results is being charted. Grades and benchmarks are read on different
// axes and in different units, so they are two charts rather than two lines on one.
type Source = 'grades' | 'benchmarks' | 'behaviors' | 'calendar'

export function TrendsView() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const [source, setSource] = useState<Source>('grades')
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const terms = section === undefined ? [] : selectTerms(gb, section.id)
  // Resolved the same way as every other tab. See src/ui/lib/date-range.ts.
  const dateRange = resolveRange(rangeChoice, terms)
  // Who is being read, held here rather than by each source, so flipping between sources
  // keeps the answer -- the same reason the date range is shared. See ./scope.ts.
  const [scope, setScope] = useState<TrendScope>(unchosen)
  const mode = modeOf(scope, 'student')
  const { studentId } = scope
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>()
  const [chosen, setChosen] = useState<Slots | undefined>()
  const [compare, setCompare] = useState(true)
  // Empty is the latest scored assignment, the one a teacher most likely came to see.
  const [assignmentIds, setAssignmentIds] = useState<readonly AssignmentId[]>([])
  const way = usePrefs((p) => p.trendsWay)
  const setWay = usePrefs((p) => p.setTrendsWay)

  if (section === undefined) return null
  const benchmarksMode = isTabOn(section, 'benchmarks')
  const behaviorsMode = isTabOn(section, 'behaviors')
  const calendarMode = isTabOn(section, 'calendar')
  // A source a class has turned off is not a source. A remembered choice that no longer
  // applies falls back to grades rather than showing an empty tab.
  //
  // A switch rather than the chain of conditionals this was: with a fourth source the
  // expression stopped being readable, and a switch over the union stops compiling if a
  // fifth is added without saying what turns it on.
  const offered = (s: Source) => {
    switch (s) {
      case 'grades':
        return true
      case 'benchmarks':
        return benchmarksMode
      case 'behaviors':
        return behaviorsMode
      case 'calendar':
        return calendarMode
    }
  }
  const chosenSource: Source = offered(source) ? source : 'grades'

  // The two pieces every version of this toolbar has, wherever the rest of it is assembled.
  //
  // The table builds its own strip -- what it offers there depends on a dataset only it
  // knows about -- so these are handed to it rather than being trapped in the one below.
  const waySwitch = (
    <WaySwitch<TrendsWay>
      value={way}
      onChange={setWay}
      label={explore.way.showAs}
      tourAnchor="trends-table"
      choices={[
        { value: 'chart', text: explore.way.chart, icon: <LineChartIcon /> },
        { value: 'data', text: explore.way.data, icon: <Table2 /> },
      ]}
    />
  )
  const tourHelp = <TourHelp view="trends" label={common.whatThisTabIsFor} />

  // Always a strip, even for a class with neither of the other two sources, because the
  // question mark belongs on every tab and this is the only toolbar the charts have. What
  // varies is whether there is anything to switch between.
  //
  // The charts-or-table switch leads it, where every other data tab puts the switch that
  // says which way you are looking at the tab -- and, as that control's own comment has it,
  // everything after it belongs to that way. So the source strip is part of the charts.
  const sourceSwitch = (
    <Toolbar>
      {waySwitch}
      {(benchmarksMode || behaviorsMode || calendarMode) && (
        <Tabs
          value={chosenSource}
          onValueChange={(v) => {
            setSource(v as Source)
          }}
        >
          <TabsList {...anchor('trends-source')}>
            <TabsTrigger value="grades">{trends.source.grades}</TabsTrigger>
            {benchmarksMode && <TabsTrigger value="benchmarks">{common.benchmarks}</TabsTrigger>}
            {behaviorsMode && <TabsTrigger value="behaviors">{common.behaviors}</TabsTrigger>}
            {calendarMode && <TabsTrigger value="calendar">{trends.source.calendar}</TabsTrigger>}
          </TabsList>
        </Tabs>
      )}
      <div className="flex-1" />
      {tourHelp}
    </Toolbar>
  )

  // The figures, in place of the charts. Always the marks for the whole class, as one row
  // per fact.
  //
  // It used to open on whichever body of figures the card behind it was drawing, which
  // sounded helpful and was not: the same press landed somewhere different depending on
  // which chart happened to be up, so the table had no shape a teacher could learn. One
  // starting point, and the rail changes it in a press.
  //
  // The table and each of the other sources are kept once seen, so a table arranged a
  // certain way, or a chart scrolled to, is still that way after a look at another. See
  // KeptPart. The grades charts are not wrapped: everything they are set to is held by
  // this component, which stays.
  const charts = way === 'chart'
  const kept = (
    <>
      <KeptPart name="data" shown={!charts}>
        <DataView section={section} initial="scores" lead={waySwitch} trail={tourHelp} />
      </KeptPart>
      <KeptPart name="benchmarks" shown={charts && chosenSource === 'benchmarks'}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {sourceSwitch}
          <BenchmarkTrends section={section} scope={scope} onScope={setScope} />
        </div>
      </KeptPart>
      <KeptPart name="behaviors" shown={charts && chosenSource === 'behaviors'}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {sourceSwitch}
          <BehaviorTrends section={section} scope={scope} onScope={setScope} />
        </div>
      </KeptPart>
      <KeptPart name="calendar" shown={charts && chosenSource === 'calendar'}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {sourceSwitch}
          <CalendarTrends section={section} scope={scope} onScope={setScope} />
        </div>
      </KeptPart>
    </>
  )
  // The same two places in what is returned either way, so the kept parts are the same
  // ones whether or not the grades charts are beside them.
  if (!charts || chosenSource !== 'grades')
    return (
      <>
        {kept}
        {null}
      </>
    )

  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  const student = roster.find((r) => r.student.id === studentId)?.student ?? roster[0]?.student
  const subjects = selectSubjectsForSection(gb, section.id)
  const subject = subjects.find((s) => s.id === subjectId) ?? subjects[0]
  const assignments = selectAssignments(gb, section.id, {
    range: dateRange,
    // One subject at a time here: the chart's own select chooses which, and its lines are
    // one subject's work.
    subjectIds: subject === undefined ? [] : [subject.id],
  })
  // Every standard with work in these dates, tagged with it or with anything under it: a
  // standard that holds others has a line of its own, the average of the whole branch.
  const standards = selectStandards(gb, section.id).filter(
    (s) => s.subjectId === subject?.id && assignments.some((a) => countsForStandard(gb, a, s.id)),
  )
  // Three to start with, which is enough to show what the chart is for and leaves a color
  // free to add a fourth without first taking one away.
  const chartable = standards.map((s) => s.id)
  const slots = liveSlots(
    chosen ?? emptySlots.map((_, i) => (i < 3 ? chartable[i] : undefined)),
    chartable,
  )
  const selected = slots.filter((id): id is StandardId => id !== undefined)
  const colorOf = (id: StandardId) => seriesColors[slots.indexOf(id)] ?? classColor

  // The chart's x axis. A range open at either end is closed by the work being drawn,
  // because an axis has to start and end somewhere.
  const dates = assignments.map((a) => a.dueDate).sort()
  const axis = rangeBounds(dateRange, dates) ?? { start: todayLocal(), end: todayLocal() }

  const series: ChartSeries[] = []
  selected.forEach((standardId) => {
    const standard = gb.standards[standardId]
    if (standard === undefined) return
    const color = colorOf(standardId)
    const points =
      mode === 'student' && student !== undefined
        ? studentTrend(gb, {
            studentId: student.id,
            standardId,
            sectionId: section.id,
            range: dateRange,
          }).map((p) => ({ x: p.dueDate, y: p.value, title: p.title }))
        : classTrend(gb, { sectionId: section.id, range: dateRange, standardId }).map((p) => ({
            x: p.dueDate,
            y: p.value,
            title: p.title,
          }))
    series.push({ id: standardId, label: standardShort(standard), color, points })
  })
  if (mode === 'student' && compare && subject !== undefined) {
    series.push({
      id: 'class',
      label: trends.classAverage,
      color: classColor,
      muted: true,
      points: classTrend(gb, {
        sectionId: section.id,
        range: dateRange,
        subjectId: subject.id,
      }).map((p) => ({
        x: p.dueDate,
        y: p.value,
        title: p.title,
      })),
    })
  }

  const latestScored =
    [...assignments].reverse().find((a) => selectAssignmentSummary(gb, a.id)?.scored) ??
    assignments[assignments.length - 1]
  const picked = assignments.filter((a) => assignmentIds.includes(a.id))
  const shownAssignments =
    picked.length > 0 ? picked : latestScored === undefined ? [] : [latestScored]
  const summaries = shownAssignments.flatMap((a) => {
    const summary = selectAssignmentSummary(gb, a.id)
    return summary === undefined ? [] : [summary]
  })
  const distribution = summaries.length === 0 ? undefined : pooledDistribution(summaries)
  // The bins this child's scores fall in, one per assignment shown.
  const highlightBins: number[] = []
  if (mode === 'student' && student !== undefined && distribution !== undefined) {
    for (const a of shownAssignments) {
      const score = scoreFor(gb, student.id, a.id)
      if (score?.status.kind !== 'scored') continue
      // Docked the same way the bins were, or this child would be marked in a band the
      // histogram beside them does not put them in.
      const value =
        lateDeduction(score, a, section.gradingPolicy.latePenalty)?.adjusted ?? score.status.value
      const f = Math.min(1, scoredFraction(value, a.scoreType, gb.scales, score.status.outOf))
      const bin = distribution.findIndex((b: DistributionBin) => f >= b.min && f < b.max)
      if (bin !== -1 && !highlightBins.includes(bin)) highlightBins.push(bin)
    }
  }

  const title = bullets([
    mode === 'student' ? (student === undefined ? '' : firstLast(student)) : section.name,
    subject?.name ?? '',
    rangeLabel(dateRange, terms),
  ])

  return (
    <>
      {kept}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {sourceSwitch}
        <div className="flex min-h-0 min-w-0 flex-1">
          <aside
            className="bg-card flex w-64 flex-none flex-col gap-4 overflow-y-auto border-r p-4"
            {...anchor('trends-picks')}
          >
            <Tabs
              value={mode}
              onValueChange={(v) => {
                setScope({ ...scope, mode: v as Mode })
              }}
            >
              <TabsList className="w-full" {...anchor('trends-mode')}>
                <TabsTrigger value="student">{trends.mode.student}</TabsTrigger>
                <TabsTrigger value="class">{trends.mode.class}</TabsTrigger>
              </TabsList>
            </Tabs>
            {mode === 'student' && (
              <Field label={common.student}>
                <Select
                  value={student?.id ?? ''}
                  onValueChange={(v) => {
                    setScope({ mode: 'student', studentId: v as StudentId })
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
                  value={subject?.id ?? ''}
                  onValueChange={(v) => {
                    setSubjectId(v as SubjectId)
                    setChosen(undefined)
                    setAssignmentIds([])
                  }}
                >
                  <SelectTrigger aria-label={common.subject}>
                    <SelectValue placeholder={common.choose} />
                  </SelectTrigger>
                  <SelectContent>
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
            {/* What is on the chart, and a search to put something else there.

              Every standard the subject has used to be a checkbox in this rail, which is a
              column a teacher scrolls past for a class tagged against sixty of them. What
              is drawn is at most four, so the four are what the rail shows -- each in its
              own color, each with the X that takes it off -- and the rest are found the way
              standards are found everywhere else in the app, by typing part of a code or a
              name. */}
            <Field label={common.standards}>
              {standards.length === 0 && (
                <span className="text-muted-foreground text-xs">{trends.grades.noStandards}</span>
              )}
              <div className="flex flex-wrap items-center gap-1.5" {...anchor('trends-standards')}>
                {selected.map((id) => {
                  const s = standards.find((x) => x.id === id)
                  if (s === undefined) return null
                  return (
                    <span
                      key={id}
                      className="bg-background flex h-6 items-center gap-1.5 rounded-lg border pr-1 pl-2 text-xs"
                    >
                      <span
                        aria-hidden="true"
                        className="inline-block h-0.5 w-3 flex-none"
                        style={{ background: colorOf(id) }}
                      />
                      <HoverHint hint={standardName(s)}>
                        <span className="tabular-nums">{standardShort(s)}</span>
                      </HoverHint>
                      <button
                        type="button"
                        aria-label={common.removeThing(standardShort(s))}
                        className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg p-0.5"
                        onClick={() => {
                          setChosen(removeFromSlots(slots, id))
                        }}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  )
                })}
                {standards.length > 0 && (
                  <StandardPicker
                    options={standards
                      .filter((s) => !selected.includes(s.id))
                      .map((s) => ({ id: s.id, code: s.code, label: s.label }))}
                    onPick={(id) => {
                      setChosen(addToSlots(slots, id))
                    }}
                    disabled={selected.length >= MAX_SERIES}
                  />
                )}
              </div>
              {standards.length > MAX_SERIES && (
                <span className="text-muted-foreground text-xs">
                  {trends.grades.upTo(MAX_SERIES)}
                </span>
              )}
            </Field>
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
            {/* No Field around it: the trigger already says "Dates" and what is chosen. */}
            <DateFilter
              terms={terms}
              range={dateRange}
              onChange={(next) => {
                setShared({ range: next })
              }}
            />
          </aside>

          <div
            className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
            {...anchor('trends-chart')}
          >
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
                <Empty compact title={trends.grades.empty} />
              ) : (
                <LineChart
                  series={series}
                  start={axis.start}
                  end={axis.end}
                  ariaLabel={trends.grades.chartLabel(title)}
                />
              )}
            </section>

            {latestScored !== undefined && distribution !== undefined && (
              <section className="bg-card rounded-lg border px-5 pt-4 pb-2">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    {/* Several at once pool their scores, as the pickers on every other tab
                        mean any of these. */}
                    <FilterPicker
                      label={common.assignment}
                      forms={common.counted.assignments}
                      chosen={assignmentIds}
                      onChange={setAssignmentIds}
                      emptyLabel={latestScored.title}
                      options={[...assignments].reverse().map((a) => ({
                        value: a.id,
                        label: bullets([a.title, formatDate(a.dueDate)]),
                        short: a.title,
                      }))}
                    />
                    <span>{trends.grades.classResults}</span>
                  </h2>
                </div>
                <Histogram
                  bins={distribution}
                  highlight={highlightBins}
                  highlightLabel={
                    student === undefined ? undefined : (student.preferredName ?? student.firstName)
                  }
                  ariaLabel={trends.grades.distributionLabel(
                    shownAssignments.map((a) => a.title).join(', '),
                  )}
                />
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
