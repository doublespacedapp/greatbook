import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { WayIn } from '@/ui/first-run/way-in'

import { fakeAuthority } from '../premium/fake-authority'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// The way in for a teacher who already has a gradebook.
//
// This screen exists because the app used to have none. Everyone was walked through the
// wizard and made to build a gradebook, so a teacher opening Greatbook on a second
// computer could not reach the one they already had -- and could not reach Settings to
// redeem their key either, because Settings is inside an app that does not open until a
// gradebook exists. For a teacher whose gradebook is in Drive that was the paid feature
// failing at the only moment it was for.

async function renderWayIn(options: { paid?: boolean; nothingToOpen?: boolean } = {}) {
  // Empty, and it stays empty: this is a computer the teacher has never opened Greatbook
  // on. Everything worth asserting here turns on the gradebook arriving from the place
  // rather than being here already, so seeding it would answer the tests in advance.
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const stores: AppStores = {
    gradebook,
    // A place holding the teacher's real gradebook, which this computer has never seen.
    destinations: await testDestinationsWithAPlace(gradebook, {
      kept: false,
      holding: buildElementaryGradebook(),
      ...(options.nothingToOpen === true ? { nothingToOpen: true } : {}),
    }),
    copies: testCopies(gradebook),
    premium: testPremiumStore(options.paid ?? false),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        {/* A shop, always, so that what this screen offers depends on the test rather
            than on whether whoever ran it has a .env.local naming one. */}
        <WayIn authority={fakeAuthority()} />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, stores }
}

const ALREADY = 'Open an existing gradebook'

// Which step the teacher is on is kept in sessionStorage so that it survives the reload
// after a key is redeemed, and jsdom shares that storage across every test in this file.
// Without this, one test pressing "Open an existing gradebook" seats every test after it
// on that screen, and the whole file quietly stops testing the screen it names.
beforeEach(() => {
  sessionStorage.clear()
})

