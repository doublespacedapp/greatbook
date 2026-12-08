import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { DataView } from '@/ui/trends/table/data-view'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function renderTable(initial: 'behaviorRecords' | 'scores') {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const doc = gradebook.getState().gradebook
  const section = doc === null ? undefined : Object.values(doc.sections)[0]
  if (section === undefined) throw new Error('the sample has a class')
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <DataView section={section} initial={initial} lead={null} trail={null} />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return prefs
}

// The table's Behaviors tab counts the way the behavior charts do, and the two share the
// setting: switching it here switches it there.
describe('the behaviors table counted in episodes', () => {
  it('lists episodes when the count is set to episodes', async () => {
    const user = userEvent.setup()
    const prefs = renderTable('behaviorRecords')
    // A record is one record, so the details leave the column of ones off. An episode holds
    // several, so there the count is worth a column.
    expect(screen.queryByRole('columnheader', { name: /^Records/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Episodes' }))
    expect(await screen.findByRole('columnheader', { name: /^Records/ })).toBeInTheDocument()
    expect(prefs.getState().behaviorCounting.mode).toBe('episodes')
  })

  it('offers the count only on the Behaviors tab', () => {
    renderTable('scores')
    expect(screen.queryByRole('tab', { name: 'Episodes' })).not.toBeInTheDocument()
  })
})
