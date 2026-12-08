import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { errAsync, okAsync } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'

import { createMemoryRepository } from '@/persistence'
import type { LicenseAuthority } from '@/premium/authority'
import type { IdentitySource } from '@/premium/identity'
import type { Entitlement, GoogleAccount, LicenseProblem } from '@/premium/license'
import { isBound } from '@/premium/binding'
import { premiumOn } from '@/premium/mode'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { LicenseSection } from '@/ui/settings/license-section'

import { fakeAuthority } from '../premium/fake-authority'
import { aLicense, anUnboundLicense } from '../premium/fixtures'
import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Buying the premium version, and redeeming a key for it.
//
// The one screen in the app where a purchase can be reached, so the states that matter
// here are the failures: a teacher whose key will not work is the teacher most likely to
// give up and ask for their money back, and each sentence they can be shown is the one
// thing standing between them and that.

const WHO: GoogleAccount = { sub: 'google-sub-1', email: 'teacher@example.org' }

function signedInAs(account: GoogleAccount = WHO): IdentitySource {
  return {
    available: () => true,
    askWho: () => okAsync(account),
    forget: () => undefined,
    signInJustFinished: () => undefined,
  }
}

function cannotSignIn(why: LicenseProblem = { kind: 'notSignedIn' }): IdentitySource {
  return {
    available: () => true,
    askWho: () => errAsync(why),
    forget: () => undefined,
    signInJustFinished: () => undefined,
  }
}

// A browser sign-in that has just come back to the page, with the key the teacher had
// pasted before it left, and the account now answering without a click.
function justCameBack(resume: string, account: GoogleAccount = WHO) {
  let asked = 0
  let taken = 0
  const identity: IdentitySource = {
    available: () => true,
    askWho: () => {
      asked += 1
      return okAsync(account)
    },
    forget: () => undefined,
    signInJustFinished: () => {
      taken += 1
      return taken === 1 ? { resume } : undefined
    },
  }
  return { identity, asked: () => asked }
}

function renderSection(
  options: {
    authority?: LicenseAuthority
    identity?: IdentitySource
    paid?: boolean
    // Which license they hold, for the two tests about how it reads on screen. Bound by
    // default, because most tests here are not about the difference.
    licenseHeld?: Entitlement
    reopen?: () => void
    reopenAfter?: number
  } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const premium = testPremiumStore(options.paid ?? false, options.licenseHeld ?? aLicense())
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium,
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <LicenseSection
          authority={options.authority ?? fakeAuthority()}
          identity={options.identity ?? signedInAs()}
          reopen={options.reopen ?? (() => undefined)}
          clock={() => 1_700_000_000_000}
          buyUrl="https://shop.test/buy"
          // Long enough that it does not fire during a test that is not about it, so a
          // test which asserts the reopen asks for it explicitly.
          reopenAfter={options.reopenAfter ?? 60_000}
        />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { premium }
}

// Pasting a key and pressing the button, which is now the whole of redeeming one: no
// click to get to the field, and no sign-in, because a key is not tied to an account.
async function redeemKey(user: ReturnType<typeof userEvent.setup>, key = 'GREATBOOK-ABCD-1234') {
  await user.type(screen.getByLabelText('Key'), key)
  await user.click(screen.getByRole('button', { name: 'Unlock' }))
}

describe('a build with no shop', () => {
  // Every build until the premium version goes on sale. A teacher must never be shown a
  // button that goes nowhere.
  it('draws nothing at all', () => {
    const shop = fakeAuthority()
    shop.offeredHere = false
    renderSection({ authority: shop })

    expect(screen.queryByText('Premium version')).not.toBeInTheDocument()
  })
})

