import { bullets, common, trends } from '@/copy'
import { todayLocal } from '@/domain/dates'
import {
  type BehaviorMinutes,
  type ServiceWeek,
  type TopicMinutes,
  scheduleBounds,
} from '@/domain/compute'
import type { PulloutId, StudentId, SubjectId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { Section } from '@/domain/schema'
import { isTabOn } from '@/domain/tabs'
import {
  selectMinutesByTopic,
  selectMissedWithClassOver,
  selectOwnBlockMinutesOver,
  selectPullouts,
  selectRequiredMinutes,
  selectRoster,
  selectServiceWeeks,
  selectSubjectsForSection,
  selectTeachingMissedToBehaviors,
  selectTerms,
} from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { DateFilter } from '../components/date-filter'
import { Empty } from '../components/empty'
import { Field } from '../components/field'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { rangeLabel, resolveRange } from '../lib/date-range'
import { formatDate, formatDuration } from '../lib/format'
import { kindStroke } from '../behaviors/kind-color'
import { type Bar, type BarGroup, Bars, type Column } from './bars'
import { Card } from './card'
import { byShare, shareOf } from './share'
import { type ScopeProps, modeOf } from './scope'

// One subject and activity together, as a key. The same pair the domain cuts time by.
const pairKey = (pair: {
  subjectId: SubjectId | undefined
  pulloutId: PulloutId | undefined
}): string => `${pair.subjectId ?? ''}|${pair.pulloutId ?? ''}`

// The two parts of a child's bar on the whole-class card. Behavior in the color interfering
// behavior is drawn in everywhere else, and the rest in the tab's own ink.
// How many rows an activity on the required-minutes card shows before it scrolls. A term of
// weeks for each of several activities was most of the screen.
const FOLD = 4

const PART = { away: 'var(--primary)', behavior: kindStroke.interfering }

// A thing the class did, before it is a row of any one card: its name, its minutes and its
// color. Each card adds the figures it reads beside the bar.
type Topic = Omit<Bar, 'figures'>

const sum = (rows: readonly { value: number }[]): number =>
  rows.reduce((total, row) => total + row.value, 0)

// Where the class's time goes, and whether each child is getting the time they are owed.
//
// The one source of this tab that is mostly not charts, and deliberately. Its questions are
// a magnitude against a target and a magnitude against its neighbours, which are a meter and
// a bar. A line over time would be answering a question nobody asks of a timetable -- a week
// is a week, and what a teacher wants to know is whether it adds up.
//
// It reads figures that have existed and been tested since the schedule arrived and have
// never been on a screen. The required minutes in particular have been collected under Setup
// on every activity, with a schema comment promising that "a shortfall is visible on the
// screen rather than discovered in a meeting", and until now nothing read them back.
//
// Split by scope, the way every other source on this tab is: whole class is where the room's
// time goes and how the class's services stand, one student is that child's weeks and what
// they lose. A card that mixed the two asked a teacher to hold two questions at once.
export function CalendarTrends({ section, scope, onScope }: { section: Section } & ScopeProps) {
  const gb = useGradebook()
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)

  const terms = selectTerms(gb, section.id)
  // Resolved the same way as every other tab: the period today falls in unless the teacher
  // chose otherwise. See src/ui/lib/date-range.ts.
  const range = resolveRange(rangeChoice, terms)
  const period = rangeLabel(range, terms)
  const { start, end } = scheduleBounds(range, terms, todayLocal())

  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  const subjects = selectSubjectsForSection(gb, section.id)
  const activities = selectPullouts(gb, section.id)

  const totals = selectMinutesByTopic(gb, section.id, start, end)
  const weeks = selectServiceWeeks(gb, section.id, start, end)
  const missed = selectMissedWithClassOver(gb, section.id, start, end)

  // The child being read, or nobody when the whole class is. Looked up on this roster rather
  // than taken on trust: a child picked on another source, or in another class, is an id this
  // room may not hold, and falling back to the first name here beats an empty screen.
  const student =
    modeOf(scope, 'class') === 'class'
      ? undefined
      : (roster.find((r) => r.student.id === scope.studentId)?.student ?? roster[0]?.student)

  // One subject and activity together as a thing with a name, its minutes and a color. The
  // same thing on every card, so Math during Speech is one name and one color whether it is
  // time the class got or time a child lost.
  const pairBar = ({ subjectId, pulloutId, minutes }: TopicMinutes): Topic => {
    const subject = subjectId === undefined ? undefined : subjects.find((s) => s.id === subjectId)
    const activity =
      pulloutId === undefined ? undefined : activities.find((a) => a.id === pulloutId)
    // Named after whichever halves it has, joined the way the cards above join a title.
    // A block naming neither is the "Other" row.
    const named = [subject?.name, activity?.name].filter((n) => n !== undefined)
    return {
      id: pairKey({ subjectId, pulloutId }),
      name: named.length === 0 ? trends.schedule.other : bullets(named),
      value: minutes,
      // The subject's colour leads, because a subject always has one and it is the colour
      // that child's Math is drawn in everywhere else in the app. An activity's is
      // optional -- the rail reads perfectly well on a plain ground -- so a pair with no
      // colour on either half falls back to the recessive ink the rest of the chrome uses.
      color: subject?.color ?? activity?.color ?? 'var(--muted-foreground)',
    }
  }
  // Where the class's time goes: a bar per subject, longest first, cut along its length by
  // what was happening during it. Exact minutes over the days in the range, not an estimate
  // of a week.
  //
  // Reading with everybody and Reading during centers are two parts of the one Reading bar
  // rather than two bars, so the bar is all the Reading there was and the cut shows how it
  // divided. Each block is in exactly one part, so nothing is counted twice and the bars
  // add up to the time there was. A block naming an activity and no subject is a bar for
  // the activity, and one naming neither is the "Other" bar.
  //
  // The whole-class part is drawn solid and the rest lighter, with a hairline between; what
  // a part is and how long it ran is on its hover.
  const stacks = new Map<string, { id: string; name: string; color: string; parts: Topic[] }>()
  for (const pair of totals.byPair) {
    if (pair.minutes <= 0) continue
    const whole = pairBar(pair.subjectId === undefined ? pair : { ...pair, pulloutId: undefined })
    const held = stacks.get(whole.id) ?? {
      id: whole.id,
      name: whole.name,
      color: whole.color,
      parts: [],
    }
    held.parts.push(pairBar(pair))
    stacks.set(whole.id, held)
  }
  const topics = [...stacks.values()]
    .map((stack) => ({ ...stack, value: sum(stack.parts) }))
    .sort((a, b) => b.value - a.value)
  // How long, and what share of the rows added together.
  const byTopic: Bar[] = topics.map((stack) => ({
    id: stack.id,
    name: stack.name,
    value: stack.value,
    color: stack.color,
    parts: [...stack.parts]
      // The part with everybody first, then the largest.
      .sort((a, b) => Number(b.id === stack.id) - Number(a.id === stack.id) || b.value - a.value)
      .map((part) => ({
        value: part.value,
        color: stack.color,
        faded: part.id !== stack.id,
        hint: [part.name, formatDuration(part.value)],
      })),
    figures: [formatDuration(stack.value), shareOf(stack.value, sum(topics))],
  }))

  // Each activity with the children it concerns, and how their weeks went.
  //
  // Which children those are comes from serviceWeeks, and it is two lists rather than one:
  // everybody the timetable puts on the activity, and everybody the paperwork says is owed
  // it. The second is what a per-child requirement added. A child owed speech and on no
  // block used to be indistinguishable from a child who was never meant to have it -- both
  // had no minutes and so no row -- and is now a row reading the whole amount short, which
  // is the shortfall most worth finding.
  const classServices = activities
    .map((activity) => ({
      activity,
      rows: roster
        .map((r) => {
          // The child's own figure where they have one, and the activity's where they do
          // not: two children on the same service are routinely owed different amounts, so
          // there is no one number this card can put over the column.
          const required = selectRequiredMinutes(gb, activity.id, r.student.id)
          return {
            id: r.student.id,
            name: lastFirst(r.student),
            required,
            ...verdictOf(weeks.get(r.student.id)?.get(activity.id) ?? [], required),
          }
        })
        .filter((row) => row.weeks.length > 0)
        // Worst first, so a shortfall is at the top where it gets read.
        .sort(
          (a, b) =>
            b.weeks.length - b.met - (a.weeks.length - a.met) || a.name.localeCompare(b.name),
        ),
    }))
    // Only the activities somebody is owed. The card is a list of shortfalls against what
    // the paperwork requires, and an activity with no figure anywhere has nothing to fall
    // short of -- so its rows were a column of minutes beside the word "no requirement",
    // burying the rows that did mean something. Lunch and recess are on the timetable of
    // every class and were the top of this card in all of them.
    //
    // Kept where any one child has a figure, not only where the activity itself does: two
    // children on the same service owed different amounts is the ordinary caseload shape,
    // and the commonest way to write one down is per child with the activity left blank.
    .filter((group) => group.rows.some((row) => row.required !== undefined))
    .filter((group) => group.rows.length > 0)

  // The same activities for one child, a row per week rather than a row per child. The weeks
  // are what a requirement is written against, so this is the drill-down that shows which
  // week was short rather than how many were.
  const ownServices =
    student === undefined
      ? []
      : activities
          .map((activity) => ({
            activity,
            required: selectRequiredMinutes(gb, activity.id, student.id),
            weeks: weeks.get(student.id)?.get(activity.id) ?? [],
          }))
          // As above: one child's drill-down holds the activities this child is owed.
          .filter((group) => group.required !== undefined)
          .filter((group) => group.weeks.length > 0)

  // Those two as rows of bars. A bar is how much of the requirement was met, so a full bar
  // is a requirement met whatever its size, and every figure is a column named once.
  //
  // A child's own requirement is a column only where the children of some activity are
  // owed different amounts; where they are owed the same the heading says it once.
  const differ = classServices.some((group) => theyDiffer(group.rows))
  const serviceColumns: Column[] = [
    ...(differ ? [{ label: trends.schedule.column.required }] : []),
    { label: trends.schedule.column.weeks },
  ]
  const serviceGroups: BarGroup[] = classServices.map((group) => {
    const same = spreadOf(group.rows)
    return {
      id: group.activity.id,
      name: group.activity.name,
      // Not said twice: where the rows carry their own figure the heading has none.
      note:
        differ || same === undefined ? undefined : trends.schedule.required(formatDuration(same)),
      rows: group.rows.map((row) => ({
        id: row.id,
        name: row.name,
        onPick: () => {
          onScope({ mode: 'student', studentId: row.id })
        },
        // Which weeks fell short and by how much, and which were set aside and why: the
        // weeks behind the count, without leaving the room for the child's own screen.
        hint: weekLines(row.weeks, row.required) ?? [
          row.judged === 0
            ? trends.schedule.noFullWeeks
            : trends.schedule.metIn(row.met, row.judged),
        ],
        value: row.judged === 0 ? 0 : row.met / row.judged,
        color: 'var(--primary)',
        // Said in a color as well as a count, and never in the color alone.
        flagged: row.judged > row.met,
        figures: [
          ...(differ
            ? [
                row.required === undefined
                  ? ''
                  : trends.schedule.aWeekEach(formatDuration(row.required)),
              ]
            : []),
          row.judged === 0 ? '' : trends.schedule.weeksMet(row.met, row.judged),
        ],
      })),
    }
  })
  const weekColumns: Column[] = [
    { label: trends.schedule.column.minutes },
    { label: trends.schedule.column.difference },
  ]
  const weekGroups: BarGroup[] = ownServices.map((group) => {
    const { required } = group
    const { met, judged } = verdictOf(group.weeks, required)
    return {
      id: group.activity.id,
      name: group.activity.name,
      // What is asked for and how the weeks went, read before the rows.
      note: bullets([
        ...(required === undefined ? [] : [trends.schedule.required(formatDuration(required))]),
        judged === 0 ? trends.schedule.noFullWeeks : trends.schedule.metIn(met, judged),
      ]),
      flagged: judged > met,
      rows: group.weeks.map((week) => {
        const short = required === undefined ? 0 : required - week.minutes
        return {
          id: week.monday,
          name: formatDate(week.monday),
          // The week and what it was against, for a row that says only a date and minutes.
          hint: [
            `${trends.schedule.column.week} ${formatDate(week.monday)}`,
            bullets([
              formatDuration(week.minutes),
              ...(required === undefined
                ? []
                : [trends.schedule.required(formatDuration(required))]),
            ]),
          ],
          // A week that is set aside has no bar: it keeps its minutes and loses only the
          // claim that a week's requirement applied to it.
          value: required === undefined || !week.judged ? 0 : week.minutes / required,
          color: 'var(--primary)',
          flagged: week.judged && short > 0,
          figures: [
            formatDuration(week.minutes),
            // Why it was set aside, or how far off it was. Nothing for a week that met the
            // requirement exactly, which a full bar already says.
            !week.judged
              ? week.why === undefined
                ? ''
                : trends.schedule.why[week.why]
              : short > 0
                ? trends.schedule.short(formatDuration(short))
                : short < 0
                  ? trends.schedule.overBy(formatDuration(-short))
                  : '',
          ],
        }
      }),
    }
  })

  // What the class got of each pair, which is what a missed row is read against on its
  // hover: ninety minutes of Math means something beside the ten hours of it there were.
  const scheduled = new Map(totals.byPair.map((pair) => [pairKey(pair), pair.minutes]))
  const outOf = (minutes: number, of: number): string[] | undefined =>
    of > 0
      ? [
          bullets([
            trends.schedule.outOfScheduled(formatDuration(minutes), formatDuration(of)),
            shareOf(minutes, of),
          ]),
        ]
      : undefined

  // What interfering behavior cost, where the class logs behaviors at all. Over the same
  // dates as everything else on this screen, so its rows read against the same totals, and
  // narrowed to the child being read so the count of records behind it is theirs.
  const toBehaviors = isTabOn(section, 'behaviors')
    ? selectTeachingMissedToBehaviors(
        gb,
        section.id,
        { start, end },
        student === undefined ? {} : { studentId: student.id },
      )
    : undefined

  // One child's two losses, each a row per thing the class did. Apart rather than added:
  // being at speech and calling out are different things to do something about.
  const missedBy: BarGroup[] =
    student === undefined
      ? []
      : (missed.get(student.id) ?? [])
          // A bar for each pairing of what the class was doing and what had the child
          // instead: Reading missed to Speech is its own row beside Reading missed to the
          // reading group, each with its own length to compare, rather than one bar of
          // Reading with the two amounts in words under it.
          //
          // The two halves of a pairing are in two places. What the class was doing is the
          // heading, said once; what had the child is the row's name. Joined into one name
          // they ran to four words between dots, with nothing marking where the first half
          // ended.
          .map((row) => {
            const topic = pairBar(row)
            const of = scheduled.get(pairKey(row)) ?? 0
            return {
              id: topic.id,
              name: topic.name,
              of,
              rows: row.causes
                .map((cause) => ({
                  id: `${topic.id}|${cause.key}`,
                  name: cause.title,
                  value: cause.minutes,
                  color: topic.color,
                  // The bar is the share of what the class got of it that the child
                  // missed, so a full bar is all of it.
                  of: of > 0 ? of : undefined,
                  figures: [formatDuration(cause.minutes), shareOf(cause.minutes, of)],
                  hint: outOf(cause.minutes, of) ?? [
                    trends.schedule.hoverLine(cause.title, formatDuration(cause.minutes)),
                  ],
                }))
                // One denominator for every row of a group, so most minutes first is also
                // the largest share first.
                .sort((a, b) => b.value - a.value),
            }
          })
          .filter((group) => group.rows.length > 0)
          // The thing the child missed the largest share of first: the order the percents
          // beside the bars read in.
          .sort((a, b) =>
            byShare({ value: sum(a.rows), of: a.of }, { value: sum(b.rows), of: b.of }),
          )
          .map(({ id, name, rows }) => ({ id, name, rows }))
  // A row of the behavior figure. What the class was doing is the same row as everywhere
  // else on this screen; a block of the child's own -- speech, a group on the rug -- is
  // named as that block is on the week, because a behavior during speech cost speech.
  const behaviorBar = (row: BehaviorMinutes): Topic => {
    const bar = pairBar(row)
    return row.own === undefined ? bar : { ...bar, id: `own|${row.own.key}`, name: row.own.title }
  }
  const ownMinutes = selectOwnBlockMinutesOver(gb, section.id, start, end)
  const behaviorBy: Bar[] =
    student === undefined
      ? []
      : (toBehaviors?.byStudent.get(student.id) ?? [])
          .map((row) => {
            const bar = behaviorBar(row)
            // Read against what the class got of it, or against the child's own block where
            // the behavior was during one: eight minutes of the six hours of speech they had.
            const of =
              row.own === undefined
                ? (scheduled.get(pairKey(row)) ?? 0)
                : (ownMinutes.get(student.id)?.get(row.own.key) ?? 0)
            return {
              ...bar,
              // The bar is the share of that time the behavior cost, on a track, the way a
              // row of the card above is: a full bar is all of it.
              of: of > 0 ? of : undefined,
              figures: [formatDuration(bar.value), shareOf(bar.value, of)],
              hint: outOf(bar.value, of) ?? [
                trends.schedule.hoverLine(bar.name, formatDuration(bar.value)),
              ],
            }
          })
          // Largest share first, as the card above is.
          .sort(byShare)

  // The room: a row per child, the two losses as two parts of one bar, most lost first.
  // Which child is the question a whole class is asked; what they miss is one click away
  // on that child, and is not repeated here.
  //
  // Each part has a column of figures under its own name and color, so the bar is not told
  // apart by color alone and the card needs no key. A class that does not log behaviors has
  // the one part and the one column.
  const whoColumns: Column[] = [
    { label: trends.schedule.notWithClass, color: PART.away },
    ...(toBehaviors === undefined
      ? []
      : [{ label: trends.schedule.toBehaviors, color: PART.behavior }]),
  ]
  const whoMisses: Bar[] = roster
    .map((r) => {
      const missedTo = (missed.get(r.student.id) ?? []).map(pairBar)
      const lostTo = (toBehaviors?.byStudent.get(r.student.id) ?? []).map(behaviorBar)
      const away = sum(missedTo)
      const behavior = sum(lostTo)
      return {
        id: r.student.id,
        name: lastFirst(r.student),
        onPick: () => {
          onScope({ mode: 'student', studentId: r.student.id })
        },
        value: away + behavior,
        color: PART.away,
        // What each part was made of, largest first, on its hover.
        parts: [
          { value: away, color: PART.away, hint: topLines(missedTo) },
          { value: behavior, color: PART.behavior, hint: topLines(lostTo) },
        ],
        // Nothing where there was none: a column of "0m" is a column to read past.
        figures: [away, behavior].map((minutes) => (minutes > 0 ? formatDuration(minutes) : '')),
      }
    })
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className="bg-card flex w-64 flex-none flex-col gap-4 overflow-y-auto border-r p-4">
        {/* The same pair every other source on this tab opens with, in the same place. */}
        <Tabs
          value={modeOf(scope, 'class')}
          onValueChange={(v) => {
            onScope({ mode: v === 'class' ? 'class' : 'student', studentId: scope.studentId })
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="student">{trends.mode.student}</TabsTrigger>
            <TabsTrigger value="class">{trends.mode.class}</TabsTrigger>
          </TabsList>
        </Tabs>

        {modeOf(scope, 'class') === 'student' && roster.length > 0 && (
          <Field label={common.student}>
            <Select
              value={student?.id ?? ''}
              onValueChange={(v) => {
                onScope({ mode: 'student', studentId: v as StudentId })
              }}
            >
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
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {totals.days === 0 ? (
          <Empty title={trends.schedule.empty} />
        ) : modeOf(scope, 'class') === 'class' ? (
          <>
            <Card title={bullets([trends.schedule.byTopic, period])}>
              {byTopic.length === 0 ? (
                <p className="text-muted-foreground text-sm">{trends.schedule.empty}</p>
              ) : (
                // Against all the time there was, so a bar's length is its share.
                <Bars rows={byTopic} scale={sum(topics)} />
              )}
            </Card>

            <Card title={bullets([trends.schedule.services, period])}>
              {classServices.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {activities.length === 0
                    ? trends.schedule.noServices
                    : trends.schedule.noRequirements}
                </p>
              ) : (
                <Bars groups={serviceGroups} columns={serviceColumns} scale={1} fold={FOLD} />
              )}
            </Card>

            <Card title={bullets([trends.schedule.whoMisses, period])}>
              {whoMisses.length === 0 ? (
                <p className="text-muted-foreground text-sm">{trends.schedule.nobodyMisses}</p>
              ) : (
                <Bars rows={whoMisses} columns={whoColumns} />
              )}
            </Card>
          </>
        ) : student === undefined ? (
          <Empty title={trends.schedule.empty} />
        ) : (
          <>
            <Card title={bullets([trends.schedule.services, student.firstName, period])}>
              {ownServices.length === 0 ? (
                <p className="text-muted-foreground text-sm">{trends.schedule.noneFor}</p>
              ) : (
                <Bars
                  groups={weekGroups}
                  fold={FOLD}
                  columns={weekColumns}
                  nameLabel={trends.schedule.column.week}
                  scale={1}
                />
              )}
            </Card>

            <Card title={bullets([trends.schedule.missed, student.firstName, period])}>
              {missedBy.length === 0 ? (
                <p className="text-muted-foreground text-sm">{trends.schedule.missesNothing}</p>
              ) : (
                <Bars groups={missedBy} />
              )}
            </Card>

            {/* The same question asked of the behavior log, in the same rows, and its own
                card: what to do about calling out is not what to do about speech. Not drawn
                for a class that does not log behaviors. */}
            {toBehaviors !== undefined && (
              <Card title={bullets([trends.schedule.missedToBehaviors, student.firstName, period])}>
                {behaviorBy.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    {trends.schedule.missesNothingToBehaviors}
                  </p>
                ) : (
                  <Bars rows={behaviorBy} />
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// How many lines a hover that breaks an amount down holds. The lines are ranked, so these
// are the ones being asked about; the child's own screen has the rest.
const HOVER_LINES = 5

// The largest few things an amount was made of, one to a line.
function topLines(things: readonly Topic[]): string[] | undefined {
  if (things.length === 0) return undefined
  const ranked = [...things].sort((a, b) => b.value - a.value)
  return [
    ...ranked
      .slice(0, HOVER_LINES)
      .map((t) => trends.schedule.hoverLine(t.name, formatDuration(t.value))),
    ...(ranked.length > HOVER_LINES ? [trends.behaviors.andMore(ranked.length - HOVER_LINES)] : []),
  ]
}

// The weeks behind a child's count: each one that fell short and by how much, and each one
// set aside and why. Nothing for a child whose every week was met.
function weekLines(weeks: readonly Week[], required: number | undefined): string[] | undefined {
  const lines = weeks.flatMap((week) => {
    const said = !week.judged
      ? week.why === undefined
        ? undefined
        : trends.schedule.why[week.why]
      : required !== undefined && week.minutes < required
        ? trends.schedule.short(formatDuration(required - week.minutes))
        : undefined
    return said === undefined ? [] : [trends.schedule.hoverLine(formatDate(week.monday), said)]
  })
  if (lines.length === 0) return undefined
  return [
    ...lines.slice(0, HOVER_LINES),
    ...(lines.length > HOVER_LINES ? [trends.behaviors.andMore(lines.length - HOVER_LINES)] : []),
  ]
}

type Week = ServiceWeek
type Verdict = { met: number; judged: number; aside: number; weeks: readonly Week[] }
type Standing = Verdict & { id: StudentId; name: string; required: number | undefined }

// The one figure over a group of children, where they are all owed the same, and undefined
// where they are not.
//
// A heading cannot say "60 min/wk required" over a column in which one child is owed thirty
// and another ninety, which is the ordinary shape of a caseload. Where they differ the
// heading says so and each row carries its own number instead.
function spreadOf(rows: readonly Standing[]): number | undefined {
  const first = rows[0]?.required
  return rows.every((r) => r.required === first) ? first : undefined
}

// Whether a group's children are owed different amounts, which changes what the heading can
// say: undefined from spreadOf means either "nothing required" or "they differ", and those
// are not the same sentence.
function theyDiffer(rows: readonly Standing[]): boolean {
  return new Set(rows.map((r) => r.required)).size > 1
}

// How a run of weeks stands against a weekly requirement.
//
// Weeks that could not have delivered one are counted apart rather than failed: a week the
// school was shut for a day, a week the range only half covers, a week before the child
// arrived. That is the whole correction this screen exists to make -- averaging a term over
// its school days reported a minute-a-week shortfall that was really one public holiday.
function verdictOf(weeks: readonly Week[], required: number | undefined): Verdict {
  const judged = weeks.filter((w) => w.judged)
  return {
    met: required === undefined ? 0 : judged.filter((w) => w.minutes >= required).length,
    judged: judged.length,
    aside: weeks.length - judged.length,
    weeks,
  }
}

// Two concrete dates for a range that may have open ends.
//
// The other tabs fill an open end from the dates their own rows carry. A schedule has none
// to offer: a block that repeats has no last occurrence, so "every date" would mean every
// date there has ever been. The class's own calendar answers it instead, and a class with no
// calendar at all falls back to the week today is in -- which is the smallest honest answer
// and stops a class with no grading periods resolving two hundred school days for nothing.
