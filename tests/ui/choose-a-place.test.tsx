import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { type PlaceKind, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { ChooseAPlace } from '@/ui/first-run/choose-a-place'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// The one screen in the app that stops a teacher.
//
// It is a hard gate on purpose: a gradebook kept only in browser storage is one cleared
// cache from gone while the top bar says "Saved" about it. What these are really about is
// the other half of that, which nearly shipped missing: a wall that cannot be climbed is
// not a safeguard. A school can forbid the file dialog on a device where the dialog
// exists, so the browser check lets the teacher in and then every attempt fails, with no
// file, no way forward, and no way to Settings, which is inside the app they cannot reach.

async function renderChooser(
  paidOnly: readonly PlaceKind[] = [],
  // A dialog that works, for the tests about naming. Left refusing by default because
  // every other test here is about what happens when it does not.
  saving: { pickFails?: boolean } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  const stores: AppStores = {
    gradebook,
    // A place that is on offer and not yet chosen, which is what this screen is for. Its
    // dialog comes back with nothing, standing in for both a teacher who closes it and a
    // school that will not open it: from here those are the same answer.
    destinations: await testDestinationsWithAPlace(gradebook, {
      kept: false,
      pickFails: saving.pickFails ?? true,
      paidOnly,
    }),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <ChooseAPlace />
    </StoresContext.Provider>,
  )
  return { prefs, gradebook }
}

const CARRY_ON = 'Continue without a file'
const NAME_FIELD = 'Gradebook name'

describe('the screen asking where a gradebook should be kept', () => {
  it('offers a file and no way round it to begin with', async () => {
    await renderChooser()

    expect(screen.getByRole('button', { name: 'Save gradebook' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: CARRY_ON })).not.toBeInTheDocument()
  })

  it('says so and stays put when the dialog comes back with nothing', async () => {
    const user = userEvent.setup()
    await renderChooser()

    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))

    // Still here, still asking, and the button still works: closing a dialog is not a
    // failure and must not be a dead end.
    expect(screen.getByText(/No file chosen/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save gradebook' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: CARRY_ON })).not.toBeInTheDocument()
  })

  it('opens a way through after two goes, for a dialog that will never open', async () => {
    const user = userEvent.setup()
    await renderChooser()

    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))
    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))

    expect(screen.getByRole('button', { name: CARRY_ON })).toBeInTheDocument()
  })

  // Drive used to be here, switched off, so a teacher would learn it was a choice they
  // had. It is gone, and its absence is the assertion: a teacher on this screen has no
  // gradebook yet and cannot reach Drive without buying a key, redeeming it and reopening
  // the app, so offering it here was offering something nobody could take -- on the one
  // screen in the app that stops them. Settings still shows it switched off with the paid
  // line, where a teacher can act on it.
  it('says nothing about Google Drive, paid for or not', async () => {
    await renderChooser(['drive'])

    expect(screen.queryByRole('button', { name: 'Use Google Drive' })).not.toBeInTheDocument()
    expect(screen.queryByText('A premium feature.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save gradebook' })).toBeEnabled()
  })

  it('remembers being let through, so the wall is not back on the next opening', async () => {
    const user = userEvent.setup()
    const { prefs } = await renderChooser()
    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))
    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))

    await user.click(screen.getByRole('button', { name: CARRY_ON }))

    // Kept, not session-only: a teacher on a locked-down device would meet the same wall
    // every morning otherwise. The banner does the asking from here on.
    expect(prefs.getState().carriedOnWithoutAFile).toBe(true)
  })
})

// Naming the gradebook, which happens here because this is where its file is made.
//
// Two naming screens meet at this button: the box on this page, and the save dialog the
// browser opens. What these pin down is which of them wins, and that it is the same
// answer in Settings afterwards.
describe('naming the gradebook on the way in', () => {
  it('offers the name the app would have chosen, ready to type over', async () => {
    await renderChooser()

    // Prefilled rather than empty, so a teacher who does not care presses the button and
    // gets what they would have got anyway.
    expect(screen.getByLabelText(NAME_FIELD)).toHaveValue('Gradebook 2026-27')
  })

  it('gives the gradebook the name that was typed', async () => {
    const user = userEvent.setup()
    const { gradebook } = await renderChooser([], { pickFails: false })

    await user.clear(screen.getByLabelText(NAME_FIELD))
    await user.type(screen.getByLabelText(NAME_FIELD), 'Room 14')
    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))

    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
  })

  // What happens when the two names disagree -- the teacher typing one thing here and
  // something else into the save dialog -- is not asserted here, because it is not this
  // screen's doing. destinations.ts follows meta.name onto every copy whenever it changes,
  // in one direction only and deliberately: making a file's name authoritative would
  // propagate a rename made in Google Drive back onto everything else, which places.ts
  // forbids. So the box on this page is the name, the dialog only settles where the file
  // sits, and the following is tested where it lives.

  // Emptying the box is not a way to unname a gradebook. It keeps the name it had, which
  // is the one the app suggested, and the file is still made.
  it('ignores an emptied box rather than naming a gradebook nothing', async () => {
    const user = userEvent.setup()
    const { gradebook } = await renderChooser([], { pickFails: false })

    await user.clear(screen.getByLabelText(NAME_FIELD))
    await user.click(screen.getByRole('button', { name: 'Save gradebook' }))

    expect(gradebook.getState().gradebook?.meta.name).not.toBe('')
  })
})
