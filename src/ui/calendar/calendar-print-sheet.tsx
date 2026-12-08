import { bullets, calendar, dates } from '@/copy'
import { type ScheduledBlock, type ScheduledDay, forStudent } from '@/domain/compute'
import { type CalendarDate, weekdayOf } from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import { type DayCoverage, type PlannedDay, selectScheduleForDay, selectTerms } from '@/store'

import { useGradebook } from '../app-context'
import { formatDate, formatTimeShort } from '../lib/format'
import { PrintSheet } from '../print/print-sheet'
import { emptyWord } from './day-words'

// The week or the month on paper, in whichever of the two readings is on screen.
//
// A table rather than the grid drawn to scale: paper has no scroll and no hover, so every
// block is a line of words -- when, and what -- under the day it falls on. The week is a
// column per school day; the month is the same five columns down as many rows as the month
// has weeks, each cell a date. A closed day says so in the word the screen uses for it.
//
// Schedule prints the blocks as the week shows them, narrowed to the same student. Plan
// prints the blocks a teacher plans with what was written for each, and the day's note,
// which is the Calendar's own row and the same one both readings show.
type Props = {
  section: Section
  mode: 'schedule' | 'plan'
  span: 'week' | 'month'
  // The heading the toolbar shows for the span: the week's dates or the month's name.
  heading: string
  // The week, resolved and narrowed the way the Schedule's week is.
  days: readonly ScheduledDay[]
  planWeek: readonly PlannedDay[]
  // Any date in the month on show, and its school weeks, five dates each. See weeksOf.
  on: CalendarDate
  monthWeeks: readonly (readonly CalendarDate[])[]
  planCoverage: readonly DayCoverage[]
  // The student the tab is narrowed to, so the month's days read as the week's do.
  narrowTo: StudentId | null
}

export function CalendarPrintSheet({
  section,
  mode,
  span,
  heading,
  days,
  planWeek,
  on,
  monthWeeks,
  planCoverage,
  narrowTo,
}: Props) {
  const gb = useGradebook()
  const subtitle = bullets([section.name, calendar.mode[mode]])
  const terms = selectTerms(gb, section.id)
  const month = on.slice(0, 7)
  const coverage = new Map(planCoverage.map((day) => [day.date, day]))
  return (
    <PrintSheet title={heading} subtitle={subtitle} landscape={span === 'week'}>
      {span === 'week' ? (
        <table>
          <thead>
            <tr>
              {(mode === 'plan' ? planWeek : days).map((day) => (
                <th key={day.date} scope="col">
                  {bullets(
                    [
                      dates.weekday(weekdayOf(day.date)),
                      formatDate(day.date),
                      day.source.kind === 'usual' ? day.source.cycleName : '',
                    ].filter((part) => part !== ''),
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {mode === 'plan'
                ? planWeek.map((day) => (
                    <td key={day.date}>
                      <PlanDayCell day={day} />
                    </td>
                  ))
                : days.map((day) => (
                    <td key={day.date}>
                      <ScheduleDayCell day={day} />
                    </td>
                  ))}
            </tr>
          </tbody>
        </table>
      ) : (
        <table className="print-month">
          <thead>
            <tr>
              {[1, 2, 3, 4, 5].map((weekday) => (
                <th key={weekday} scope="col">
                  {dates.weekday(weekday)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthWeeks.map((week) => (
              <tr key={week[0]}>
                {week.map((date) => (
                  <td key={date} data-date={date}>
                    <MonthDate
                      on={date}
                      termStart={terms.find((t) => t.startDate === date)?.name}
                    />
                    {/* The weekdays either side of the month fill out its first and last
                        rows, as they do on screen, and say nothing: a block on the 30th of
                        last month is on last month's sheet. */}
                    {date.slice(0, 7) !== month ? null : mode === 'plan' ? (
                      <PlanMonthCell day={coverage.get(date)} />
                    ) : (
                      <ScheduleMonthCell
                        day={narrowed(selectScheduleForDay(gb, section.id, date, ''), narrowTo)}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PrintSheet>
  )
}

function narrowed(day: ScheduledDay, narrowTo: StudentId | null): ScheduledDay {
  return narrowTo === null ? day : forStudent(day, narrowTo)
}

// Every block on a day, in clock order, whichever track the screen draws it in.
function blocksOn(day: ScheduledDay): ScheduledBlock[] {
  return [...day.classBlocks, ...day.groupBlocks, ...day.outBlocks, ...day.ownBlocks].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  )
}

function when(block: ScheduledBlock): string {
  return `${formatTimeShort(block.start)}–${formatTimeShort(block.end)}`
}

function ScheduleDayCell({ day }: { day: ScheduledDay }) {
  const empty = emptyWord(day)
  return (
    <>
      {day.note !== undefined && <p className="print-note">{day.note}</p>}
      {empty !== undefined ? (
        <p>{empty}</p>
      ) : (
        <ul>
          {blocksOn(day).map((block) => (
            <li key={block.blockId}>
              {bullets([when(block), block.title])}
              {/* The names, where the block is for some of the class: on paper there is
                  no rail to say so. */}
              {block.who.kind === 'theseStudents' && (
                <>
                  <br />
                  {block.who.names.join(', ')}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function PlanDayCell({ day }: { day: PlannedDay }) {
  return (
    <>
      {day.note !== undefined && <p className="print-note">{day.note}</p>}
      {day.source.kind === 'closed' ? (
        <p>{calendar.nothing.closed}</p>
      ) : (
        <ul>
          {day.blocks.map((planned) => (
            <li key={planned.block.blockId}>
              {bullets([when(planned.block), planned.block.title])}
              <br />
              {planned.lesson?.objective ?? calendar.plan.nothingYet}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function MonthDate({ on, termStart }: { on: CalendarDate; termStart: string | undefined }) {
  return (
    <p>
      <strong>{Number(on.slice(8, 10))}</strong>
      {termStart !== undefined && ` ${calendar.month.begins(termStart)}`}
    </p>
  )
}

function ScheduleMonthCell({ day }: { day: ScheduledDay }) {
  return (
    <>
      {day.note !== undefined && <p className="print-note">{day.note}</p>}
      {day.source.kind === 'closed' ? (
        <p>{calendar.nothing.closed}</p>
      ) : (
        <ul>
          {day.classBlocks.map((block) => (
            <li key={block.blockId}>{block.title}</li>
          ))}
        </ul>
      )}
    </>
  )
}

function PlanMonthCell({ day }: { day: DayCoverage | undefined }) {
  if (day === undefined) return null
  return (
    <>
      {day.note !== undefined && <p className="print-note">{day.note}</p>}
      {day.source.kind === 'closed' ? (
        <p>{calendar.nothing.closed}</p>
      ) : (
        <ul>
          {day.meetings.map((meeting) => (
            <li key={meeting.blockId}>
              {meeting.objective === undefined
                ? meeting.title
                : calendar.plan.monthDot(meeting.title, meeting.objective)}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