describe('a teacher who has not bought anything', () => {
  // Said as what it gets them rather than as a tier, and deliberately not as a list of
  // everything the free app can also do.
  it('is told what the premium version does for them', () => {
    renderSection()
    expect(screen.getByText(/for use on any computer/)).toBeVisible()
  })

  // The field is simply there, and no Google window ever opens. Binding a key to an
  // account never stopped one being shared -- the activation limit does that -- so the
  // second consent screen it cost was charged for a label. See binding.ts.
  it('offers the field with no sign-in at all', () => {
    renderSection()

    expect(screen.getByLabelText('Key')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument()
    expect(screen.queryByText(/tied to your Google account/)).not.toBeInTheDocument()
  })

  // The two halves were side by side and equal, which asked a teacher to choose a path
  // before anything had told them there were two. Buying sends a key and the key goes in
  // below, so both are on screen at once as consecutive steps -- and the sentence that
  // says so is what makes them a sequence rather than a choice.
  it('says what the button leads to, and puts redeeming under its own heading', () => {
    renderSection()

    expect(screen.getByRole('link', { name: 'Get the premium version' })).toBeVisible()
    expect(screen.getByText(/Buying gives you a key/)).toBeVisible()
    expect(screen.getByText('Have a key?')).toBeVisible()
  })

  // Both steps on screen at once, so a teacher part-way through redeeming who decides to
  // buy after all is not stranded.
  it('keeps the shop reachable beside the field', () => {
    renderSection()

    expect(screen.getByRole('link', { name: 'Get the premium version' })).toBeVisible()
    expect(screen.getByLabelText('Key')).toBeVisible()
  })

  // Nothing is said about an account, because none was asked for and none was checked.
  // Naming one here would be claiming something the app did not verify.
  it('names no account', () => {
    renderSection()

    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument()
  })
})

describe('every way a key can fail', () => {
  it('says a truncated paste is not a key, without asking the shop', async () => {
    const user = userEvent.setup()
    const shop = fakeAuthority()
    renderSection({ authority: shop })

    await user.type(screen.getByLabelText('Key'), 'ABC')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/That is not a key/)
    // The whole point: the shop was never asked, so it never said "never heard of it".
    expect(shop.asked.activate).toBe(0)
  })

  it('says a key this shop did not sell is not one of theirs', async () => {
    const user = userEvent.setup()
    renderSection({ authority: fakeAuthority({ kind: 'problem', problem: { kind: 'unknown' } }) })

    await user.type(screen.getByLabelText('Key'), 'GRADEBOOK-ABCD-1234')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/Key not recognized/)
  })

  // The case a teacher who was passed a key by a colleague actually hits.
  it('says a key with no computers left is used up, and names the limit when it knows it', async () => {
    const user = userEvent.setup()
    renderSection({
      authority: fakeAuthority({ kind: 'problem', problem: { kind: 'allUsedUp', limit: 5 } }),
    })

    await user.type(screen.getByLabelText('Key'), 'GRADEBOOK-ABCD-1234')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/in use on 5 computers, its limit/)
  })

  it('says a withdrawn key was withdrawn', async () => {
    const user = userEvent.setup()
    renderSection({ authority: fakeAuthority({ kind: 'status', status: 'revoked' }) })

    await user.type(screen.getByLabelText('Key'), 'GRADEBOOK-ABCD-1234')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/has been withdrawn/)
  })

  // Says plainly that this needs the internet once, because a teacher about to give up
  // needs to know the app is not broken and neither are they.
  it('says a shop it could not reach needs the internet once', async () => {
    const user = userEvent.setup()
    renderSection({
      authority: fakeAuthority({
        kind: 'problem',
        problem: { kind: 'unreachable', detail: 'no network' },
      }),
    })

    await user.type(screen.getByLabelText('Key'), 'GRADEBOOK-ABCD-1234')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/needs the internet once/)
  })

  // A teacher whose district blocks Google, or who has no Google account at all, can
  // still redeem a key. Nothing here asks Google anything, so there is no sign-in left
  // to fail -- which is the point of not tying a key to an account.
  it('redeems a key where Google cannot be reached at all', async () => {
    const user = userEvent.setup()
    renderSection({ identity: cannotSignIn() })

    await redeemKey(user)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen now' })).toBeVisible()
  })
})

describe('a key that works', () => {
  it('records the license and reopens the app itself', async () => {
    const user = userEvent.setup()
    const reopen = vi.fn()
    const { premium } = renderSection({ reopen, reopenAfter: 0 })

    await redeemKey(user)

    // Where a gradebook may be kept is settled once when the app starts -- Drive is not
    // switched off for a free teacher, it is never built -- so the paid features do not
    // appear until it starts again.
    expect(premiumOn(premium.getState().premium)).toBe(true)

    // Nobody pressed anything, and it happens anyway. A teacher who has just paid should
    // not have to learn how the app is put together to finish buying.
    await waitFor(() => {
      expect(reopen).toHaveBeenCalled()
    })
  })

  // Still there for a browser that throttled the timer, and for anyone who would rather
  // not wait out the sentence.
  it('can be reopened by hand as well', async () => {
    const user = userEvent.setup()
    const reopen = vi.fn()
    renderSection({ reopen })

    await redeemKey(user)
    await user.click(screen.getByRole('button', { name: 'Reopen now' }))

    expect(reopen).toHaveBeenCalled()
  })

  // Records that it is tied to nobody, rather than recording an account it never checked.
  // The shop still has the activation, so the key is still counted and still revocable --
  // what is absent is a claim about who a person is.
  it('ties the license to no account', async () => {
    const user = userEvent.setup()
    const { premium } = renderSection()

    await redeemKey(user)

    const held = premium.getState().premium
    expect(held.kind === 'licensed' && isBound(held.entitlement.boundTo)).toBe(false)
  })
})

