import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { CommentsBank } from '@/ui/report-card/comments-bank'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The bank's Remove button: drawn without a hover, and undoable from the toast.
function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  gradebook.getState().commit((d, at) => {
    actions.upsertCommentTemplate(d, { text: 'A pleasure to teach.', tags: [] }, at)
  })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <CommentsBank current="" onInsert={() => undefined} />
      <Toaster />
    </StoresContext.Provider>,
  )
  const texts = () =>
    Object.values(gradebook.getState().gradebook?.commentTemplates ?? {}).map((t) => t.text)
  return { texts }
}

describe('removing a comment from the bank', () => {
  it('shows Remove without a hover and offers Undo afterwards', async () => {
    const user = userEvent.setup()
    const { texts } = setup()
    await user.click(screen.getByRole('button', { name: 'Comments bank' }))

    const remove = await screen.findByRole('button', { name: 'Remove from bank' })
    expect(remove.className).not.toContain('opacity-0')

    await user.click(remove)
    expect(texts()).toEqual([])
    expect(await screen.findByText('Removed from the comments bank.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(texts()).toEqual(['A pleasure to teach.'])
  })
})
