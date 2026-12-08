import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { calendar } from '@/copy'
import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { type CalendarMode, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Dragging across a month to pick up a run of dates.
//
// The gesture that makes a fortnight's holiday one movement rather than fourteen. It had no
// test at all while it lived inside the Schedule's month; it is shared with Plan's month
// now, so it is tested once against both of them -- which is the whole point of sharing it.
//
// Driven with fireEvent rather than userEvent, because what the gesture reads is `buttons`
// on the enter event, and that is the one bit userEvent's pointer sequence will not let a
// test state outright.

function setup(mode: CalendarMode) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
  if (section === undefined) throw new Error('the fixture has a class')
  prefs.getState().setSection(section.id)
  prefs.getState().setCalendarMode(mode)
  prefs.getState().setCalendarSpan('month')
  // A fixed month rather than today, which is a weekend half the year the suite runs on.
  prefs.getState().setCalendarFilters({ on: calendarDate('2026-09-14'), studentId: null })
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
  // By the date it is, not by its label: the two months label their cells differently and
  // the gesture is the same on both.
  const cellOn = (date: string): Element => {
    const cell = container.querySelector(`[data-date="${date}"]`)
    if (cell === null) throw new Error(`no cell for ${date}`)
    return cell
  }
  return { gradebook, section, cellOn }
}

// The whole gesture: press on one date, cross to another with the button held, let go. The
// release goes on the grid rather than on a cell, which is where it is listened for.
function drag(cellOn: (date: string) => Element, from: string, to: string) {
  const end = cellOn(to)
  fireEvent.pointerDown(cellOn(from))
  fireEvent.pointerEnter(end, { buttons: 1 })
  fireEvent.pointerUp(end.parentElement?.parentElement ?? end)
}

describe.each([
  ['the schedule', 'schedule'],
  ['the plan', 'plan'],
] as const)('a run of dates dragged across %s', (_name, mode) => {
  it('is what the mark button says it will act on', () => {
    const { cellOn } = setup(mode)

    // Before the drag the button names the single date the month is anchored to, so what
    // follows is about the drag rather than about a label that was there all along.
    expect(screen.queryByRole('button', { name: calendar.month.markChosen(3) })).toBeNull()

    // Monday the 14th to Wednesday the 16th.
    drag(cellOn, '2026-09-14', '2026-09-16')

    expect(screen.getByRole('button', { name: calendar.month.markChosen(3) })).toBeInTheDocument()
  })

  it('counts school days, so a run over a weekend is not four days longer', () => {
    const { cellOn } = setup(mode)

    // Friday to Monday is two days off, not four.
    drag(cellOn, '2026-09-18', '2026-09-21')

    expect(screen.getByRole('button', { name: calendar.month.markChosen(2) })).toBeInTheDocument()
  })

  it('is not extended by a pointer crossing a cell with no button held', () => {
    const { cellOn } = setup(mode)

    fireEvent.pointerDown(cellOn('2026-09-14'))
    fireEvent.pointerEnter(cellOn('2026-09-16'))

    // Still the one cell it started on, so the button names a date rather than a count.
    expect(screen.queryByRole('button', { name: calendar.month.markChosen(3) })).toBeNull()
  })
})
