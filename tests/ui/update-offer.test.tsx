import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { err } from 'neverthrow'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { shell } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { PersistenceError, createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { forgetUpdateState, setUpdateState } from '@/update/channel'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { Banners } from '@/ui/shell/banners'
import { NotCurrentBanner } from '@/ui/shell/not-current-banner'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// Standing in for the two shells' updaters, so that what the banner and the schedule do
// can be watched without a service worker or a Tauri window, neither of which exists in
// a test. Everything else about the module is the real thing, including the state the
// banner reads.
const spies = vi.hoisted(() => ({
  check: vi.fn(() => Promise.resolve()),
  proceed: vi.fn<(beforeLeaving: () => Promise<void>) => Promise<void>>(() => Promise.resolve()),
}))

vi.mock('@/update', async (importActual) => ({
  ...(await importActual<typeof import('@/update')>()),
  updater: () => ({ check: spies.check, proceed: spies.proceed }),
}))

// The desktop app's webview reports itself as Edge. Used here for the opposite reason it
// is used in install-offer.test.tsx: a user agent the install offer recognizes is what
// makes that banner appear, which is what lets the ranking below be tested at all.
const EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'

const realUserAgent = navigator.userAgent

function pretendUserAgent(value: string) {
  Object.defineProperty(navigator, 'userAgent', { value, configurable: true })
}

// The update state lives outside React on purpose, so a test has to put it back where it
// found it: a module is loaded once for the whole file, not once per test.
beforeEach(() => {
  forgetUpdateState()
  spies.check.mockClear()
  spies.proceed.mockClear()
})

afterEach(() => {
  toast.dismiss()
  forgetUpdateState()
  pretendUserAgent(realUserAgent)
})

async function renderBanners(
  options: { desktop?: boolean; checkForUpdates?: boolean; banner?: ReactNode } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  if (options.checkForUpdates === false) prefs.getState().setCheckForUpdates(false)

  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook, {
      desktop: options.desktop ?? false,
    }),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      {options.banner ?? <Banners />}
      <Toaster />
    </StoresContext.Provider>,
  )
  return stores
}

