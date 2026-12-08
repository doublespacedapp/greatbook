import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { errAsync, ResultAsync } from 'neverthrow'

import { settings, shell } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository, PersistenceError } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { SettingsView } from '@/ui/settings/settings-view'
import { LoadError } from '@/ui/shell/loading'
import { ReplacementGate } from '@/ui/shell/replacement-gate'
import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

vi.mock('@/ui/settings/about-section', () => ({ AboutSection: () => null }))
vi.mock('@/ui/settings/copies-section', () => ({ CopiesSection: () => null }))
vi.mock('@/ui/settings/earlier-copies-section', () => ({ EarlierCopiesSection: () => null }))
vi.mock('@/ui/settings/license-section', () => ({ LicenseSection: () => null }))
vi.mock('@/ui/settings/tour-section', () => ({ TourSection: () => null }))
vi.mock('@/ui/tour/tour-help', () => ({ TourHelp: () => null }))

function setup(loadError = false) {
  const repository = createMemoryRepository()
  const gradebook = createGradebookStore({ repository })
  gradebook.getState().replace(buildElementaryGradebook())
  const earlierCopies = testEarlierCopiesStore(gradebook)
  const stores: AppStores = {
    gradebook,
    earlierCopies,
    copies: testCopies(gradebook),
    destinations: testDestinations(gradebook),
    premium: testPremiumStore(),
    prefs: createUiPrefsStore(`reset-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <ReplacementGate />
      {loadError ? (
        <LoadError error={new PersistenceError('readFailed', 'Could not load')} />
      ) : (
        <SettingsView />
      )}
    </StoresContext.Provider>,
  )
  return { gradebook, earlierCopies, repository }
}

describe('starting over safely', () => {
  it('keeps the original active behind a non-dismissible saving dialog when the write fails', async () => {
    const { gradebook, earlierCopies, repository } = setup()
    const original = gradebook.getState().gradebook
    vi.spyOn(earlierCopies.getState(), 'keepBeforeReplacing').mockResolvedValue(undefined)
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    repository.save = () =>
      ResultAsync.fromSafePromise(pending).andThen(() =>
        errAsync(new PersistenceError('writeFailed', 'disk full')),
      )
    fireEvent.click(screen.getByRole('button', { name: settings.startOver.title }))
    fireEvent.click(screen.getByRole('button', { name: settings.startOver.confirm }))
    const saving = await screen.findByRole('dialog', { name: shell.replacement.title })
    expect(gradebook.getState().gradebook).toBe(original)
    fireEvent.keyDown(saving, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: shell.replacement.title })).toBeInTheDocument()
    await act(async () => {
      finish()
      await pending
    })
    await screen.findByText('disk full')
    expect(screen.queryByRole('dialog', { name: shell.replacement.title })).not.toBeInTheDocument()
    expect(gradebook.getState().gradebook).toBe(original)
    expect(screen.getByRole('button', { name: settings.startOver.confirm })).toBeEnabled()
  })

  it('waits for the Settings recovery checkpoint and disables repeated confirmation', async () => {
    const { gradebook, earlierCopies, repository } = setup()
    const original = gradebook.getState().gradebook
    let finish!: () => void
    const checkpoint = new Promise<void>((resolve) => {
      finish = resolve
    })
    const keep = vi
      .spyOn(earlierCopies.getState(), 'keepBeforeReplacing')
      .mockReturnValue(checkpoint)
    fireEvent.click(screen.getByRole('button', { name: settings.startOver.title }))
    const confirm = screen.getByRole('button', { name: settings.startOver.confirm })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    expect(confirm).toBeDisabled()
    expect(keep).toHaveBeenCalledTimes(1)
    expect(gradebook.getState().gradebook === original).toBe(true)
    await act(async () => {
      finish()
      await checkpoint
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(Object.keys(gradebook.getState().gradebook?.students ?? {})).toHaveLength(0)
    expect((await repository.load())._unsafeUnwrap()).toEqual(gradebook.getState().gradebook)
  })

  it.each([false, true])(
    'keeps the original and reports checkpoint failure (load error: %s)',
    async (loadError) => {
      const { gradebook, earlierCopies } = setup(loadError)
      const original = gradebook.getState().gradebook
      vi.spyOn(earlierCopies.getState(), 'keepBeforeReplacing').mockRejectedValue(
        new Error('Recovery disk unavailable'),
      )
      if (loadError) fireEvent.click(screen.getByRole('button', { name: shell.loading.startOver }))
      else {
        fireEvent.click(screen.getByRole('button', { name: settings.startOver.title }))
        fireEvent.click(screen.getByRole('button', { name: settings.startOver.confirm }))
      }
      await screen.findByText('Recovery disk unavailable')
      expect(gradebook.getState().gradebook === original).toBe(true)
    },
  )
})
