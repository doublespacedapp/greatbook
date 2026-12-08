import { common, contacts } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { ContactRecordId, SectionId, StudentId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import { actions, selectContactLog, selectContactMethods, selectRoster, selectTerms } from '@/store'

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
import { formatFullDate } from '../lib/format'

type Props = {
  sectionId: SectionId
  leading: React.ReactNode
  // The Record contact button, which the tab hands in the way the behaviors tab does.
  // Recording is not something a teacher should have to switch layouts to reach, and the
  // panel it opens chooses its own child and day, so it means the same thing from either
  // side.
  trailing?: React.ReactNode
  // Editing opens the same day panel the grid opens, rather than a second editor beside
  // it. One record is edited in one place, whichever layout the teacher found it in.
  //
  // The contact goes across as well as the pair it is on, because a row here is a contact
  // and not a day. Without it the form under the day opened blank, and a teacher fixing
  // the row they had just pressed saved a second contact beside it.
  onEdit: (studentId: StudentId, date: CalendarDate, recordId: ContactRecordId) => void
}

// The log, newest day first: who was reached, how, and what was said.
//
// This is the layout for looking back rather than for filling in, which is why it narrows
// by student and method and by nothing else. No grading period and no roster: a teacher
// reading this is preparing for a meeting, and the child they are meeting about may have
// left the class in November.
export function ContactList({ sectionId, leading, trailing, onEdit }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const filters = usePrefs((p) => p.contactFilters)
  const setFilters = usePrefs((p) => p.setContactFilters)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)

  const roster = selectRoster(gb, sectionId)
  const terms = selectTerms(gb, sectionId)
  const methods = selectContactMethods(gb, sectionId)
  const range = resolveRange(rangeChoice, terms)
  // Newest day first, named here rather than read from the stored sort: the toolbar no
  // longer offers an order to choose, and a teacher who had left it on "By student" would
  // otherwise be stuck in an order with no control to change it. The stored field and the
  // orders the log can be read in are untouched, so putting the control back is putting
  // the control back. The behavior log did the same thing for the same reason.
  const entries = selectContactLog(gb, sectionId, { ...filters, sort: 'newest', range })
  // Grouped under a date heading, which a date order is what makes sensible: the rows
  // under one heading are one day.
  const days = groupByDay(entries, true)

  const nameOf = (id: StudentId) => {
    const student = gb.students[id]
    return student === undefined ? contacts.log.departed : lastFirst(student)
  }

  // The roster, and any child already narrowed to who is no longer on it, as the behavior
  // log does: a narrowing a teacher cannot see in the picker is one they cannot undo.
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
        {methods.length > 0 && (
          <FilterPicker
            label={common.contactMethod}
            forms={common.counted.contactMethods}
            chosen={filters.methodIds}
            onChange={(methodIds) => {
              setFilters({ methodIds })
            }}
            options={methods.map((m) => ({ value: m.method.id, label: m.method.name }))}
          />
        )}
        <div className="flex-1" />
        {trailing}
        {/* The same help the grid layout offers. What the tab is for does not change with
            the layout, and a teacher who switched to the list should not have to switch
            back to find out. */}
        <TourHelp view="contacts" label={common.whatThisTabIsFor} />
      </Toolbar>

      {entries.length === 0 ? (
        <Empty title={contacts.log.empty.title} />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <ul className="flex flex-col gap-4" aria-label={contacts.log.label}>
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
                      <span className="w-40 flex-none truncate">{nameOf(e.record.studentId)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{e.method.name}</span>
                        {e.record.contacted !== undefined && (
                          <span className="text-muted-foreground">
                            {contacts.log.withPerson(e.record.contacted)}
                          </span>
                        )}
                        {e.record.note !== undefined && (
                          <span className="text-muted-foreground block text-xs whitespace-pre-wrap">
                            {e.record.note}
                          </span>
                        )}
                      </span>
                      <EditAction
                        label={contacts.log.contactFor(e.method.name, nameOf(e.record.studentId))}
                        onClick={() => {
                          onEdit(e.record.studentId, e.record.date, e.record.id)
                        }}
                      />
                      <RemoveAction
                        label={contacts.log.contactFor(e.method.name, nameOf(e.record.studentId))}
                        onClick={() => {
                          commit((d, when) => {
                            actions.removeContactRecord(d, e.record.id, when)
                          })
                          undoToast(contacts.removed(e.method.name))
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
