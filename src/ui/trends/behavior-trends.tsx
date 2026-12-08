import { useState } from 'react'

import { bullets, common, dates, trends } from '@/copy'
import type { BehaviorDay, BehaviorTally, BehaviorWeekday } from '@/domain/compute'
import type { AntecedentId, BehaviorId, StudentId } from '@/domain/ids'
import { weekdayOf } from '@/domain/dates'
import { lastFirst } from '@/domain/names'
import type { BehaviorKind, Section } from '@/domain/schema'
import {
  selectAntecedents,
  selectBehaviorTrends,
  selectBehaviors,
  selectRoster,
  selectTerms,
} from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { DateFilter } from '../components/date-filter'
import { rangeLabel, resolveRange } from '../lib/date-range'
import { Empty } from '../components/empty'
import { Field } from '../components/field'
import { FilterPicker } from '../components/filter-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { Bars } from './bars'
import { BehaviorCountingControl } from './behavior-counting'
import { BehaviorLineChart } from './behavior-lines'
import { BehaviorTable } from './behavior-table'
import { useBehaviorCounting } from './use-behavior-counting'
import { Card } from './card'
import { usePointerHint } from './pointer-hint'
import { shareOf } from './share'
import { type ScopeProps, modeOf } from './scope'
import { kindStroke } from '../behaviors/kind-color'
import { formatDate } from '../lib/format'

