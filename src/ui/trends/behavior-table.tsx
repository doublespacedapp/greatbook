import { trends } from '@/copy'
import type { BehaviorCounting, BehaviorEpisode } from '@/domain/compute'
import { timeOfDayFromMinutes } from '@/domain/dates'
import { lastFirst } from '@/domain/names'
import type { Gradebook } from '@/domain/schema'

import { useGradebook } from '../app-context'
import { formatDate, formatDuration, formatTimeOfDay } from '../lib/format'

// What the charts above it counted, one row each: a record with what came before it, what
// it was and what was done about it, or an episode with everything on any of its records.
//
// Earliest first, the order the charts read in. Its own height, scrolling inside it, so a
// year of records does not push the page out from under the charts.
export function BehaviorTable({
  units,
  counting,
  withStudent,
}: {
  units: readonly BehaviorEpisode[]
  counting: BehaviorCounting
  // The whole class is being read, so a row has to say whose it is.
  withStudent: boolean
}) {
  const gb = useGradebook()
  const t = trends.behaviors.table
  const episodes = counting.kind === 'episodes'

  return (
    <div className="max-h-[32rem] overflow-auto">
      <table className="w-full min-w-[48rem] border-collapse text-sm">
        <thead className="bg-card sticky top-0">
          <tr className="text-muted-foreground border-b text-left text-xs">
            <th className="px-2 py-1.5 font-medium">{t.date}</th>
            <th className="px-2 py-1.5 font-medium">{t.time}</th>
            {episodes ? (
              <th className="px-2 py-1.5 text-right font-medium">{t.records}</th>
            ) : (
              <th className="px-2 py-1.5 font-medium">{t.lasted}</th>
            )}
            {withStudent && <th className="px-2 py-1.5 font-medium">{t.student}</th>}
            <th className="px-2 py-1.5 font-medium">{t.antecedents}</th>
            <th className="px-2 py-1.5 font-medium">{t.behaviors}</th>
            <th className="px-2 py-1.5 font-medium">{t.consequences}</th>
            {!episodes && <th className="px-2 py-1.5 font-medium">{t.note}</th>}
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => {
            const first = unit.records[0]
            return (
              <tr key={unit.records.map((r) => r.id).join('+')} className="border-b align-top">
                <td className="px-2 py-1.5 whitespace-nowrap">{formatDate(unit.date)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                  {timeOf(unit, episodes)}
                </td>
                {episodes ? (
                  <td className="px-2 py-1.5 text-right tabular-nums">{unit.records.length}</td>
                ) : (
                  <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                    {first.minutes === undefined ? '' : formatDuration(first.minutes)}
                  </td>
                )}
                {withStudent && (
                  <td className="px-2 py-1.5 whitespace-nowrap">{studentOf(gb, unit)}</td>
                )}
                <td className="px-2 py-1.5">{namesOf(gb.antecedents, unit.antecedentIds)}</td>
                <td className="px-2 py-1.5">{namesOf(gb.behaviors, unit.behaviorIds)}</td>
                <td className="px-2 py-1.5">{namesOf(gb.consequences, unit.consequenceIds)}</td>
                {!episodes && (
                  <td className="text-muted-foreground px-2 py-1.5">{first.note ?? ''}</td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// A record's clock time, or an episode's from its start to its last record ending. Blank
// when there is no time, which is what the log shows for one.
function timeOf(unit: BehaviorEpisode, episodes: boolean): string {
  const time = unit.records[0].timeOfDay
  if (time === undefined) return ''
  if (!episodes || unit.end === null || unit.start === null || unit.end <= unit.start)
    return formatTimeOfDay(time)
  return trends.behaviors.table.span(
    formatTimeOfDay(time),
    formatTimeOfDay(timeOfDayFromMinutes(unit.end)),
  )
}

function studentOf(gb: Gradebook, unit: BehaviorEpisode): string {
  const student = gb.students[unit.studentId]
  return student === undefined ? trends.behaviors.table.student : lastFirst(student)
}

function namesOf(
  from: Readonly<Record<string, { name: string } | undefined>>,
  ids: readonly string[],
): string {
  return ids
    .map((id) => from[id]?.name)
    .filter((name): name is string => name !== undefined)
    .join(', ')
}
