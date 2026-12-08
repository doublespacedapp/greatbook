import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'
import { Toaster } from '@/ui/components/ui/sonner'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The teacher's own route: add the name under Setup, then go to the tab and open a day.
// The two never meet -- the shell mounts one at a time, and each is a lazy chunk -- so
// this is the only shape that tries what they actually did.
function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const q1 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
    (t) => t.name === 'Quarter 1',
  )
  if (q1 !== undefined)
    prefs.getState().setShared({ range: { start: q1.startDate, end: q1.endDate } })
  prefs.getState().setView('setup')
  prefs.getState().setSetupPanel('behaviors')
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
        <TourProvider>
          <Shell />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, prefs }
}

describe('a name added under Setup', () => {
  it('is offered on a record opened from the behaviors grid', async () => {
    const user = userEvent.setup()
    const { gradebook, prefs } = setup()

    // Setup is a lazy chunk; wait for the panel rather than for the click.
    const box = await screen.findByRole('textbox', { name: 'New antecedent' })
    await user.type(box, 'Fire drill')
    await user.click(screen.getByRole('button', { name: 'Add antecedent' }))
    expect(
      Object.values(gradebook.getState().gradebook?.antecedents ?? {}).map((a) => a.name),
    ).toContain('Fire drill')

    // Over to the tab, the way the teacher did.
    prefs.getState().setView('behaviors')
    await user.click(
      await screen.findByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }),
    )
    // The cell has records on it, so it opens the day; the form is one press further.
    // Found by their own names rather than through the dialog, because the tab's tour
    // offer is a dialog too and is on the screen with the panel.
    await user.click(await screen.findByRole('button', { name: 'Record another' }))
    await user.click(await screen.findByRole('button', { name: 'Antecedents' }))

    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toContain('Fire drill')
  })
})
