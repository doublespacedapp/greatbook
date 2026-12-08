import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Banners } from '@/ui/shell/banners'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// A gradebook with work in it that was started long ago and never backed up, which is
// the state the old reminder was written for.
function neverBackedUp() {
  const gb = buildElementaryGradebook()
  return { ...gb, meta: { ...gb.meta, createdAt: instant('2020-01-01T00:00:00.000Z') } }
}

async function renderReminder(
  where: 'inThisBrowser' | 'noFolderOffered' | 'inFolder',
  options: { autoBackup?: boolean } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(neverBackedUp())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  prefs.getState().setAutoBackup(options.autoBackup ?? true)
  const earlierCopies = testEarlierCopiesStore(gradebook, where)
  await earlierCopies.getState().start()
  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies,
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <Banners />
    </StoresContext.Provider>,
  )
}

describe('the reminder about copies', () => {
  it('says nothing while the copies are going into a folder', async () => {
    await renderReminder('inFolder')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('says so once when the copies are only in this browser', async () => {
    await renderReminder('inThisBrowser')
    expect(screen.getByRole('status')).toHaveTextContent('only in this browser')
    expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeInTheDocument()
  })

  it('says so when this browser has no folder to offer at all', async () => {
    await renderReminder('noFolderOffered')
    expect(screen.getByRole('status')).toHaveTextContent('keeps backups only inside itself')
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeInTheDocument()
  })

  it('goes back to nagging about age when a teacher has turned them off', async () => {
    await renderReminder('inFolder', { autoBackup: false })
    expect(screen.getByRole('status')).toHaveTextContent('never been backed up')
  })
})
