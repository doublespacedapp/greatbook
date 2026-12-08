import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '@/ui/app'
import { fakeWriterLock } from '../store/fake-writer-lock'

let locks = fakeWriterLock()
vi.mock('@/store/writer-session', async (original) => {
  const actual = await original<typeof import('@/store/writer-session')>()
  return {
    ...actual,
    startWriterSession: (
      start: Parameters<typeof actual.startWriterSession>[0],
      changed: Parameters<typeof actual.startWriterSession>[1],
    ) => actual.startWriterSession(start, changed, locks),
  }
})

// fake-indexeddb (tests/setup.ts) starts empty, so the app lands on first run.
describe('App', () => {
  // Which step of the way in the teacher reached is kept in sessionStorage, so that it
  // survives the reload the app does after a key is redeemed. jsdom shares that storage
  // across every test in this file, so without this one test pressing "Start a new
  // gradebook" seats the next one inside the wizard, and the test that names the fork
  // never sees it.
  beforeEach(() => {
    sessionStorage.clear()
    locks = fakeWriterLock()
  })

  it('holds a second window at the ownership gate until the first closes', async () => {
    const first = render(<App />)
    await within(first.container).findByRole('heading', { name: 'Welcome to Greatbook' })
    const second = render(<App />)
    expect(
      await within(second.container).findByText('Waiting to open this gradebook'),
    ).toBeInTheDocument()
    expect(
      within(second.container).queryByRole('button', { name: 'Start a new gradebook' }),
    ).not.toBeInTheDocument()
    first.unmount()
    expect(
      await within(second.container).findByRole('heading', { name: 'Welcome to Greatbook' }),
    ).toBeInTheDocument()
  })

  // The fork comes before the wizard now. A teacher opening the app on a second computer
  // used to be walked into building a gradebook they already had, with no way to say so
  // and no way to reach Settings, which does not exist until a gradebook does.
  it('asks whether this is a new gradebook or one you already have', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Welcome to Greatbook' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start a new gradebook' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open an existing gradebook' })).toBeInTheDocument()
    // The sample is on this screen too, not one page in: a teacher works out whether the
    // app is for them before answering anything about their own gradebook.
    expect(screen.getByRole('button', { name: 'Try a sample' })).toBeInTheDocument()
  })

  it('opens the wizard for a teacher starting a new one', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Welcome to Greatbook' })

    await user.click(screen.getByRole('button', { name: 'Start a new gradebook' }))

    expect(screen.getByRole('heading', { name: 'Classes and subjects' })).toBeInTheDocument()
  })

  it('walks from the first step to the class step', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Welcome to Greatbook' })
    await user.click(screen.getByRole('button', { name: 'Start a new gradebook' }))

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Set up your class' })).toBeInTheDocument()
    expect(screen.getByLabelText('Class name')).toBeInTheDocument()
  })
})
