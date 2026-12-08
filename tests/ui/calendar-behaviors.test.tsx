import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { common } from '@/copy'
import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Which behaviors the calendar draws, and what the control that answers it says.
//
// The one picker in the app whose empty list means nothing rather than everything: it draws
// what is ticked rather than keeping it. So the two things worth pinning are that the
// trigger says None for the empty list -- saying All there would read as its own opposite --
// and that ticking one kind draws that kind alone while ticking both draws both.
describe('the behaviors the calendar draws', () => {
  function setup() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    prefs.getState().setSection(section.id)
    // The one week the fixture logged both kinds in: two interfering records on the Monday
    // and Tuesday, and a desired one on the Thursday. A week of one kind would let a picker
    // that ignored the second tick pass.
    prefs.getState().setCalendarFilters({ on: calendarDate('2026-09-28'), studentId: null })
    const stores: AppStores = {
      gradebook,
      destinations: testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs,
    }
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <CalendarView />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return {
      prefs,
      trigger: () => screen.getByRole('button', { name: common.behaviors }),
      // The marks themselves, by the attribute the block carries for the record it draws.
      marks: () => document.querySelectorAll('[data-behavior-mark]').length,
    }
  }

  it('says None while nothing is ticked, and draws nothing', () => {
    const { prefs, trigger, marks } = setup()
    // Not "All": an empty list here is an empty calendar.
    expect(trigger()).toHaveTextContent(common.none)
    expect(prefs.getState().calendarBehaviors).toEqual([])
    expect(marks()).toBe(0)
  })

  it('draws one kind on one tick and both on two, counting them on the trigger', async () => {
    const user = userEvent.setup()
    const { prefs, trigger, marks } = setup()

    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: 'Interfering' }))
    expect(prefs.getState().calendarBehaviors).toEqual(['interfering'])
    expect(trigger()).toHaveTextContent('Interfering')
    const interfering = marks()
    expect(interfering).toBeGreaterThan(0)

    // Still open, so the second kind is a second tick rather than a second opening.
    await user.click(screen.getByRole('option', { name: 'Desired' }))
    expect(prefs.getState().calendarBehaviors).toEqual(['interfering', 'desired'])
    // Both of two kinds is all of them, and the trigger counts rather than saying "All":
    // what a teacher ticked is what it reports.
    expect(trigger()).toHaveTextContent('2 kinds')
    // And strictly more on the week than the interfering half alone, which is what a
    // second kind ticked has to mean. This is the assertion a picker that had quietly
    // stayed single-select would fail.
    await waitFor(() => {
      expect(marks()).toBeGreaterThan(interfering)
    })
  })

  it('offers the way back to nothing, and calls it None', async () => {
    const user = userEvent.setup()
    const { prefs, trigger } = setup()
    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: 'Desired' }))
    // The reset row appears only once something is ticked, and says what the empty list
    // means here rather than what it means to a filter.
    await user.click(screen.getByRole('option', { name: common.none }))
    await waitFor(() => {
      expect(prefs.getState().calendarBehaviors).toEqual([])
    })
    expect(trigger()).toHaveTextContent(common.none)
  })
})