describe('a teacher who has already bought it', () => {
  it('is told which of their Google accounts holds it, and offered nothing to buy', () => {
    renderSection({ paid: true })

    expect(screen.getByText('The premium version is on for teacher@example.org.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Get the premium version' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Key')).not.toBeInTheDocument()
  })

  // Which is every teacher, while binding is only preferred. The sentence that names an
  // account was handed an empty address and ended in "for" and a full stop.
  it('is told the premium version is on, without an account, when it is tied to none', () => {
    renderSection({ paid: true, licenseHeld: anUnboundLicense() })

    expect(screen.getByText('The premium version is on for this computer.')).toBeVisible()
    // The sentence that names an account, with or without one to name.
    expect(screen.queryByText(/is on for (?!this computer)/)).not.toBeInTheDocument()
  })

  // Worth having so a teacher who buys a new laptop does not have to write to anybody.
  it('can hand the key back so it works on another computer', async () => {
    const user = userEvent.setup()
    const shop = fakeAuthority()
    const { premium } = renderSection({ paid: true, authority: shop })

    await user.click(screen.getByRole('button', { name: /Remove key from this computer/ }))

    expect(shop.asked.deactivate).toBe(1)
    expect(premiumOn(premium.getState().premium)).toBe(false)
  })

  // A teacher removing a key from a computer in front of them must not be stopped by the
  // shop being unreachable. The cost is one slot, which the owner can free.
  it('hands the key back even when the shop cannot be reached', async () => {
    const user = userEvent.setup()
    const shop = fakeAuthority({
      kind: 'problem',
      problem: { kind: 'unreachable', detail: 'no network' },
    })
    const { premium } = renderSection({ paid: true, authority: shop })

    await user.click(screen.getByRole('button', { name: /Remove key from this computer/ }))

    expect(premiumOn(premium.getState().premium)).toBe(false)
  })
})

// In a browser, signing in leaves this page for Google's and comes back to it, so the
// panel is drawn afresh with nothing React was holding. The key the teacher pasted goes
// with the sign-in and comes back with it, and the account is asked for again without a
// click, which now completes from the refresh token.
describe('a sign-in that has just come back to the page', () => {
  it('puts the key back in the field and finishes the sign-in without a click', async () => {
    const back = justCameBack('GREATBOOK-ABCD-1234')
    renderSection({ identity: back.identity })

    expect(screen.getByLabelText('Key')).toHaveValue('GREATBOOK-ABCD-1234')
    await waitFor(() => {
      expect(screen.getByText('Signed in as teacher@example.org.')).toBeVisible()
    })
    expect(back.asked()).toBe(1)
  })

  it('redeems the key it brought back', async () => {
    const user = userEvent.setup()
    const back = justCameBack('GREATBOOK-ABCD-1234')
    const { premium } = renderSection({ identity: back.identity })
    await waitFor(() => {
      expect(screen.getByText(/Signed in as/)).toBeVisible()
    })

    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    await waitFor(() => {
      expect(premiumOn(premium.getState().premium)).toBe(true)
    })
    const held = premium.getState().premium
    expect(held.kind === 'licensed' && held.entitlement.boundTo.email).toBe('teacher@example.org')
  })

  it('asks nothing when no sign-in came back', () => {
    const identity = signedInAs()
    let asked = 0
    renderSection({
      identity: {
        ...identity,
        askWho: () => {
          asked += 1
          return identity.askWho()
        },
      },
    })

    expect(screen.getByLabelText('Key')).toHaveValue('')
    expect(asked).toBe(0)
  })
})

// Pressing Enter in a box with one button beside it is what every other field in this app
// does. A teacher pasting a key and pressing Enter was getting nothing at all.
describe('the key field', () => {
  it('unlocks on Enter, without the button being pressed', async () => {
    const user = userEvent.setup()
    const reopen = vi.fn()
    const { premium } = renderSection({ reopen, reopenAfter: 0 })

    await user.type(screen.getByLabelText('Key'), 'GREATBOOK-ABCD-1234{Enter}')

    await waitFor(() => {
      expect(premiumOn(premium.getState().premium)).toBe(true)
    })
  })
})
