import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { type PlaceKind, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { CopiesSection } from '@/ui/settings/copies-section'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// The list of places a copy of the gradebook is kept, and what a teacher who has not paid
// for one of them sees.
//
// Keeping a copy in Google Drive is one of the two premium parts of the app. It used to be
// absent from this list entirely for a teacher on the free version, which meant they never
// learned it existed. Google Classroom import, the other premium part, has always been drawn
// for everyone and simply not worked, and this is that treatment applied here: a row they
// can see and cannot switch on says what buying gets them better than a list of features
// would. Which makes the switched-off row the thing worth testing.

async function renderCopies(
  paidOnly: readonly PlaceKind[] = [],
  options: {
    canRename?: boolean
    lapsed?: boolean
    signedOut?: boolean
    hasAnAccount?: boolean
    paid?: boolean
  } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook, { paidOnly, ...options }),
    copies: testCopies(gradebook),
    premium: testPremiumStore(options.paid ?? false),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <CopiesSection />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, stores }
}

const PAID = 'A premium feature.'

// One place's row, so an assertion about it cannot be answered by the row beside it.
function rowFor(place: string): HTMLElement {
  const row = screen.getByText(place).closest('li')
  if (row === null) throw new Error(`No row for ${place}`)
  return row
}

describe('the list of places a copy is kept', () => {
  it('shows Google Drive to a teacher who has not paid, switched off', async () => {
    await renderCopies(['drive'])

    expect(screen.getByText('Google Drive')).toBeInTheDocument()
    const drive = screen.getByRole('switch', { name: 'Google Drive' })
    expect(drive).toBeDisabled()
    expect(drive).not.toBeChecked()
    expect(screen.getByText(PAID)).toBeInTheDocument()
  })

  it('leaves the row alone when it is pressed', async () => {
    const user = userEvent.setup()
    await renderCopies(['drive'])

    await user.click(screen.getByRole('switch', { name: 'Google Drive' }))

    expect(screen.getByRole('switch', { name: 'Google Drive' })).not.toBeChecked()
  })

  // Nowhere to move a copy that is not being kept. The button would be the one control on
  // the row that did something, which is the opposite of what the row is saying. Asked of
  // that row alone, because the file beside it is kept and rightly has one.

  // The row beside it, which is a real place and has to be untouched by any of this.
  it('leaves the place that does work fully working', async () => {
    await renderCopies(['drive'])

    const file = screen.getByRole('switch', { name: 'Saved File' })
    expect(file).toBeEnabled()
    expect(file).toBeChecked()
  })

  it('says nothing about the premium version once it has been paid for', async () => {
    await renderCopies()

    expect(screen.queryByText('Google Drive')).not.toBeInTheDocument()
    expect(screen.queryByText(PAID)).not.toBeInTheDocument()
  })
})