describe('the offer of a new version', () => {
  it('says nothing until there is something to say', async () => {
    await renderBanners()
    expect(screen.queryByText(/new version/i)).not.toBeInTheDocument()
  })

  it('offers a reload in the browser, where the new version is already downloaded', async () => {
    await renderBanners()
    setUpdateState({ kind: 'ready', version: undefined })

    expect(await screen.findByText('A new version is ready')).toBeInTheDocument()
    expect(screen.getByText('Reload to use it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  it('offers a restart in the desktop app, and names the version', async () => {
    await renderBanners({ desktop: true })
    setUpdateState({ kind: 'ready', version: '0.2.0' })

    expect(await screen.findByText('Version 0.2.0 is ready')).toBeInTheDocument()
    expect(screen.getByText('Restart to use it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument()
  })

  it('offers to fetch a version that has been found but not downloaded', async () => {
    await renderBanners({ desktop: true })
    setUpdateState({ kind: 'available', version: '0.2.0' })

    expect(await screen.findByText('Version 0.2.0 is ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
  })

  it('offers no button while it is downloading, and says how far it has got', async () => {
    // Pressing anything here would either start a second download or do nothing, and a
    // button that does nothing is worse than no button.
    await renderBanners({ desktop: true })
    setUpdateState({ kind: 'downloading', version: '0.2.0', percent: 40 })

    expect(await screen.findByText('Downloading, 40%')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
  })

  it('claims no percentage when the server sent no length to divide by', async () => {
    await renderBanners({ desktop: true })
    setUpdateState({ kind: 'downloading', version: '0.2.0', percent: 0 })

    expect(await screen.findByText('Downloading')).toBeInTheDocument()
  })

  it('says nothing about a check that found nothing, or one that failed', async () => {
    // Both belong in Settings. A line under the top bar is for news, and neither is news.
    await renderBanners()

    setUpdateState({ kind: 'upToDate', checkedAt: Date.now() })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    setUpdateState({ kind: 'failed', reason: 'offline' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('where the offer of a new version is ranked', () => {
  it('shows an update dialog even when the install offer is present', async () => {
    pretendUserAgent(EDGE)
    await renderBanners()
    setUpdateState({ kind: 'ready', version: undefined })

    expect(await screen.findByText('Install Greatbook')).toBeInTheDocument()
    expect(await screen.findByRole('dialog')).toHaveTextContent('A new version is ready')
  })

  it('is made once the install offer has been waved away', async () => {
    pretendUserAgent(EDGE)
    const stores = await renderBanners()
    stores.prefs.getState().setInstallOfferDismissed(true)
    setUpdateState({ kind: 'ready', version: undefined })

    expect(await screen.findByText('A new version is ready')).toBeInTheDocument()
  })
})

describe('looking for a new version', () => {
  it('checks on opening and every five minutes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await renderBanners()
      expect(spies.check).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
      expect(spies.check).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is not done at all when the teacher has turned it off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await renderBanners({ checkForUpdates: false })
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)

      expect(spies.check).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('taking a new version', () => {
  it('is what the button does', async () => {
    const user = userEvent.setup()
    await renderBanners()
    setUpdateState({ kind: 'ready', version: undefined })

    await user.click(await screen.findByRole('button', { name: 'Reload' }))

    expect(spies.proceed).toHaveBeenCalled()
  })

  // Taking the update is the one exit that raises none of the events the rest of the
  // saving hangs off: the Windows installer and relaunch() both end the process without
  // the window ever asking to close. Autosave holds a keystroke for half a second, so what
  // is at risk is the sentence the teacher was typing when they noticed the banner.
  //
  // Both presses, because which one takes the screen away depends on the shell -- on
  // Windows it is Download -- and the updater is what knows. The banner hands it what to
  // write, and tests/update/desktop.test.ts says when the updater writes it.
  for (const [kind, button] of [
    ['available', 'Download'],
    ['ready', 'Restart'],
  ] as const) {
    it(`hands the updater what was waiting, from ${button}`, async () => {
      const user = userEvent.setup()
      const stores = await renderBanners({ desktop: true })

      const flush = vi.spyOn(stores.gradebook.getState(), 'flush')
      const writeNow = vi.spyOn(stores.destinations.getState(), 'writeNow')
      setUpdateState({ kind, version: '0.2.0' })

      await user.click(await screen.findByRole('button', { name: button }))

      // Nothing written by the press itself: a download is something a teacher carries on
      // working through, so writing at the press would miss what they do meanwhile.
      expect(spies.proceed).toHaveBeenCalledTimes(1)
      expect(flush).not.toHaveBeenCalled()

      const beforeLeaving = spies.proceed.mock.calls[0]?.[0]
      if (beforeLeaving === undefined) throw new Error('proceed was given nothing to write')
      await beforeLeaving()

      expect(flush).toHaveBeenCalled()
      expect(writeNow).toHaveBeenCalled()
      // And in that order: the working copy is the teacher's actual work and every other
      // copy is behind it, which is the order everything else in the app writes in.
      expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
        writeNow.mock.invocationCallOrder[0] ?? Infinity,
      )
      // And again after, since sending to Drive takes seconds a teacher can type through.
      expect(flush.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
        writeNow.mock.invocationCallOrder[0] ?? Infinity,
      )
    })
  }
})

describe('a new version that cannot be taken yet', () => {
  // The working copy could not be written, so the page must not reload out from under
  // it. That much was already true; what was missing was any word about it, so pressing
  // Reload looked like a button that did nothing.
  it('says the work could not be saved, and does not leave', async () => {
    const user = userEvent.setup()
    const stores = await renderBanners()
    vi.spyOn(stores.gradebook.getState(), 'flush').mockResolvedValue(
      err(new PersistenceError('unavailable', 'No room left')),
    )
    const left = vi.fn()
    spies.proceed.mockImplementationOnce(async (beforeLeaving) => {
      await beforeLeaving()
      left()
    })
    setUpdateState({ kind: 'ready', version: undefined })

    await user.click(await screen.findByRole('button', { name: 'Reload' }))

    expect(await screen.findByText(shell.topBar.couldNotSaveHere)).toBeInTheDocument()
    expect(left).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  // The same press from the other place it is offered: a copy a newer version wrote.
  it('says so from the banner about a copy a newer version wrote, too', async () => {
    const user = userEvent.setup()
    const stores = await renderBanners({
      banner: <NotCurrentBanner notice={{ where: 'drive', text: 'Newer', action: 'update' }} />,
    })
    vi.spyOn(stores.gradebook.getState(), 'flush').mockResolvedValue(
      err(new PersistenceError('unavailable', 'No room left')),
    )
    const left = vi.fn()
    spies.proceed.mockImplementationOnce(async (beforeLeaving) => {
      await beforeLeaving()
      left()
    })

    await user.click(screen.getByRole('button', { name: shell.notCurrent.update }))

    expect(await screen.findByText(shell.topBar.couldNotSaveHere)).toBeInTheDocument()
    expect(left).not.toHaveBeenCalled()
  })
})

it('lets the teacher postpone the dialog and reopen the update', async () => {
  const user = userEvent.setup()
  await renderBanners()
  setUpdateState({ kind: 'ready', version: undefined })
  await user.click(await screen.findByRole('button', { name: 'Later' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(spies.proceed).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Update' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('A new version is ready')
})

it('checks on return with a throttle, and retries when connectivity returns', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    await renderBanners()
    window.dispatchEvent(new Event('focus'))
    expect(spies.check).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    window.dispatchEvent(new Event('focus'))
    expect(spies.check).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('online'))
    expect(spies.check).toHaveBeenCalledTimes(3)
  } finally {
    vi.useRealTimers()
  }
})
