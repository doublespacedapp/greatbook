import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { shell } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createEarlierCopiesStore, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { NoCopyGate } from '@/ui/shell/no-copy-gate'

import { memoryHistory } from '../store/memory-history'
import { testCopies, testDestinations, testPremiumStore } from './stores'

// What a teacher meets when a copy of their gradebook could not be kept before it was
// replaced. The rules are in tests/store/keep-before-replacing.test.ts; this is the
// question on screen and its two answers.

async function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const folder = memoryHistory({ shownAs: 'C:\\Copies' })
  const earlierCopies = createEarlierCopiesStore({
    gradebook,
    inThisBrowser: memoryHistory(),
    support: {
      canChooseFolder: () => true,
      remembered: () => Promise.resolve(folder),
      choose: () => Promise.resolve(folder),
      forget: () => Promise.resolve(),
    },
  })
  await earlierCopies.getState().start()
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies,
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <NoCopyGate />
    </StoresContext.Provider>,
  )
  const full = new Error('full')
  full.name = 'QuotaExceededError'
  folder.failEveryWrite(full)
  return { earlierCopies, folder }
}

describe('when a copy could not be kept before a replacement', () => {
  it('shows nothing while nothing is waiting', async () => {
    await setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says why, and goes on only when told to', async () => {
    const user = userEvent.setup()
    const { earlierCopies } = await setup()
    let done = false
    void earlierCopies
      .getState()
      .keepBeforeReplacing()
      .then(() => {
        done = true
      })

    expect(await screen.findByText(shell.noCopyGate.heading)).toBeInTheDocument()
    expect(screen.getByText(/No room left in C:\\Copies/)).toBeInTheDocument()

    // Escape does not end it: the replacement would be left waiting on a question nobody
    // can see.
    await user.keyboard('{Escape}')
    expect(screen.getByText(shell.noCopyGate.heading)).toBeInTheDocument()
    expect(done).toBe(false)

    await user.click(screen.getByRole('button', { name: shell.noCopyGate.goAhead }))
    await waitFor(() => {
      expect(done).toBe(true)
    })
    expect(screen.queryByText(shell.noCopyGate.heading)).not.toBeInTheDocument()
  })

  it('keeps the copy and goes on once trying again works', async () => {
    const user = userEvent.setup()
    const { earlierCopies, folder } = await setup()
    let done = false
    void earlierCopies
      .getState()
      .keepBeforeReplacing()
      .then(() => {
        done = true
      })
    await screen.findByText(shell.noCopyGate.heading)

    folder.failEveryWrite(undefined)
    await user.click(screen.getByRole('button', { name: shell.noCopyGate.tryAgain }))

    await waitFor(() => {
      expect(done).toBe(true)
    })
    expect(folder.files.size).toBe(1)
  })
})
