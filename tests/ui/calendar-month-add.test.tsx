import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendar } from '@/copy'
import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook, TimeBlock } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Which day a new block starts from when Add is pressed on the month.
//
// The month is the one span where the date on screen and the date a teacher chose are not
// the same thing. `on` is only where the view is anchored -- paging moves it four weeks at
// a time, so it can end up outside the month being drawn -- and the day the teacher picked
// is the run their drag left behind. Add used to read the anchor, so a block added after
// clicking the 23rd started from whichever day the month happened to be hung on.

// Anchored on a Monday, and the day picked below is in a different week of the same month,
// so a seed taken from the anchor and a seed taken from the pick cannot agree by accident.
const ANCHOR = calendarDate('2026-09-14')
const PICKED = calendarDate('2026-09-23')

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
  if (section === undefined) throw new Error('the fixture has a class')
  prefs.getState().setSection(section.id)
  prefs.getState().setCalendarFilters({ on: ANCHOR, studentId: null })
  prefs.getState().setCalendarSpan('month')
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  const before = loaded(gradebook)
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <CalendarView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  const gained = () => {
    const after = loaded(gradebook)
    return Object.values(after.timeBlocks).filter(
      (b) => b.sectionId === section.id && !(b.id in before.timeBlocks),
    )
  }
  return { gained }
}

function loaded(store: AppStores['gradebook']): Gradebook {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('the store has a gradebook')
  return gb
}

// A month cell is named by its date, and the run is settled on release: the same pair of
// events a teacher's click sends, rather than reaching into the component's own state.
async function pick(user: ReturnType<typeof userEvent.setup>, date: string) {
  const cell = screen.getByRole('button', { name: date })
  await user.pointer([
    { target: cell, keys: '[MouseLeft>]' },
    { target: cell, keys: '[/MouseLeft]' },
  ])
}

// The date a block that does not repeat happens on, which is what the seed decides.
const startsOn = (block: TimeBlock) => block.when.from

// The panel's own Add, which carries the same word as the toolbar button that opened it.
// The last one on screen, because the panel is rendered after the toolbar.
async function saveTheBlock(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(calendar.panel.label), 'Assembly')
  const buttons = screen.getAllByRole('button', { name: calendar.add })
  const save = buttons[buttons.length - 1]
  if (save === undefined) throw new Error('the panel offers a way to add the block')
  await user.click(save)
}

describe('Add block on the month', () => {
  it('starts the block on the day that was picked, not on the date the view is anchored to', async () => {
    const user = userEvent.setup()
    const { gained } = setup()

    await pick(user, PICKED)
    await user.click(screen.getByRole('button', { name: calendar.add }))
    await saveTheBlock(user)

    const added = gained()
    expect(added).toHaveLength(1)
    expect(added.map(startsOn)).toEqual([PICKED])
  })

  it('falls back to the date on show when nothing has been picked', async () => {
    const user = userEvent.setup()
    const { gained } = setup()

    await user.click(screen.getByRole('button', { name: calendar.add }))
    await saveTheBlock(user)

    expect(gained().map(startsOn)).toEqual([ANCHOR])
  })
})
