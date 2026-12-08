import { behaviors, common, list } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { BehaviorRecordId, SectionId, StudentId } from '@/domain/ids'
import type { BehaviorKind } from '@/domain/schema'
import { lastFirst } from '@/domain/names'
import {
  actions,
  selectAntecedents,
  selectBehaviorLog,
  selectBehaviors,
  selectConsequences,
  selectRoster,
  selectTerms,
} from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { useUndoToast } from '../hooks/use-undo-toast'
import { EditAction, RemoveAction } from '../components/row-action'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { DateFilter } from '../components/date-filter'
import { FilterPicker } from '../components/filter-picker'
import { SearchInput } from '../components/search-input'
import { TourHelp } from '../tour/tour-help'

import { resolveRange } from '../lib/date-range'
import { groupByDay } from '../lib/log-groups'
import { formatDuration, formatFullDate, formatTimeOfDay } from '../lib/format'
import { KindDot } from './kind-dot'

type Props = {
  sectionId: SectionId
  leading: React.ReactNode
  // Pushed to the far end of the toolbar, past the filters. What the view puts there is
  // the Record button, which is an action rather than another way to narrow the list.
  trailing: React.ReactNode
  // Editing opens the same day panel the grid opens, rather than a second editor beside
  // it. One record is edited in one place, whichever layout the teacher found it in.
  //
  // The record goes across as well as the pair it is on. What was pressed here is a row
  // rather than a day -- the log has no cells -- so the panel opens on that record the way
  // it does for a mark pressed on the calendar. Without it the form under the day was
  // blank, and a teacher adding an antecedent to the row they had just pressed saved a
  // second record beside it.
  onEdit: (studentId: StudentId, date: CalendarDate, recordId: BehaviorRecordId) => void
}

