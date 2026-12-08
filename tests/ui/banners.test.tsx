import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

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

// One line under the top bar, and never two.
//
// Four things can want to say something and stacking them turned each into wallpaper, so
// they are ranked. These say which one wins, because the ranking is the whole point and
// it is not visible from any one banner's own file.

async function renderBanners(options: { kept: boolean; backupsIn?: 'inThisBrowser' | 'inFolder' }) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const earlierCopies = testEarlierCopiesStore(gradebook, options.backupsIn ?? 'noFolderOffered')
  await earlierCopies.getState().start()
  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook, { kept: options.kept }),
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

describe('the one banner under the top bar', () => {
  it('says the gradebook is kept nowhere else, ahead of anything about backups', async () => {
    // Both are true here: nothing is kept and the backups are only in this browser. The
    // gradebook is the more urgent of the two, and the teacher hears one thing.
    await renderBanners({ kept: false, backupsIn: 'inThisBrowser' })

    expect(screen.getByRole('status')).toHaveTextContent('only in this browser')
    expect(screen.queryByText(/Backups are only in this browser/)).not.toBeInTheDocument()
  })

  it('offers a file to a teacher who has none', async () => {
    await renderBanners({ kept: false })

    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeInTheDocument()
  })

  it('falls through to the backups once the gradebook itself is kept', async () => {
    await renderBanners({ kept: true, backupsIn: 'inThisBrowser' })

    // The louder line has nothing to say now, so the next one down is heard.
    expect(screen.getByRole('status')).toHaveTextContent('Backups are only in this browser')
  })

  it('says nothing at all when the gradebook and its backups are both kept', async () => {
    await renderBanners({ kept: true, backupsIn: 'inFolder' })

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