// The gradebook's name, which the files are named after.
//
// The box used to hold the filename of whichever kept copy happened to come first in the
// list and claimed it could be renamed -- so a gradebook whose only copy could not be
// renamed showed no name field at all, and a rename that silently failed in the browser
// while Google Drive took the new name showed nothing about either.
describe('the name of the gradebook', () => {
  // One button beside the box, saying what pressing it will do. There were two, and both
  // opened the same dialog, which is one too many for one box.
  it('says Move until the name has been changed', async () => {
    await renderCopies()

    expect(screen.getByRole('button', { name: 'Move' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument()
  })

  it('says Rename once it has', async () => {
    const user = userEvent.setup()
    await renderCopies()

    const box = screen.getByLabelText('Gradebook name')
    await user.clear(box)
    await user.type(box, 'Room 14')

    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Move' })).not.toBeInTheDocument()
  })

  // Typing and putting it back is not a rename, so the button goes back to what it was.
  it('says Move again when the name is typed back to what it was', async () => {
    const user = userEvent.setup()
    await renderCopies()
    const box: HTMLInputElement = screen.getByLabelText('Gradebook name')
    const was = box.value

    await user.clear(box)
    await user.type(box, 'Something else')
    await user.clear(box)
    await user.type(box, was)

    expect(screen.getByRole('button', { name: 'Move' })).toBeInTheDocument()
  })

  it('is shown even when no copy of it can be renamed', async () => {
    await renderCopies()

    const box = screen.getByLabelText('Gradebook name')
    expect(box).toBeInTheDocument()
    // A gradebook nobody has named still shows the name its files carry, made from the
    // school year, rather than an empty box beside files that plainly have one.
    expect((box as HTMLInputElement).value).not.toBe('')
  })

  it('is what the teacher typed, once they have renamed it', async () => {
    const user = userEvent.setup()
    const { gradebook } = await renderCopies([], { canRename: true })

    const box = screen.getByLabelText('Gradebook name')
    await user.clear(box)
    await user.type(box, 'Room 14')
    await user.click(screen.getByRole('button', { name: 'Rename' }))

    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
  })

  // Where the file itself would not take the name, the app asks for one that will rather
  // than telling the teacher it cannot be done. The row then says what happened, because
  // the file they had is still sitting there under the old name.
  it('says so on the row when the name needed a new file', async () => {
    const user = userEvent.setup()
    await renderCopies()

    const box = screen.getByLabelText('Gradebook name')
    await user.clear(box)
    await user.type(box, 'Room 14')
    await user.click(screen.getByRole('button', { name: 'Rename' }))

    // Awaited: choosing the file, settling it and writing the first copy are several
    // turns of the event loop after the click.
    expect(await screen.findByText(/Saved as Room 14/)).toBeInTheDocument()
    expect(within(rowFor('Saved File')).getByText(/old file is unchanged/)).toBeInTheDocument()
  })
})

// A file this app was given and is no longer allowed to write to, which is what every
// reload of a browser tab looks like.
//
// This row said "Off", which is false: the file is chosen and the gradebook is in it. The
// only thing offered was the switch, which opens a dialog and makes a second file -- which
// is how a teacher ends up with a folder of gradebooks they meant to have one of.
describe('a file whose permission has lapsed', () => {
  it('says it is waiting rather than off', async () => {
    await renderCopies([], { lapsed: true })

    const row = rowFor('Saved File')
    expect(within(row).getByText('Waiting for permission')).toBeInTheDocument()
    expect(within(row).queryByText('Off')).not.toBeInTheDocument()
  })

  it('offers the one click that fixes it', async () => {
    await renderCopies([], { lapsed: true })

    expect(
      within(rowFor('Saved File')).getByRole('button', { name: 'Allow again' }),
    ).toBeInTheDocument()
  })

  it('does not tell the teacher this is their only copy', async () => {
    await renderCopies([], { lapsed: true })

    expect(screen.queryByText(/only copy/)).not.toBeInTheDocument()
  })
})

// How this app holds onto the file, which is not the same in all three of the ways it
// runs and used to be said nowhere. A browser tab loses the permission on every reopening,
// which looks like a fault and is not.
describe('how the file is held onto here', () => {
  it('says a browser tab is asked again each time, and offers to install', async () => {
    await renderCopies()

    expect(screen.getByText(/In a browser tab, permission is asked each time/)).toBeInTheDocument()
  })

  it('says the desktop app never asks', async () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const stores: AppStores = {
      gradebook,
      destinations: await testDestinationsWithAPlace(gradebook, { desktop: true }),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs: createUiPrefsStore(`test-${String(Math.random())}`),
    }
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <CopiesSection />
        </TooltipProvider>
      </StoresContext.Provider>,
    )

    expect(screen.getByText(/The app keeps access to your file/)).toBeInTheDocument()
    expect(screen.queryByText(/In a browser tab/)).not.toBeInTheDocument()
  })
})

// A copy that has stopped because a sign-in ran out.
//
// Google Drive's token dies with the browser session, so the row asked for a
// sign-in -- and had nothing on it to press. The teacher was told exactly what to do and given no way to do it.
describe('a copy whose sign-in has run out', () => {
  it('offers the sign-in it is asking for', async () => {
    await renderCopies([], { signedOut: true })

    expect(
      within(rowFor('Saved File')).getByRole('button', { name: 'Sign in' }),
    ).toBeInTheDocument()
  })

  it('offers nothing to sign in to on a place that has no sign-in', async () => {
    await renderCopies()

    expect(
      within(rowFor('Saved File')).queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument()
  })
})

// Signing out of the account a place belongs to, which is the only way to change which
// Google account the app uses: turning the copy off leaves the token, so switching it back
// on went straight into the same account.
describe('leaving the account a copy is kept in', () => {
  it('is offered on a place that has an account', async () => {
    await renderCopies([], { hasAnAccount: true })

    expect(
      within(rowFor('Saved File')).getByRole('button', { name: 'Sign out' }),
    ).toBeInTheDocument()
  })

  it('is not offered on a place that is a folder on this computer', async () => {
    await renderCopies()

    expect(
      within(rowFor('Saved File')).queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
  })

  // Not on a row the teacher has never been able to switch on: there is nothing signed
  // in to on a place they have not paid for.
  it('is not offered on a row held back as paid', async () => {
    await renderCopies(['drive'], { hasAnAccount: true })

    expect(
      within(rowFor('Google Drive')).queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
  })

  it('stops keeping the copy and says it is signed out', async () => {
    const user = userEvent.setup()
    const { stores } = await renderCopies([], { hasAnAccount: true })
    expect(stores.destinations.getState().kept).toHaveLength(1)

    await user.click(within(rowFor('Saved File')).getByRole('button', { name: 'Sign out' }))

    // Awaited: stopping the copy and leaving the account are several turns of the event
    // loop after the click, so asserting straight after it is a race the test loses
    // roughly one run in ten.
    expect(await within(rowFor('Saved File')).findByText('Signed out.')).toBeInTheDocument()
    expect(stores.destinations.getState().kept).toHaveLength(0)
  })

  // A key belongs to the teacher, not to the Google session. Taking the paid version away
  // from someone who only wanted to change accounts would be the worst kind of surprise.
  it('leaves the premium license alone', async () => {
    const user = userEvent.setup()
    const { stores } = await renderCopies([], { hasAnAccount: true, paid: true })
    const before = stores.premium.getState().premium

    await user.click(within(rowFor('Saved File')).getByRole('button', { name: 'Sign out' }))

    // Waited for, so this is an assertion about a sign-out that happened rather than one
    // that had not started yet.
    await within(rowFor('Saved File')).findByText('Signed out.')
    expect(stores.premium.getState().premium).toEqual(before)
  })
})
