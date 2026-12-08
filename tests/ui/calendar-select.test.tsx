import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Selecting and deselecting a block on the week.
//
// A block that repeats is one row drawn on several days, and while its editor is open every
// one of those days is ringed. So every one of them is the selected thing, and pressing any
// of them puts it away: the gesture that selects has to be the gesture that deselects, on
// each box that shows the selection rather than on only the box that was pressed first.
describe('picking a block on the week', () => {
  function setup() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    prefs.getState().setSection(section.id)
    // A week the fixture has a full timetable on, and the week the view opens to.
    prefs.getState().setCalendarFilters({ on: calendarDate('2026-09-14'), studentId: null })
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
  }

  // Math runs every day of the fixture's week, so the same row is on screen five times.
  const everyMath = () => screen.getAllByRole('button', { name: /^Math/ })
  const editorIsOpen = () => screen.queryByText('Edit block') !== null

  it('opens the editor on the block that was pressed', async () => {
    const user = userEvent.setup()
    setup()
    const days = everyMath()
    expect(days.length).toBeGreaterThan(2)

    const monday = days[0]
    if (monday === undefined) throw new Error('the week draws Monday')
    await user.click(monday)
    expect(editorIsOpen()).toBe(true)
  })

  it('closes it again when another day of the same block is pressed', async () => {
    const user = userEvent.setup()
    setup()
    const [monday, , wednesday] = everyMath()
    if (monday === undefined || wednesday === undefined) throw new Error('the week draws five days')

    await user.click(monday)
    expect(editorIsOpen()).toBe(true)

    // The same block, two days along. It was the same thing selected, so this is the press
    // that deselects it -- not one that moves the editor to Wednesday.
    await user.click(wednesday)
    expect(editorIsOpen()).toBe(false)
  })

  it('still closes when the day that was pressed is pressed again', async () => {
    const user = userEvent.setup()
    setup()
    const monday = everyMath()[0]
    if (monday === undefined) throw new Error('the week draws Monday')

    await user.click(monday)
    await user.click(monday)
    expect(editorIsOpen()).toBe(false)
  })

  it('moves to another block rather than closing', async () => {
    const user = userEvent.setup()
    setup()
    const monday = everyMath()[0]
    const reading = screen.getAllByRole('button', { name: /^Reading/ })[0]
    if (monday === undefined || reading === undefined) throw new Error('the week draws both')

    await user.click(monday)
    await user.click(reading)
    // A different block, so the editor stays open on that one instead of putting itself away.
    expect(editorIsOpen()).toBe(true)
  })
})
