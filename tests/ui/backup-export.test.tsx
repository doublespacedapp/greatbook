import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { EarlierCopiesSection } from '@/ui/settings/earlier-copies-section'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// Saving a backup out to look at, rather than restoring it to find out what is in it.
//
// The list could say when a copy was taken and how big it was, and nothing else. The only
// way to see inside one was Restore, which replaces the whole gradebook -- so a teacher
// checking what was in Tuesday's copy had to overwrite Thursday to do it.

// What the browser is handed. The real one makes an object URL and clicks a synthetic
// anchor, neither of which jsdom does, so the file is caught here instead.
const saved = vi.hoisted(() => ({ calls: [] as { fileName: string; text: string }[] }))

vi.mock('@/ui/lib/files', async (importActual) => ({
  ...(await importActual<typeof import('@/ui/lib/files')>()),
  downloadText: (fileName: string, text: string) => {
    saved.calls.push({ fileName, text })
  },
}))

afterEach(() => {
  saved.calls.length = 0
})

async function renderWithOneBackup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const earlierCopies = testEarlierCopiesStore(gradebook, 'inThisBrowser')
  await earlierCopies.getState().start()
  // A copy to export. Taken through the app's own writer rather than pushed into the
  // history by hand, so the row under test is the row a teacher would have.
  const fileName = (await earlierCopies.getState().takeOneNow())._unsafeUnwrap()
  await earlierCopies.getState().refresh()

  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies,
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <EarlierCopiesSection />
    </StoresContext.Provider>,
  )
  return { stores, gradebook, earlierCopies, fileName }
}

describe('saving one earlier copy out to a file', () => {
  it('is offered on the row, beside the two that cannot be taken back', async () => {
    await renderWithOneBackup()

    expect(await screen.findByRole('button', { name: 'Export' })).toBeInTheDocument()
    // The other two are still there and still say what they said.
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('hands the browser the backup, under the name the backup already has', async () => {
    const user = userEvent.setup()
    const { fileName } = await renderWithOneBackup()

    await user.click(await screen.findByRole('button', { name: 'Export' }))

    expect(saved.calls).toHaveLength(1)
    // The same dated name the desktop app would have put in the teacher's folder, so the
    // file that lands in Downloads is not a differently named copy of the same thing.
    expect(saved.calls[0]?.fileName).toBe(fileName)
    // And the gradebook itself, rather than a stub or an empty file.
    const written = JSON.parse(saved.calls[0]?.text ?? '{}') as Record<string, unknown>
    expect(written['schemaVersion']).toEqual(expect.any(Number))
    expect(Object.keys(written['sections'] ?? {}).length).toBeGreaterThan(0)
  })

  it('leaves the gradebook on screen exactly where it was', async () => {
    // The whole point of it. Restore is the other way to see inside a backup and it costs
    // the teacher everything they have done since.
    const user = userEvent.setup()
    const { gradebook } = await renderWithOneBackup()
    const before = gradebook.getState().gradebook

    await user.click(await screen.findByRole('button', { name: 'Export' }))

    expect(gradebook.getState().gradebook).toBe(before)
  })

  it('says so rather than saving nothing when the copy cannot be read', async () => {
    const user = userEvent.setup()
    const { earlierCopies } = await renderWithOneBackup()
    // Gone from under the list, which is what a teacher clearing browser storage in
    // another tab does.
    vi.spyOn(earlierCopies.getState(), 'readOne').mockResolvedValue(undefined)

    await user.click(await screen.findByRole('button', { name: 'Export' }))

    expect(saved.calls).toHaveLength(0)
  })
})
