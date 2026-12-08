import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendar } from '@/copy'
import { type CalendarDate, calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore, selectPlanForDay } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What the plan's month says, which is how far ahead the planning goes.
//
// A count per date rather than a list of objectives. The rule behind the count is the thing
// worth holding: a meeting is planned when it has a lesson row, and a row exists exactly
// when it says something -- so activities alone, or a quiz alone, is a planned meeting. The
// month used to ask whether an objective had been typed, and called both of those blank.

// A fixed month rather than today, which is a weekend half the year the suite runs on. The
// 14th of September 2026 is a Monday.
const anchor = calendarDate('2026-09-14')
const inMonth = calendarDate('2026-09-15')
// A leading date of the row the month starts on, belonging to August.
const inAugust = calendarDate('2026-08-31')

function setup(before?: (gb: ReturnType<typeof createGradebookStore>, doc: Gradebook) => void) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const doc = gradebook.getState().gradebook
  if (doc === null) throw new Error('replace left no gradebook')
  const section = Object.values(doc.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  before?.(gradebook, doc)

  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  prefs.getState().setSection(section.id)
  prefs.getState().setCalendarMode('plan')
  prefs.getState().setCalendarSpan('month')
  prefs.getState().setCalendarFilters({ on: anchor, studentId: null })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  const { container } = render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <CalendarView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  const cellOn = (date: CalendarDate): Element => {
    const cell = container.querySelector(`[data-date="${date}"]`)
    if (cell === null) throw new Error(`no cell for ${date}`)
    return cell
  }
  return { gradebook, section, cellOn }
}

// How many meetings the class has on a date, asked of the same selector the month counts
// with. Written out rather than hardcoded, so the fixture can gain a block without turning
// these assertions into arithmetic about a number nobody can see.
function meetingsOn(gradebook: ReturnType<typeof createGradebookStore>, date: CalendarDate) {
  const doc = gradebook.getState().gradebook
  const section = Object.values(doc?.sections ?? {})[0]
  if (doc === null || section === undefined) throw new Error('a class')
  return selectPlanForDay(doc, section.id, date).blocks
}

describe('a date on the plan’s month', () => {
  it('says how much of itself is planned', () => {
    const { gradebook, cellOn } = setup()
    const meetings = meetingsOn(gradebook, inMonth).length
    expect(meetings).toBeGreaterThan(0)

    expect(cellOn(inMonth).textContent).toContain(calendar.plan.covered(0, meetings))
  })

  it('counts a meeting with activities and no objective as planned', () => {
    const { gradebook, cellOn } = setup((store, doc) => {
      const section = Object.values(doc.sections)[0]
      const block = selectPlanForDay(doc, section?.id ?? ('' as never), inMonth).blocks[0]
      if (section === undefined || block === undefined) throw new Error('a meeting to plan')
      // Activities and nothing else. The old rule asked for an objective and would report
      // this date as untouched while the week drew the very same meeting as written.
      store.getState().commit((d, at) => {
        actions.setLessonText(
          d,
          section.id,
          block.block.blockId,
          inMonth,
          'activities',
          'Partner sort',
          at,
        )
      })
    })

    const meetings = meetingsOn(gradebook, inMonth).length
    expect(cellOn(inMonth).textContent).toContain(calendar.plan.covered(1, meetings))
  })

  it('is drawn as closed when the school was shut, and counts nothing', () => {
    const { cellOn } = setup((store, doc) => {
      const section = Object.values(doc.sections)[0]
      if (section === undefined) throw new Error('a class')
      store.getState().commit((d, at) => {
        actions.setDayShape(d, [section.id], inMonth, 'closed', at)
      })
    })

    const cell = cellOn(inMonth)
    expect(cell.textContent).toContain(calendar.nothing.closed)
    expect(cell.textContent).not.toContain(' of ')
  })

  it('takes a dot to the day it stands on, with that meeting open', async () => {
    const { cellOn } = setup()

    const dot = cellOn(inMonth).querySelector('button')
    if (dot === null) throw new Error('a dot to press')
    await userEvent.click(dot)

    // On the day, at that date, with the meeting the dot stood for ready to write in --
    // rather than at the top of a day whose rows are all still shut.
    expect(await screen.findByLabelText(calendar.plan.objective)).toBeInTheDocument()
    // And in the page, not on the rail.
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('carries no lesson panel back from the day', async () => {
    const { cellOn } = setup()

    // Out to the day by a dot, which is what chooses a meeting, and back again. The month
    // has no way to have asked for a panel, so one left over from choosing must not appear
    // over a grid that cannot close it.
    const dot = cellOn(inMonth).querySelector('button')
    if (dot === null) throw new Error('a dot to press')
    await userEvent.click(dot)
    await screen.findByLabelText(calendar.plan.objective)

    const spans = screen.getByRole('group', { name: calendar.span.label })
    await userEvent.click(within(spans).getByRole('button', { name: calendar.span.month }))

    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('belonging to the month either side says nothing about itself', () => {
    const { cellOn } = setup()
    const cell = cellOn(inAugust)

    // Drawn, because the first row has to be a whole week -- and marked as not this
    // month's, so September's edge cannot be read off August.
    expect(cell).toHaveAttribute('data-outside')
    expect(cell.textContent).not.toContain(' of ')
  })
})