describe('the first screen', () => {
  it('asks which of the two things is happening', async () => {
    await renderWayIn()

    expect(screen.getByRole('button', { name: 'Start a new gradebook' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: ALREADY })).toBeInTheDocument()
  })

  it('hands a new teacher the wizard, unchanged', async () => {
    const user = userEvent.setup()
    await renderWayIn()

    await user.click(screen.getByRole('button', { name: 'Start a new gradebook' }))

    expect(screen.getByRole('heading', { name: 'Classes and subjects' })).toBeInTheDocument()
  })

  it('lets a teacher change their mind and come back', async () => {
    const user = userEvent.setup()
    await renderWayIn()

    await user.click(screen.getByRole('button', { name: ALREADY }))
    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByRole('button', { name: 'Start a new gradebook' })).toBeInTheDocument()
  })

  // Every answer here is reversible, and the wizard's first step is the one that was not.
  // It had no Back while it was the first screen a teacher saw; once this screen went in
  // front of it, choosing "new gradebook" shut the door on the other answer and on the
  // sample that exists to help a teacher pick between them.
  it('lets a teacher out of the wizard again', async () => {
    const user = userEvent.setup()
    await renderWayIn()

    await user.click(screen.getByRole('button', { name: 'Start a new gradebook' }))
    expect(screen.getByRole('heading', { name: 'Classes and subjects' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByRole('button', { name: ALREADY })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try a sample' })).toBeInTheDocument()
  })

  it('offers the sample without asking anything first', async () => {
    await renderWayIn()

    // On the first screen rather than inside the wizard, because a teacher deciding
    // whether this app is for them should not have to answer "new or existing" before
    // they are allowed to look.
    expect(screen.getByRole('button', { name: 'Try a sample' })).toBeInTheDocument()
  })
})

describe('opening a gradebook that already exists', () => {
  it('offers a file to everyone, paid for or not', async () => {
    const user = userEvent.setup()
    await renderWayIn({ paid: false })

    await user.click(screen.getByRole('button', { name: ALREADY }))

    // Free and needing no sign-in, which matters: a teacher whose gradebook is in a file
    // has bought nothing and must not be asked to.
    expect(screen.getByRole('button', { name: 'Open a file on this computer' })).toBeEnabled()
  })

  it('takes up the gradebook that was found', async () => {
    const user = userEvent.setup()
    const { gradebook } = await renderWayIn({ paid: false })

    await user.click(screen.getByRole('button', { name: ALREADY }))
    await user.click(screen.getByRole('button', { name: 'Open a file on this computer' }))

    // The teacher's own work, on a computer that had none. This is the whole point of the
    // screen: no wizard, no new gradebook, nothing retyped.
    await waitFor(() => {
      expect(gradebook.getState().gradebook).not.toBeNull()
    })
  })

  // The commonest way this goes wrong, and not a failure: a teacher with a school Google
  // account and a personal one signs in with the wrong one. Saying so beats saying
  // nothing, which reads as a dead button.
  it('says so when there was nothing to open', async () => {
    const user = userEvent.setup()
    await renderWayIn({ paid: false, nothingToOpen: true })

    await user.click(screen.getByRole('button', { name: ALREADY }))
    await user.click(screen.getByRole('button', { name: 'Open a file on this computer' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('a teacher whose gradebook is in Drive', () => {
  // The case the premium version is sold on: "for use on any computer". A license is kept
  // on the computer that redeemed the key, so a second computer has none -- and Settings,
  // where a key would normally be pasted, is inside an app that will not open yet.
  it('can paste a key without a gradebook to reach Settings with', async () => {
    const user = userEvent.setup()
    await renderWayIn({ paid: false })

    await user.click(screen.getByRole('button', { name: ALREADY }))

    // The steps, and no dead button above them. Elsewhere the app draws a paid control
    // switched off so a teacher learns the feature is there; here the paragraph does that
    // job better, so a grayed button would only ask them to weigh a choice they cannot
    // take.
    expect(screen.queryByRole('button', { name: 'Open from Google Drive' })).not.toBeInTheDocument()
    expect(screen.getByText(/is a premium feature/)).toBeVisible()
    // The two halves that matter: the buying happens on the other computer, and only the
    // key comes back here. A teacher who reads only the grayed button learns neither.
    expect(screen.getByText(/the computer that has your gradebook/)).toBeVisible()
    expect(screen.getByText(/Then paste your key here/)).toBeVisible()
  })

  // Buying is deliberately absent. A teacher who has never bought cannot have a gradebook
  // in Drive to open -- one only gets there from the computer it is already on -- so a buy
  // button here would sell them a look into an empty Drive, with no hint that the steps
  // which would fix it all happen on the other computer.
  it('offers no way to buy, only to redeem', async () => {
    const user = userEvent.setup()
    await renderWayIn({ paid: false })

    await user.click(screen.getByRole('button', { name: ALREADY }))

    expect(screen.queryByRole('link', { name: 'Get the premium version' })).not.toBeInTheDocument()
    // Redeeming starts with the one Google sign-in, and the key field follows it.
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  })

  it('offers Drive, and no key, once this computer has a license', async () => {
    const user = userEvent.setup()
    await renderWayIn({ paid: true })

    await user.click(screen.getByRole('button', { name: ALREADY }))

    expect(screen.getByRole('button', { name: 'Open from Google Drive' })).toBeEnabled()
    expect(screen.queryByText(/is a premium feature/)).not.toBeInTheDocument()
  })
})

// The one reload the app does on purpose. Redeeming a key has to reopen the app before
// the paid places exist at all, and a reload throws away everything React is holding: a
// teacher who pressed "Open an existing gradebook", pasted their key and waited was put
// back on the fork and had to press it a second time.
describe('coming back after the app reopens itself', () => {
  it('puts the teacher back where they were', async () => {
    const user = userEvent.setup()
    await renderWayIn()
    await user.click(screen.getByRole('button', { name: ALREADY }))
    // What a reload leaves: the component is gone, sessionStorage is not.
    cleanup()

    await renderWayIn()

    expect(screen.getByRole('button', { name: /Open a file/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: ALREADY })).not.toBeInTheDocument()
  })

  it('starts at the fork for a teacher who has not answered it', async () => {
    await renderWayIn()

    expect(screen.getByRole('button', { name: ALREADY })).toBeInTheDocument()
  })

  // Going back is an answer too, and coming back to a screen the teacher had left would
  // be worse than the problem this fixes.
  it('does not put them back on a screen they left', async () => {
    const user = userEvent.setup()
    await renderWayIn()
    await user.click(screen.getByRole('button', { name: ALREADY }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    cleanup()

    await renderWayIn()

    expect(screen.getByRole('button', { name: ALREADY })).toBeInTheDocument()
  })
})