// What a behavior log looks like from a distance: how the term has gone week by week,
// what is actually being recorded, what comes before it, and when in the day.
//
// Counts rather than rates. A rate needs a denominator -- days present, lessons taught --
// that this app does not have, and inventing one would put a number on screen that looks
// precise and is not.
export function BehaviorTrends({ section, scope, onScope }: { section: Section } & ScopeProps) {
  const gb = useGradebook()
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  // Empty is every one, as on the behaviors log.
  const [behaviorIds, setBehaviorIds] = useState<readonly BehaviorId[]>([])
  const [antecedentIds, setAntecedentIds] = useState<readonly AntecedentId[]>([])
  const [kinds, setKinds] = useState<readonly BehaviorKind[]>([])

  const terms = selectTerms(gb, section.id)
  // Resolved the same way as every other tab: the period today falls in unless the teacher
  // chose otherwise. See src/ui/lib/date-range.ts.
  const range = resolveRange(rangeChoice, terms)
  const period = rangeLabel(range, terms)
  const roster = selectRoster(gb, section.id)
  // Null is the whole class, which is what this source's filters take. A child picked on
  // another source arrives as an id the roster may not hold, so it is looked up here rather
  // than trusted -- switching class must not leave a name from the last one on screen.
  const studentId: StudentId | null =
    modeOf(scope, 'class') === 'class'
      ? null
      : (roster.find((r) => r.student.id === scope.studentId)?.student.id ??
        roster[0]?.student.id ??
        null)
  const behaviors = selectBehaviors(gb, section.id)
  const antecedents = selectAntecedents(gb, section.id)
  const counting = useBehaviorCounting()
  const summary = selectBehaviorTrends(
    gb,
    section.id,
    range,
    {
      ...(studentId === null ? {} : { studentId }),
      behaviorIds,
      antecedentIds,
      kinds,
    },
    counting,
  )
  // How much a figure is, in what is being counted.
  const amount = counting.kind === 'episodes' ? trends.behaviors.episodes : trends.behaviors.records

  // What the interfering records cost in teaching is not here. It is a figure about time,
  // read against the timetable, and is on the Time source beside what being away from the
  // class costs. See calendar-trends.tsx.

  const who =
    studentId === null ? section.name : (gb.students[studentId]?.firstName ?? common.student)
  // Which way a day's hover reads. A class asks which children made up a Monday and one
  // child asks which behaviors did, which is the scope the rest of the panel is already on.
  const breakdown: Breakdown = studentId === null ? 'students' : 'behaviors'

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className="bg-card flex w-64 flex-none flex-col gap-4 overflow-y-auto border-r p-4">
        <Tabs
          value={modeOf(scope, 'class')}
          onValueChange={(v) => {
            onScope(
              v === 'class'
                ? { mode: 'class', studentId: scope.studentId }
                : { mode: 'student', studentId: scope.studentId },
            )
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="student">{trends.mode.student}</TabsTrigger>
            <TabsTrigger value="class">{trends.mode.class}</TabsTrigger>
          </TabsList>
        </Tabs>

        {studentId !== null && (
          <Field label={common.student}>
            <Select
              value={studentId}
              onValueChange={(v) => {
                onScope({ mode: 'student', studentId: v as StudentId })
              }}
            >
              {/* Named, the way the other three sources name theirs and the way the three
                  narrowings below name theirs. The Field label above it is not tied to the
                  trigger, so without this the control announces as whichever child is
                  chosen and nothing says what the control is for. */}
              <SelectTrigger className="w-full" aria-label={common.student}>
                <SelectValue />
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

        {/* No Field around it: the trigger already says "Dates" and what is chosen. */}
        <DateFilter
          terms={terms}
          range={range}
          onChange={(next) => {
            setShared({ range: next })
          }}
        />

        {/* The three narrowings the behaviors log already offers, so a teacher who found
            what they were looking for in the list has the same handles on the chart of
            it. Each is hidden until the class has something to put in it. */}
        {/* The narrowings the behaviors log offers, with the same pickers, so several can
            be chosen at once and any of them is enough. Each is hidden until the class has
            something to put in it. */}
        <div className="flex flex-wrap gap-2">
          {behaviors.length > 1 && (
            <FilterPicker
              label={common.behavior}
              forms={common.counted.behaviors}
              chosen={behaviorIds}
              onChange={setBehaviorIds}
              options={behaviors.map((b) => ({ value: b.behavior.id, label: b.behavior.name }))}
            />
          )}
          {antecedents.length > 0 && (
            <FilterPicker
              label={common.antecedent}
              forms={common.counted.antecedents}
              chosen={antecedentIds}
              onChange={setAntecedentIds}
              options={antecedents.map((a) => ({
                value: a.antecedent.id,
                label: a.antecedent.name,
              }))}
            />
          )}
          <FilterPicker<BehaviorKind>
            label={common.kind}
            forms={common.counted.kinds}
            chosen={kinds}
            onChange={setKinds}
            options={[
              { value: 'interfering', label: trends.behaviors.kind.interfering },
              { value: 'desired', label: trends.behaviors.kind.desired },
            ]}
          />
        </div>

        <BehaviorCountingControl
          summary={trends.behaviors.counting.summary(summary.total, summary.units.length)}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {terms.length === 0 ? (
          <Empty title={trends.behaviors.noTerms.title} body={trends.behaviors.noTerms.body} />
        ) : summary.total === 0 ? (
          <Empty title={trends.behaviors.nothing} />
        ) : (
          <>
            {/* Named after what it is reading rather than after the chart, the way the
                grades and benchmark trends name theirs. The chart is described under it. */}
            <Card title={bullets([who, period])} hint={trends.behaviors.weekByWeekHint}>
              <DayBars days={summary.days} breakdown={breakdown} amount={amount} />
            </Card>

            {/* The three lists side by side, in the order a record is read in: what came
                before, what happened, what was done. Narrow enough that a long name wraps
                rather than setting the card's width.

                A count beside each bar and nothing else: no share, and no total it would be
                a share of. One unit can name three behaviors, so there is no one total the
                cards could all be read against. */}
            <div className="grid gap-3 md:grid-cols-3">
              <Card
                title={trends.behaviors.whatCameBefore}
                hint={summary.antecedents.length === 0 ? trends.behaviors.noAntecedents : undefined}
              >
                <Ranked rows={summary.antecedents} total={summary.units.length} />
              </Card>
              <Card title={trends.behaviors.whatWasRecorded}>
                <Ranked rows={summary.behaviors} total={summary.behaviorsNamed} />
              </Card>
              <Card title={trends.behaviors.whatWasDone}>
                <Ranked rows={summary.consequences} total={summary.units.length} />
              </Card>
            </div>

            {/* The two "when" questions side by side. They are the same question at two
                scales -- which day, and which hour of it -- and a teacher checking whether it
                is Monday mornings is reading both at once. */}
            <div className="grid gap-3 lg:grid-cols-2">
              <Card title={trends.behaviors.dayOfWeek}>
                <BehaviorLineChart
                  lines={summary.byWeekday}
                  ariaLabel={trends.behaviors.dayOfWeek}
                  points={summary.weekdays.map((d) => ({
                    key: String(d.weekday),
                    label: dates.weekdayShort(d.weekday),
                    total: d.count,
                    totalLabel: trends.behaviors.day(
                      dates.weekday(d.weekday),
                      amount(d.count),
                      d.interfering,
                      d.desired,
                    ),
                    hint: breakdownOf(d, breakdown, amount),
                  }))}
                />
              </Card>
              <Card title={trends.behaviors.timeOfDay}>
                {summary.hours.length === 0 ? (
                  <p className="text-muted-foreground text-sm">{trends.behaviors.noTimes}</p>
                ) : (
                  <BehaviorLineChart
                    lines={summary.byHour}
                    ariaLabel={trends.behaviors.timeOfDay}
                    points={summary.hours.map((h) => ({
                      key: String(h.hour),
                      label: hourLabel(h.hour),
                      total: h.count,
                      totalLabel: trends.schedule.hoverLine(hourLabel(h.hour), amount(h.count)),
                      hint: [
                        trends.schedule.hoverLine(hourLabel(h.hour), amount(h.count)),
                        trends.behaviors.split(h.interfering, h.desired),
                      ],
                    }))}
                  />
                )}
              </Card>
            </div>

            <Card
              title={
                counting.kind === 'episodes'
                  ? trends.behaviors.table.episodes
                  : trends.behaviors.table.records
              }
            >
              <BehaviorTable
                units={summary.units}
                counting={counting}
                withStudent={studentId === null}
              />
            </Card>
          </>
        )}
      </div>
    </div>
  )
}

const W = 900
const H = 190
const M = { l: 34, r: 16, t: 16, b: 26 }

// Interfering up and desired down from a shared baseline.
//
// Stacking them would add a good week to a bad one and call the result middling, which is
// the opposite of what a teacher needs to see. Two directions keep them separate while
// still letting one day be compared with the next at a glance.
function DayBars({
  days,
  breakdown,
  amount,
}: {
  days: BehaviorDay[]
  breakdown: Breakdown
  amount: (n: number) => string
}) {
  const max = Math.max(1, ...days.map((d) => Math.max(d.interfering, d.desired)))
  const slot = (W - M.l - M.r) / Math.max(1, days.length)
  // Mondays are labeled, every one when there is room and every few weeks when the range
  // is long, so a year's worth of dates does not collide.
  const mondays = days.filter((d) => weekdayOf(d.date) === 1).map((d) => d.date)
  const every = Math.max(1, Math.ceil(60 / (slot * 5)))
  const labeledDates = new Set(mondays.filter((_, i) => i % every === 0))
  const half = (H - M.t - M.b) / 2
  const mid = M.t + half
  const width = Math.min(26, slot * 0.6)
  const { over, hint } = usePointerHint()

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full"
      role="img"
      aria-label={trends.behaviors.days(
        days.map((d) => ({
          date: formatDate(d.date),
          interfering: d.interfering,
          desired: d.desired,
        })),
      )}
    >
      {/* Hairlines, at the top of each half and on the baseline. */}
      <line x1={M.l} y1={mid} x2={W - M.r} y2={mid} className="stroke-border" strokeWidth={1} />
      <line
        x1={M.l}
        y1={M.t}
        x2={W - M.r}
        y2={M.t}
        className="stroke-border"
        strokeWidth={1}
        strokeDasharray="2 4"
      />
      <text
        x={M.l - 6}
        y={M.t + 4}
        textAnchor="end"
        fontSize={11}
        className="fill-muted-foreground"
      >
        {max}
      </text>
      <text
        x={M.l - 6}
        y={mid + 4}
        textAnchor="end"
        fontSize={11}
        className="fill-muted-foreground"
      >
        0
      </text>

      {days.map((d, i) => {
        const x = M.l + i * slot + slot / 2 - width / 2
        const up = (d.interfering / max) * half
        const down = (d.desired / max) * half
        const labeled = labeledDates.has(d.date)
        return (
          <g
            key={d.date}
            data-day={d.date}
            data-count={d.count}
            // The day said on hover, over the whole of its slot and not only its bars: a
            // day with one record has a bar a few pixels tall, and a day with none has
            // nothing to point at.
            // The date, then who or what made it up, as a day of the week reads.
            {...over([formatDate(d.date), ...breakdownOf(d, breakdown, amount)])}
          >
            <rect
              x={M.l + i * slot}
              y={M.t}
              width={slot}
              height={H - M.t - M.b}
              fill="transparent"
            />
            {d.interfering > 0 && (
              <rect
                x={x}
                y={mid - up}
                width={width}
                height={up}
                rx={2}
                fill={kindStroke.interfering}
              />
            )}
            {d.desired > 0 && (
              <rect x={x} y={mid} width={width} height={down} rx={2} fill={kindStroke.desired} />
            )}
            {labeled && (
              <text
                x={M.l + i * slot + slot / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize={11}
                className="fill-muted-foreground"
              >
                {formatDate(d.date)}
              </text>
            )}
          </g>
        )
      })}
      {hint}
    </svg>
  )
}

// A ranked list as bars in a row rather than a pie: reading one length against another is
// something people are good at, and reading two angles is not.
//
// The same rows the Time source draws, so a name is as wide as it needs and is never cut off.
//
// The share is on the hover and not on the row. Behaviors are out of the behaviors named
// and antecedents out of the records, because one record can name three behaviors.
function Ranked({ rows, total }: { rows: BehaviorTally[]; total: number }) {
  if (rows.length === 0)
    return <p className="text-muted-foreground text-sm">{trends.behaviors.nothingToShow}</p>
  return (
    <Bars
      wrap
      rows={rows.map((r) => ({
        id: r.id,
        name: r.name,
        value: r.count,
        color: r.kind === undefined ? 'var(--primary)' : kindStroke[r.kind],
        figures: [String(r.count)],
        hint: [bullets([trends.behaviors.breakdownLine(r.name, r.count), shareOf(r.count, total)])],
      }))}
    />
  )
}

// Which of a day's two breakdowns the hover shows.
type Breakdown = 'students' | 'behaviors'

// How many rows of a breakdown a hover card holds. The card is capped at max-w-xs, and a
// class of thirty names in it is a wall rather than an answer; the rows are ranked, so the
// five shown are the five being asked about, and the log grid is where a whole class day by
// day already lives.
const BREAKDOWN_ROWS = 5

// What a day says on hover: how much it was, what color it was, and the few who or what
// made it up.
function breakdownOf(
  day: Omit<BehaviorWeekday, 'weekday'>,
  breakdown: Breakdown,
  amount: (n: number) => string,
): string[] {
  if (day.count === 0) return [trends.behaviors.nothingThatDay]
  const rows = breakdown === 'students' ? day.students : day.behaviors
  const shown = rows.slice(0, BREAKDOWN_ROWS)
  return [
    amount(day.count),
    trends.behaviors.split(day.interfering, day.desired),
    ...shown.map((r) => trends.behaviors.breakdownLine(r.name, r.count)),
    ...(rows.length > shown.length ? [trends.behaviors.andMore(rows.length - shown.length)] : []),
  ]
}

// Midnight and noon are the twelves, not the zeros, so the hour is folded onto a clock
// face before the words are asked for.
function hourLabel(hour: number): string {
  const on = hour % 12 === 0 ? 12 : hour % 12
  return trends.behaviors.hour(on, hour < 12 ? 'am' : 'pm')
}
