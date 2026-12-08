import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { calendar, common, dates, grid } from '@/copy'
import { calendarDate, now } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { lastFirst } from '@/domain/names'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { printThisPage } from '@/shell'
import {
  actions,
  createGradebookStore,
  createUiPrefsStore,
  selectDataset,
  selectGridModel,
} from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { weeksOf } from '@/ui/calendar/month-dates'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { formatDate } from '@/ui/lib/format'
import { TourProvider } from '@/ui/tour/tour-context'
import { DataView } from '@/ui/trends/table/data-view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What reaches the paper when a tab is printed.
//
// The screen's grids are windowed, so the thing these tests hold the views to is that the
// sheet mounted for printing is the whole model and not the rows that happened to be in
// view: every name, every column, every date. jsdom has no print engine, so what is
// asserted is the DOM the browser would lay out under print, and that the shell was asked
// to print it exactly once.

vi.mock('@/shell', () => ({
  printThisPage: vi.fn(() => Promise.resolve()),
  runningInDesktopApp: () => false,
  openInBrowser: vi.fn(() => Promise.resolve()),
}))

beforeEach(() => {
  vi.mocked(printThisPage).mockClear()
})

function stores(mutate?: (gb: Gradebook) => void) {
  const base = buildElementaryGradebook()
  mutate?.(base)
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  const doc = gradebook.getState().gradebook
  if (doc === null) throw new Error('replace left no gradebook')
  const section = Object.values(doc.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  prefs.getState().setSection(section.id)
  const all: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  return { all, doc, section, prefs }
}

function mount(all: AppStores, view: React.ReactNode) {
  render(
    <StoresContext.Provider value={all}>
      <TooltipProvider>
        <TourProvider>{view}</TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

// The sheet, which is in the page only while printing. Found by its class rather than a
// role: it is display:none on screen, and roles are not the point of a thing that exists
// for paper.
function sheet(): HTMLElement {
  const el = document.querySelector('.print-sheet')
  if (!(el instanceof HTMLElement)) throw new Error('no print sheet in the page')
  return el
}

async function pressPrint() {
  await userEvent.click(screen.getByRole('button', { name: common.print }))
}

describe('printing the Explore table', () => {
  it('asks the shell to print once, with every row on the sheet', async () => {
    const { all, doc, section } = stores()
    mount(all, <DataView section={section} initial="scores" lead={null} trail={null} />)
    const onScreen = screen.getAllByRole('row').length
    await pressPrint()

    expect(printThisPage).toHaveBeenCalledTimes(1)
    const rows = selectDataset(doc, 'scores', section.id, undefined, undefined, undefined).rows
    const printed = sheet().querySelectorAll('tbody tr')
    expect(sheet().querySelector('thead')).not.toBeNull()
    expect(printed).toHaveLength(rows.length)
    // The table on screen draws a window of itself; the sheet is not windowed.
    expect(printed.length).toBeGreaterThan(onScreen)
  })

  it('takes the sheet down once the browser says printing is over', async () => {
    const { all, section } = stores()
    mount(all, <DataView section={section} initial="scores" lead={null} trail={null} />)
    await pressPrint()
    expect(document.querySelector('.print-sheet')).not.toBeNull()
    act(() => {
      globalThis.dispatchEvent(new Event('afterprint'))
    })
    expect(document.querySelector('.print-sheet')).toBeNull()
    expect(screen.getByRole('button', { name: common.print })).toBeEnabled()
  })
})

describe('printing the Grades grid', () => {
  // More students than the grid draws at once, so a sheet that printed only the rows on
  // screen would be caught.
  const extra = Array.from({ length: 40 }, (_, i) => ({
    firstName: `Extra${String(i)}`,
    lastName: `Student${String(i)}`,
  }))

  it('lists every student, every assignment, and the class average', async () => {
    const { all, doc, section, prefs } = stores((gb) => {
      const sectionId = Object.values(gb.sections)[0]?.id
      if (sectionId === undefined) throw new Error('the fixture has a class')
      actions.addStudents(gb, sectionId, extra, now())
    })
    // The first grading period, whatever day the suite runs on: the grid otherwise falls
    // back to the period today falls in, which may hold no assignments.
    const q1 = Object.values(doc.terms).find((t) => t.name === 'Quarter 1')
    if (q1 === undefined) throw new Error('the fixture has Quarter 1')
    const range = { start: q1.startDate, end: q1.endDate }
    prefs.getState().setShared({ range })
    mount(all, <GridView />)

    const model = selectGridModel(doc, section.id, { ...prefs.getState().gradeFilters, range })
    expect(model.rows.length).toBe(64)
    const onScreen = within(screen.getByRole('grid')).getAllByRole('row').length
    expect(onScreen).toBeLessThan(model.rows.length)

    await pressPrint()
    expect(printThisPage).toHaveBeenCalledTimes(1)
    const printed = sheet()
    expect(printed.querySelectorAll('tbody tr')).toHaveLength(model.rows.length)
    for (const row of model.rows) {
      expect(printed.textContent).toContain(lastFirst(row.student))
    }
    const headings = Array.from(printed.querySelectorAll('thead th')).map((th) => th.textContent)
    expect(model.columns.length).toBeGreaterThan(0)
    for (const column of model.columns) {
      expect(headings.some((h) => h.includes(column.title))).toBe(true)
    }
    expect(printed.querySelector('tfoot')?.textContent).toContain(grid.header.classAverage)
    // Sideways, because a term is wider than it is tall.
    expect(printed.querySelector('style')?.textContent).toContain('landscape')
    // The grid itself is still there behind the sheet.
    expect(screen.getByRole('grid')).toBeInTheDocument()
  })
})

describe('printing the Calendar', () => {
  // A week the fixture's class meets in, rather than whatever week the suite runs in.
  const tuesday = calendarDate('2026-09-15')

  it('prints the Schedule week with a column per day and its blocks', async () => {
    const { all, prefs } = stores()
    prefs.getState().setCalendarSpan('week')
    prefs.getState().setCalendarFilters({ on: tuesday })
    mount(all, <CalendarView />)
    await pressPrint()

    expect(printThisPage).toHaveBeenCalledTimes(1)
    const headings = Array.from(sheet().querySelectorAll('thead th')).map((th) => th.textContent)
    expect(headings).toHaveLength(5)
    expect(headings[1]).toContain(dates.weekday(2))
    expect(headings[1]).toContain(formatDate(tuesday))
    expect(sheet().textContent).toContain('Math')
    expect(sheet().querySelector('style')?.textContent).toContain('landscape')
  })

  it('prints the Plan week with each lesson, or the offer to write one', async () => {
    const { all, prefs } = stores()
    prefs.getState().setCalendarMode('plan')
    prefs.getState().setCalendarSpan('week')
    prefs.getState().setCalendarFilters({ on: tuesday })
    mount(all, <CalendarView />)
    await pressPrint()

    const headings = Array.from(sheet().querySelectorAll('thead th')).map((th) => th.textContent)
    expect(headings).toHaveLength(5)
    expect(sheet().textContent).toContain('Math')
    expect(sheet().textContent).toContain(calendar.plan.nothingYet)
  })

  it('prints the month with every date of its school weeks', async () => {
    const { all, prefs } = stores()
    prefs.getState().setCalendarSpan('month')
    prefs.getState().setCalendarFilters({ on: tuesday })
    mount(all, <CalendarView />)
    await pressPrint()

    const printed = sheet()
    const dated = Array.from(printed.querySelectorAll('[data-date]')).map((td) =>
      td.getAttribute('data-date'),
    )
    expect(dated).toEqual(weeksOf(tuesday).flat())
    expect(printed.textContent).toContain('Math')
    expect(printed.querySelector('style')).toBeNull()
  })

  it('offers no Print on the day', () => {
    const { all, prefs } = stores()
    prefs.getState().setCalendarSpan('day')
    prefs.getState().setCalendarFilters({ on: tuesday })
    mount(all, <CalendarView />)
    expect(screen.queryByRole('button', { name: common.print })).toBeNull()
  })
})
