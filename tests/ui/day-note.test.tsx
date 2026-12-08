import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendar } from '@/copy'
import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { dayPlanKey } from '@/domain/ids'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Typing a note onto one day of the week, from the day's own heading.
//
// The note box writes on blur, which is what every note in the app does and which leaves a
// teacher pressing Enter with nothing to show for it: no form to submit, no Save button in
// the popover, and a panel still open over the week. Enter writes the note and shuts the
// panel, and both halves of that are worth holding onto.
describe('the note on a day', () => {
  const on = calendarDate('2026-09-14')

  function setup() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    prefs.getState().setSection(section.id)
    prefs.getState().setCalendarFilters({ on, studentId: null })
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
    const noteOf = () => {
      const gb = stores.gradebook.getState().gradebook
      if (gb === null) throw new Error('the store holds the gradebook')
      return gb.dayPlans[dayPlanKey(section.id, on)]?.note
    }
    return { noteOf }
  }

  async function openTheHeading(user: ReturnType<typeof userEvent.setup>) {
    const headings = screen.getAllByRole('button', { name: new RegExp(calendar.markDay('')) })
    const monday = headings[0]
    if (monday === undefined) throw new Error('the week heads each day with a way in')
    await user.click(monday)
    return screen.getByLabelText(calendar.dayNote)
  }

  it('is written, and the panel put away, when Enter is pressed in it', async () => {
    const user = userEvent.setup()
    const { noteOf } = setup()

    const box = await openTheHeading(user)
    await user.type(box, 'Picture day{Enter}')

    expect(noteOf()).toBe('Picture day')
    await waitFor(() => {
      expect(screen.queryByLabelText(calendar.dayNote)).toBeNull()
    })
  })

  // The other way out of the box, unchanged by the above: the two share one writer so that
  // leaving and finishing cannot come to mean different things.
  it('is written when the box is left rather than finished with', async () => {
    const user = userEvent.setup()
    const { noteOf } = setup()

    const box = await openTheHeading(user)
    await user.type(box, 'Half day')
    await user.tab()

    expect(noteOf()).toBe('Half day')
  })
})
