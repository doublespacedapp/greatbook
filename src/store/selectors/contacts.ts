import {
  type ContactColumn,
  type ContactEntry,
  bucketContactsByStudentDay,
  compareContactRecords,
  contactCellKey,
  contactColumns,
  contactMethodUseCount,
  contactMethodsForSection,
  contactRecordsForSection,
  contactSearchText,
  describeContact,
  lastContactByStudent,
} from '@/domain/compute'
import { type CalendarDate, type DateRange, inRange } from '@/domain/dates'
import type { ContactMethodId, SectionId, StudentId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import { matchesText } from '@/domain/search'
import type { ContactMethod, Gradebook } from '@/domain/schema'

import type { LogSort } from '../ui-prefs-store'
import { compareLog } from './behaviors'
import { dayColumns } from './day-columns'
import { narrowedTo, type RosterRow, selectRoster, selectTerms } from './index'
import { memoizeByGradebook } from './memo'

// The ways a class reaches families, each with how many contacts hold it. The count is
// what the setup list shows in place of a delete control, so it comes back with the name
// rather than being asked for separately per row.
export const selectContactMethods = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { method: ContactMethod; used: number }[] =>
    contactMethodsForSection(gb, sectionId).map((method) => ({
      method,
      used: contactMethodUseCount(gb, method.id),
    })),
)

// cells is positional: cells[i] belongs to columns[i], which is the shape the behaviors
// grid model uses and for its reason -- a map keyed by date would make every row carry
// forty-five keys the grid already knows.
//
// lastContact is over the whole year rather than the grading period being shown, because
// the question it answers is "who have I not reached yet" and a family rung in September
// has been reached in March too.
export type ContactGridRow = RosterRow & {
  cells: number[]
  total: number
  lastContact: CalendarDate | undefined
}

export type ContactGridModel = { columns: ContactColumn[]; rows: ContactGridRow[] }

// The contacts grid: the active roster down the side, the days of the chosen grading
// period across the top, or of every period when none is chosen.
//
// One period is what the tab opens on, as it is for the behaviors grid and for the same
// reason: a term is a shape a teacher can read, and a year is a couple of hundred columns.
// All of them is offered anyway, because "who have I not reached all year" is a question
// this grid should be able to answer.
//
// Active students only, matching the other grids. A withdrawn student's contacts are kept
// and the list layout still shows them, which is where anyone looking back at a child who
// has left will find them.
export const selectContactGridModel = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, range: DateRange): ContactGridModel => {
    const within = (date: CalendarDate) => inRange(range, date)
    const cells = bucketContactsByStudentDay(gb, sectionId, within)
    const last = lastContactByStudent(gb, sectionId)

    // The same day-column question the behaviors grid asks, through the same function and
    // split the same way: the calendar and the records bound an open range, and only the
    // records earn a column of their own. It used to be this block, written out twice.
    const recorded = contactRecordsForSection(gb, sectionId).map((r) => r.date)
    const bounding = [
      ...selectTerms(gb, sectionId).flatMap((t) => [t.startDate, t.endDate]),
      ...recorded,
    ]
    const columns = contactColumns(dayColumns(range, bounding, recorded))
    if (columns.length === 0) return { columns: [], rows: [] }

    const rows = selectRoster(gb, sectionId)
      .filter((r) => r.enrollment.status.kind === 'active')
      .map((r) => {
        const own = columns.map((c) => cells.get(contactCellKey(r.student.id, c.date)) ?? 0)
        return {
          ...r,
          cells: own,
          total: own.reduce((n, c) => n + c, 0),
          lastContact: last.get(r.student.id),
        }
      })

    return { columns, rows }
  },
)

// One student's day, with each contact's method looked up.
//
// Keyed per student and date, which makes it right for the panel a teacher opened and
// wrong for building the grid, exactly as selectBehaviorDay is. The grid is built from one
// pass instead.
export const selectContactDay = memoizeByGradebook(
  (gb: Gradebook, studentId: StudentId, date: CalendarDate): ContactEntry[] =>
    Object.values(gb.contactRecords)
      .filter((r) => r.studentId === studentId && r.date === date)
      .sort(compareContactRecords)
      .map((r) => describeContact(gb, r))
      .filter((e): e is ContactEntry => e !== undefined),
)

export type ContactLogFilters = {
  studentIds: readonly StudentId[]
  methodIds: readonly ContactMethodId[]
  range: DateRange
  search: string
  sort: LogSort
}

// The log, flat and in the order asked for, exactly as the behavior log is. It used to
// come back grouped by day, which made newest-first the only order there could be.
export const selectContactLog = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, filters: ContactLogFilters): ContactEntry[] => {
    const nameOf = (id: StudentId) => {
      const student = gb.students[id]
      return student === undefined ? undefined : lastFirst(student)
    }
    return contactRecordsForSection(gb, sectionId)
      .filter(
        (r) =>
          inRange(filters.range, r.date) &&
          narrowedTo(filters.studentIds, r.studentId) &&
          narrowedTo(filters.methodIds, r.methodId),
      )
      .map((r) => describeContact(gb, r))
      .filter((e): e is ContactEntry => e !== undefined)
      .filter((e) => matchesText(filters.search, contactSearchText(e, nameOf(e.record.studentId))))
      .sort((a, b) => compareLog(a.record, b.record, filters.sort, nameOf))
  },
)