// The log, newest day first: what happened, in the order it happened.
//
// This is the layout for looking back rather than for filling in, which is why it narrows
// by student, kind, behavior, antecedent and consequence and by nothing else. No grading
// period and no roster: a teacher reading this is preparing for a meeting, and the child
// they are meeting about may have left the class in November.
export function BehaviorList({ sectionId, leading, trailing, onEdit }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const filters = usePrefs((p) => p.behaviorFilters)
  const setFilters = usePrefs((p) => p.setBehaviorFilters)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)

  const roster = selectRoster(gb, sectionId)
  const terms = selectTerms(gb, sectionId)
  const behaviorOptions = selectBehaviors(gb, sectionId)
  const antecedents = selectAntecedents(gb, sectionId)
  const consequences = selectConsequences(gb, sectionId)
  const range = resolveRange(rangeChoice, terms)
  // Newest day first, named here rather than read from the stored sort: the toolbar no
  // longer offers an order to choose, and a teacher who had left it on "By student" would
  // otherwise be stuck in an order with no control to change it. The stored field and the
  // orders the log can be read in are untouched, so putting the control back is putting
  // the control back.
  const entries = selectBehaviorLog(gb, sectionId, { ...filters, sort: 'newest', range })
  // Grouped under a date heading, which a date order is what makes sensible: the rows
  // under one heading are one day.
  const days = groupByDay(entries, true)

  const nameOf = (id: StudentId) => {
    const student = gb.students[id]
    return student === undefined ? behaviors.log.departed : lastFirst(student)
  }

  // The roster, and any child already narrowed to who is no longer on it. Without the
  // second part a filter set on a child whose record the class no longer holds would go on
  // narrowing the log with nothing in the picker to untick.
  const studentOptions = [
    ...roster.map((r) => ({ value: r.student.id, label: lastFirst(r.student) })),
    ...filters.studentIds
      .filter((id) => !roster.some((r) => r.student.id === id))
      .map((id) => ({ value: id, label: nameOf(id) })),
  ]

  return (
    <>
      <Toolbar>
        {leading}
        <SearchInput
          value={filters.search}
          onChange={(search) => {
            setFilters({ search })
          }}
        />
        <DateFilter
          terms={terms}
          range={range}
          onChange={(next) => {
            setShared({ range: next })
          }}
        />
        <FilterPicker
          label={common.student}
          forms={common.counted.students}
          chosen={filters.studentIds}
          onChange={(studentIds) => {
            setFilters({ studentIds })
          }}
          options={studentOptions}
        />
        {/* Interfering or desired, the same picker over the same two kinds the calendar
            offers, so one control means one thing wherever a teacher meets it. Empty is
            every record here, as it is for every other filter on this row: with two kinds,
            both ticked and neither ticked keep the same records. It sits next to the child
            because "how has this week gone for them" is usually asked one kind at a time. */}
        <FilterPicker<BehaviorKind>
          label={common.kind}
          forms={common.counted.kinds}
          chosen={filters.kinds}
          onChange={(kinds) => {
            setFilters({ kinds })
          }}
          options={[
            { value: 'interfering', label: behaviors.kind.interfering },
            { value: 'desired', label: behaviors.kind.desired },
          ]}
        />
        {behaviorOptions.length > 0 && (
          <FilterPicker
            label={common.behavior}
            forms={common.counted.behaviors}
            chosen={filters.behaviorIds}
            onChange={(behaviorIds) => {
              setFilters({ behaviorIds })
            }}
            options={behaviorOptions.map((b) => ({ value: b.behavior.id, label: b.behavior.name }))}
          />
        )}
        {antecedents.length > 0 && (
          <FilterPicker
            label={common.antecedent}
            forms={common.counted.antecedents}
            chosen={filters.antecedentIds}
            onChange={(antecedentIds) => {
              setFilters({ antecedentIds })
            }}
            options={antecedents.map((a) => ({
              value: a.antecedent.id,
              label: a.antecedent.name,
            }))}
          />
        )}
        {consequences.length > 0 && (
          <FilterPicker
            label={common.consequence}
            forms={common.counted.consequences}
            chosen={filters.consequenceIds}
            onChange={(consequenceIds) => {
              setFilters({ consequenceIds })
            }}
            options={consequences.map((c) => ({
              value: c.consequence.id,
              label: c.consequence.name,
            }))}
          />
        )}
        <div className="flex-1" />
        {trailing}
        {/* The same help the grid layout offers. What the tab is for does not change with
            the layout, and a teacher who switched to the list should not have to switch
            back to find out. */}
        <TourHelp view="behaviors" label={common.whatThisTabIsFor} />
      </Toolbar>

      {entries.length === 0 ? (
        <Empty title={behaviors.log.empty.title} />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <ul className="flex flex-col gap-4" aria-label={behaviors.log.label}>
            {days.map((day) => (
              <li key={day.date}>
                <h3 className="text-muted-foreground mb-1 text-xs font-medium">
                  {formatFullDate(day.date)}
                </h3>
                <ul className="flex flex-col">
                  {day.entries.map((e) => (
                    <li
                      key={e.record.id}
                      className="flex items-center gap-2 border-b py-0.5 text-sm last:border-b-0"
                    >
                      {/* No date on the row: the heading above it says the day, and every
                          row under one heading is that day. */}
                      {/* Wide enough for "12:30 PM". At w-12 it held only a 24-hour time,
                          and a record with no time left an empty gap that read as a
                          column that was not there. */}
                      <span className="text-muted-foreground w-20 flex-none text-xs tabular-nums">
                        {e.record.timeOfDay === undefined
                          ? behaviors.log.noTime
                          : formatTimeOfDay(e.record.timeOfDay)}
                      </span>
                      <span className="w-40 flex-none truncate">{nameOf(e.record.studentId)}</span>
                      <span className="min-w-0 flex-1">
                        {/* A dot with each name rather than one for the row. A record can
                            hold a desired behavior and an interfering one, and a single
                            dot at the head of the row would have to choose between them. */}
                        {e.behaviors.map((b, i) => (
                          <span key={b.id} className="font-medium">
                            {i > 0 && (
                              <span className="text-muted-foreground">
                                {behaviors.log.betweenNames}
                              </span>
                            )}
                            <KindDot kind={b.kind} />
                            <span className="ml-1.5">{b.name}</span>
                          </span>
                        ))}
                        {e.record.minutes !== undefined && (
                          <span className="text-muted-foreground">
                            {behaviors.log.lasted(formatDuration(e.record.minutes))}
                          </span>
                        )}
                        {e.antecedents.length > 0 && (
                          <span className="text-muted-foreground">
                            {behaviors.log.withAntecedents(e.antecedents.map((a) => a.name))}
                          </span>
                        )}
                        {e.consequences.length > 0 && (
                          <span className="text-muted-foreground">
                            {behaviors.log.withConsequences(e.consequences.map((c) => c.name))}
                          </span>
                        )}
                        {e.record.note !== undefined && (
                          <span className="text-muted-foreground block text-xs whitespace-pre-wrap">
                            {e.record.note}
                          </span>
                        )}
                      </span>
                      <EditAction
                        label={behaviors.log.recordFor(
                          list(e.behaviors.map((b) => b.name)),
                          nameOf(e.record.studentId),
                        )}
                        onClick={() => {
                          onEdit(e.record.studentId, e.record.date, e.record.id)
                        }}
                      />
                      <RemoveAction
                        label={behaviors.log.recordFor(
                          list(e.behaviors.map((b) => b.name)),
                          nameOf(e.record.studentId),
                        )}
                        onClick={() => {
                          commit((d, when) => {
                            actions.removeBehaviorRecord(d, e.record.id, when)
                          })
                          undoToast(behaviors.removed(list(e.behaviors.map((b) => b.name))))
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
