import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Banners } from '@/ui/shell/banners'
import { InstallButton } from '@/ui/shell/install-button'

import {
  testCopies,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// The desktop app's webview reports itself as Edge, which is what made the offer to
// install appear inside a window that is already an app.
const WEBVIEW2 =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'

const realUserAgent = navigator.userAgent

function pretendUserAgent(value: string) {
  Object.defineProperty(navigator, 'userAgent', { value, configurable: true })
}

afterEach(() => {
  pretendUserAgent(realUserAgent)
})

async function renderOffer(desktop: boolean) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const stores: AppStores = {
    gradebook,
    destinations: await testDestinationsWithAPlace(gradebook, { desktop }),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <Banners />
      <InstallButton />
    </StoresContext.Provider>,
  )
}

describe('the offer to install the app', () => {
  it('is made in a browser that could install it', async () => {
    pretendUserAgent(WEBVIEW2)
    await renderOffer(false)
    expect(screen.getByText('Install Greatbook')).toBeInTheDocument()
  })

  it('shows a teacher where to click, where the browser will not open its own dialog', async () => {
    // A browser only hands over its install dialog once it judges the teacher has
    // engaged, and until then the offer used to be one sentence naming a menu path with
    // no button at all. This is the case that needed the most help and had the least.
    const user = userEvent.setup()
    pretendUserAgent(WEBVIEW2)
    await renderOffer(false)

    await user.click(screen.getByRole('button', { name: 'Show steps' }))

    expect(screen.getByRole('heading', { name: 'Install Greatbook' })).toBeInTheDocument()
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument()
  })

  it('walks the steps for the browser it is being read in', async () => {
    const user = userEvent.setup()
    pretendUserAgent(WEBVIEW2)
    await renderOffer(false)
    await user.click(screen.getByRole('button', { name: 'Show steps' }))

    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument()
    // Edge, because that is what this user agent says it is, and the steps differ.
    expect(screen.getByText(/then Apps/)).toBeInTheDocument()
  })

  it('is never made inside the Windows or macOS app', async () => {
    // Left alone this offered a teacher Edge's own menu path for installing a
    // website, in a window with no menu that is not a website.
    pretendUserAgent(WEBVIEW2)
    await renderOffer(true)
    expect(screen.queryByText('Install Greatbook')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
  })
})
