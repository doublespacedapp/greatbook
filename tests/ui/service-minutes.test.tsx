import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { CalendarPanel } from '@/ui/setup/calendar-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What each child is owed of one activity each week, entered under Setup.
//
// The figure on the activity is a class-wide default and was the only figure there was, so a
// caseload -- thirty minutes of speech for one child and ninety for another -- could not be
// written down at all. These hold the three things that makes possible: a figure of one
// child's own, a child owed a service the timetable has nothing for, and a way back to the
// class-wide number.
describe('minutes per student', () => {
  function setup() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    prefs.getState().setSection(section.id)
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
          <CalendarPanel />
          <Toaster />
        </TooltipProvider>
      </StoresContext.Provider>,
    )

    const speech = Object.values(gradebook.getState().gradebook?.pullouts ?? {}).find(
      (p) => p.sectionId === section.id && p.name === 'Speech',
    )
    if (speech === undefined) throw new Error('the fixture keeps a speech pullout')

    const rows = () =>
      Object.values(gradebook.getState().gradebook?.serviceMinutes ?? {}).filter(
        (m) => m.pulloutId === speech.id,
      )
    // Parsed after every change, because the app writes before it validates: a figure the
    // panel let through in a bad shape would surface as a gradebook that will not open.
    const stillValid = () => parseGradebook(gradebook.getState().gradebook).isOk()
    return { gradebook, section, speech, rows, stillValid }
  }

  const openSpeech = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /^Per student · Speech$/ }))
  }

  it('says on the closed row how many children the activity concerns', () => {
    setup()
    // Everybody on it, not only those given a figure of their own: three on speech, and one
    // on the resource room who is read against the class figure. Counting only the figures
    // made an activity whose children all take the class's read as empty from the outside.
    expect(screen.getByRole('button', { name: /^Per student · Speech$/ })).toHaveTextContent(
      '3 students',
    )
    expect(screen.getByRole('button', { name: /^Per student · Resource room$/ })).toHaveTextContent(
      '1 student',
    )
  })

  it('keeps a remove on every row, and says what is in the way where nothing can go', async () => {
    const user = userEvent.setup()
    const { rows } = setup()
    // The resource room's one child is there because the timetable put them there, so there
    // is no figure to take away -- and the column keeps its control rather than showing a
    // gap where the other rows have one.
    await user.click(screen.getByRole('button', { name: /^Per student · Resource room$/ }))
    const before = rows().length

    const blocked = screen.getByRole('button', { name: /is on a block for this activity$/ })
    await user.click(blocked)

    expect(rows()).toHaveLength(before)
    expect(await screen.findByText(/is on a block for this activity/)).toBeInTheDocument()
  })

  it('writes one child a figure of their own', async () => {
    const user = userEvent.setup()
    const { speech, rows, stillValid } = setup()
    await openSpeech(user)

    const boxes = screen.getAllByRole('textbox', { name: /^Minutes a week · / })
    const box = boxes[0]
    if (box === undefined) throw new Error('the list has a row')
    await user.clear(box)
    await user.type(box, '45')
    await user.tab()

    expect(rows().some((m) => m.minutesPerWeek === 45)).toBe(true)
    // Keyed by the pair, so writing it twice is one row rather than two the merge would
    // have to choose between.
    expect(rows().filter((m) => m.key.startsWith(speech.id)).length).toBe(rows().length)
    expect(stillValid()).toBe(true)
  })

  it('refuses a figure that is not a positive whole number', async () => {
    const user = userEvent.setup()
    const { rows, stillValid } = setup()
    const before = rows().length
    await openSpeech(user)

    const box = screen.getAllByRole('textbox', { name: /^Minutes a week · / })[0]
    if (box === undefined) throw new Error('the list has a row')
    await user.clear(box)
    await user.type(box, '-5')
    await user.tab()

    expect(rows()).toHaveLength(before)
    expect(rows().every((m) => m.minutesPerWeek > 0)).toBe(true)
    expect(stillValid()).toBe(true)
  })

  it('takes a figure away again, leaving the child on the class one', async () => {
    const user = userEvent.setup()
    const { rows, stillValid } = setup()
    await openSpeech(user)
    const before = rows().length

    // The control the list shows for a child who has one: emptying the box does the same,
    // but a list a teacher added a name to needs a visible way back.
    const remove = screen.getAllByRole('button', { name: /^Remove the minutes set for / })[0]
    if (remove === undefined) throw new Error('a child with a figure has a way back')
    await user.click(remove)

    expect(rows()).toHaveLength(before - 1)
    expect(stillValid()).toBe(true)
  })

  it('adds a child the timetable has nothing for, which is the entitlement case', async () => {
    const user = userEvent.setup()
    const { rows, stillValid } = setup()
    await openSpeech(user)
    const before = rows().length

    // A child owed a service and on no block was invisible before: with no minutes there was
    // no row, so nothing could tell them from a child who was never meant to have it.
    //
    // Picked, then added, the way every other add row in Setup works -- and nothing is
    // written until the button is pressed.
    await user.click(screen.getByRole('button', { name: 'Add student' }))
    const option = (await screen.findAllByRole('option'))[0]
    if (option === undefined) throw new Error('the class has other children')
    await user.click(option)
    expect(rows()).toHaveLength(before)

    await user.type(screen.getByRole('textbox', { name: 'Minutes a week · Add student' }), '120')
    // "Add", not "Add student": the picker beside it carries that name, so the button
    // takes its own word from what is written on it.
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(rows()).toHaveLength(before + 1)
    expect(rows().some((m) => m.minutesPerWeek === 120)).toBe(true)
    expect(stillValid()).toBe(true)
    // And the list says so, rather than showing a figure beside an empty timetable with no
    // word about it.
    expect(screen.getAllByText('Nothing scheduled yet').length).toBeGreaterThan(0)
  })

  it('leaves the class-wide figure alone', async () => {
    const user = userEvent.setup()
    const { gradebook, speech } = setup()
    await openSpeech(user)

    const box = screen.getAllByRole('textbox', { name: /^Minutes a week · / })[0]
    if (box === undefined) throw new Error('the list has a row')
    await user.clear(box)
    await user.type(box, '45')
    await user.tab()

    // The activity's own number is what a child with no figure of their own is read
    // against, so a per-child edit must not touch it.
    const after = gradebook.getState().gradebook?.pullouts[speech.id]
    expect(after?.minutesPerWeek).toBe(speech.minutesPerWeek)
  })

  it('says which children are reading the class figure instead of their own', async () => {
    const user = userEvent.setup()
    setup()
    // The resource room, where the one child on the timetable has no figure of their own --
    // so the list says what they are being read against rather than showing a blank box that
    // looks like a gap in the data.
    await user.click(screen.getByRole('button', { name: /^Per student · Resource room$/ }))

    // The add row carries a minutes box too, so it is left out: what is being counted is the
    // children already listed.
    const boxes = screen
      .getAllByRole('textbox', { name: /^Minutes a week · / })
      .filter((b) => b.getAttribute('aria-label') !== 'Minutes a week · Add student')
    expect(boxes.every((b) => (b as HTMLInputElement).value === '')).toBe(true)
    expect(screen.getAllByText('Same as class')).toHaveLength(boxes.length)
  })
})
