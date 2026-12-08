import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Toaster } from '@/ui/components/ui/sonner'
import { GradingPeriods } from '@/ui/setup/grading-periods'

import { typeDate } from './date-boxes'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
  if (section === undefined) throw new Error('the fixture has a class')
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <GradingPeriods section={section} />
        <Toaster />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  const terms = () =>
    Object.values(gradebook.getState().gradebook?.terms ?? {}).filter(
      (t) => t.sectionId === section.id,
    )
  // Parsed after every change, because the app writes before it validates: a period the
  // editor let through in a bad shape would surface as a gradebook that will not open.
  const stillValid = () => parseGradebook(gradebook.getState().gradebook).isOk()
  return { gradebook, section, terms, stillValid }
}

describe('editing a class grading periods', () => {
  it('renames one in place', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()

    const name = screen.getAllByRole('textbox', { name: 'Grading period name' })[0]
    if (name === undefined) throw new Error('the class has periods')
    await user.clear(name)
    await user.type(name, 'Autumn term')
    await user.tab()

    expect(terms().map((t) => t.name)).toContain('Autumn term')
    expect(stillValid()).toBe(true)
  })

  it('re-dates one', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()

    // Inside the gap before Quarter 2, which starts on 2 November. Anything past that
    // would overlap it, which the panel now refuses -- see the test below.
    await typeDate(user, document.body, '2026-10-31', 'Quarter 1 ends')
    await user.click(document.body)

    expect(terms().find((t) => t.name === 'Quarter 1')?.endDate).toBe('2026-10-31')
    expect(stillValid()).toBe(true)
  })

  // Two periods may not cover the same day, because the dates are what decide which period
  // work counts toward: a shared day is work counted in both periods' grades and printed
  // on both report cards.
  //
  // Refused here rather than checked on the gradebook. An invariant on the document would
  // refuse to open a file that already had overlapping periods, and because these boxes
  // save a field at a time, shifting a whole calendar later has to pass through a state
  // where one period has moved and the next has not.
  it('refuses dates that overlap another period, and keeps the old ones', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()
    const before = terms().find((t) => t.name === 'Quarter 1')?.endDate

    await typeDate(user, document.body, '2026-11-06', 'Quarter 1 ends')
    await user.click(document.body)

    expect(await screen.findByText('These dates overlap "Quarter 2".')).toBeInTheDocument()
    expect(terms().find((t) => t.name === 'Quarter 1')?.endDate).toBe(before)
    expect(stillValid()).toBe(true)
  })

  // The schema refuses this, and the app writes before it validates, so letting it through
  // would mean a gradebook that saves and then will not open the next morning.
  it('refuses an end before the start, and says so', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()

    await typeDate(user, document.body, '2026-08-01', 'Quarter 1 ends')
    await user.click(document.body)

    expect(await screen.findByText(/end on or after it starts/)).toBeInTheDocument()
    expect(terms().find((t) => t.name === 'Quarter 1')?.endDate).toBe('2026-10-30')
    expect(stillValid()).toBe(true)
  })

  it('adds one', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()
    const before = terms().length

    await user.type(screen.getByRole('textbox', { name: 'New grading period name' }), 'Summer')
    await typeDate(user, document.body, '2027-06-14', 'New grading period starts')
    await typeDate(user, document.body, '2027-07-30', 'New grading period ends')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(terms()).toHaveLength(before + 1)
    expect(terms().map((t) => t.name)).toContain('Summer')
    expect(stillValid()).toBe(true)
  })

  // A period holding a quarter of marks still goes: nothing points at it by id, so the
  // work stays and is simply outside every period. It says how much on the way out,
  // because that is the part the screen does not show.
  it('removes one that holds work, and says what was in it', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()
    const before = terms().length

    await user.click(screen.getByRole('button', { name: 'Remove Quarter 1' }))

    expect(await screen.findByText(/held \d+ assignments/)).toBeInTheDocument()
    expect(terms()).toHaveLength(before - 1)
    expect(stillValid()).toBe(true)
  })

  // The reason the guard went: a class may mark by dates alone.
  it('removes every one of them', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()

    for (const name of terms().map((t) => t.name)) {
      await user.click(screen.getByRole('button', { name: `Remove ${name}` }))
    }

    expect(terms()).toHaveLength(0)
    expect(stillValid()).toBe(true)
    expect(screen.getByText('No grading periods yet.')).toBeInTheDocument()
  })

  it('removes one that holds nothing', async () => {
    const user = userEvent.setup()
    const { terms, stillValid } = setup()
    const before = terms().length

    // Quarter 4 is set up in the sample class and has no work in it.
    await user.click(screen.getByRole('button', { name: 'Remove Quarter 4' }))

    expect(terms()).toHaveLength(before - 1)
    expect(terms().map((t) => t.name)).not.toContain('Quarter 4')
    expect(stillValid()).toBe(true)
  })
})
