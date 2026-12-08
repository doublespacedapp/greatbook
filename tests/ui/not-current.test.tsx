import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { PersistenceError, createMemoryRepository } from '@/persistence'
import { type Destination, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Banners } from '@/ui/shell/banners'
import { DriveGate } from '@/ui/shell/drive-gate'
import { needsDriveBroughtIn } from '@/ui/shell/use-drive-gate'
import { notCurrentFor } from '@/ui/shell/use-not-current'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// The copy in Google Drive has stopped being current and will not catch up by itself.
//
// These are the sentences that did not exist: a copy behind all afternoon said "Saving
// shortly" in Settings, and a sign-in that ran out said two red words in the top bar.

const drive = (status: Destination['status'], canSignInAgain = true): Destination => ({
  where: 'drive',
  location: { kind: 'nameOnly', name: 'Room 14.greatbook.json' },
  status,
  canBeRenamed: false,
  canBeChosen: false,
  canSignInAgain,
})

const at = instant('2026-10-16T13:05:00.000Z')

describe('what is said about a copy that is not current', () => {
  it('says to sign in again to keep it in Drive, even beside a kept file', () => {
    const notice = notCurrentFor([], [{ where: 'drive' }])
    expect(notice?.text).toContain('Google Drive')
    expect(notice?.text).toContain('on this computer')
    expect(notice?.action).toBe('allowAgain')
  })

  it('leads with what is only on this computer when a sign-in ran out', () => {
    const notice = notCurrentFor(
      [
        drive({
          kind: 'needsYou',
          problem: new PersistenceError('unavailable', 'Sign in to Google again.'),
          behindSince: at,
        }),
      ],
      [],
    )
    expect(notice?.text).toMatch(/^Changes since .* are only on this computer, not in Google Drive/)
    expect(notice?.action).toBe('signIn')
  })

  it('says so for a copy that has stopped catching up, and offers to try again', () => {
    const notice = notCurrentFor(
      [drive({ kind: 'behind', why: 'waiting', behindSince: at, stalled: true })],
      [],
    )
    expect(notice?.text).toContain('only on this computer')
    expect(notice?.action).toBe('tryAgain')
  })

  it('says offline plainly, with nothing to press', () => {
    const notice = notCurrentFor(
      [drive({ kind: 'behind', why: 'offline', behindSince: at, stalled: true })],
      [],
    )
    expect(notice?.text).toContain('offline')
    expect(notice?.action).toBeUndefined()
  })

  it('says when work from other computers may be missing', () => {
    const notice = notCurrentFor([drive({ kind: 'upToDate', at, stalled: true })], [])
    expect(notice?.text).toContain('may be missing here')
  })

  it('offers the update when a newer version wrote the copy', () => {
    const notice = notCurrentFor(
      [drive({ kind: 'needsYou', problem: new PersistenceError('newerVersion', 'newer') })],
      [],
    )
    expect(notice?.action).toBe('update')
  })

  it('says nothing about a copy catching up by itself, or one the choice notice covers', () => {
    expect(notCurrentFor([drive({ kind: 'behind', why: 'waiting', behindSince: at })], [])).toBe(
      undefined,
    )
    expect(
      notCurrentFor(
        [drive({ kind: 'needsYou', problem: new PersistenceError('conflict', 'both moved') })],
        [],
      ),
    ).toBeUndefined()
  })
})

async function renderBanners(options: Parameters<typeof testDestinationsWithAPlace>[1]) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const earlierCopies = testEarlierCopiesStore(gradebook, 'inFolder')
  await earlierCopies.getState().start()
  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook, options),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies,
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <Banners />
    </StoresContext.Provider>,
  )
}

describe('the banner under the top bar', () => {
  it('is an alert, above the line about the gradebook being only in this browser', async () => {
    await renderBanners({ where: 'drive', lapsed: true, kept: false })

    expect(screen.getByRole('alert')).toHaveTextContent('Google Drive')
    expect(screen.getByRole('button', { name: 'Sign in to Google' })).toBeInTheDocument()
    expect(screen.queryByText(/only in this browser/)).not.toBeInTheDocument()
  })

  it('is shown for a Drive copy that stopped, with a way to carry on', async () => {
    await renderBanners({ where: 'drive', signedOut: true })

    expect(screen.getByRole('alert')).toHaveTextContent('only on this computer')
  })

  it('goes for the rest of the session when waved away', async () => {
    await renderBanners({ where: 'drive', lapsed: true, kept: false })

    fireEvent.click(screen.getByRole('button', { name: 'Later' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the screen before editing', () => {
  it('is owed only while Drive waits on a sign-in, online, and not waved past', () => {
    expect(needsDriveBroughtIn({ waiting: ['drive'], online: true, passed: false })).toBe(true)
    expect(needsDriveBroughtIn({ waiting: ['drive'], online: false, passed: false })).toBe(false)
    expect(needsDriveBroughtIn({ waiting: ['drive'], online: true, passed: true })).toBe(false)
    expect(needsDriveBroughtIn({ waiting: ['deviceFile'], online: true, passed: false })).toBe(
      false,
    )
    expect(needsDriveBroughtIn({ waiting: [], online: true, passed: false })).toBe(false)
  })

  it('says when this computer’s copy was last changed, and offers both ways on', async () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const earlierCopies = testEarlierCopiesStore(gradebook, 'inFolder')
    const stores: AppStores = {
      gradebook,
      destinations: await testDestinationsWithAPlace(gradebook, {
        where: 'drive',
        lapsed: true,
        kept: false,
      }),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies,
      prefs: createUiPrefsStore(`test-${Math.random()}`),
    }
    const useThisCopy = vi.fn()
    render(
      <StoresContext.Provider value={stores}>
        <DriveGate onUseThisCopy={useThisCopy} />
      </StoresContext.Provider>,
    )

    expect(screen.getByRole('heading')).toHaveTextContent('not been brought in')
    expect(screen.getByText(/last changed/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bring in my Google Drive copy' }))
    // The fake place declines, which is a teacher closing Google's window.
    expect(await screen.findByRole('status')).toHaveTextContent('did not sign you in')

    fireEvent.click(screen.getByRole('button', { name: /Use this computer/ }))
    expect(useThisCopy).toHaveBeenCalledOnce()
  })

  it('does not say Google failed to sign in when only bringing the copy in failed', async () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const destinations = await testDestinationsWithAPlace(gradebook, {
      where: 'drive',
      lapsed: true,
      kept: false,
    })
    destinations.setState({
      allowAgain: () =>
        Promise.resolve({
          kind: 'notBroughtIn',
          problem: new PersistenceError('readFailed', 'Google Drive could not be reached.'),
        }),
    })
    const stores: AppStores = {
      gradebook,
      destinations,
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook, 'inFolder'),
      prefs: createUiPrefsStore(`test-${Math.random()}`),
    }
    render(
      <StoresContext.Provider value={stores}>
        <DriveGate onUseThisCopy={vi.fn()} />
      </StoresContext.Provider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Bring in my Google Drive copy' }))

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('You are signed in, but')
    expect(status).toHaveTextContent('Google Drive could not be reached.')
    expect(status).not.toHaveTextContent('did not sign you in')
  })
})
