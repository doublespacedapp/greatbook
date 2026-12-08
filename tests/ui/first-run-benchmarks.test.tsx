import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { isTabOn } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore, selectSections } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { FirstRun } from '@/ui/first-run/first-run'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Whether the class gives benchmarks is asked here rather than left to Setup, because a
// teacher who never opens Setup never finds the switch, and the Benchmarks tab does not
// exist until it is on.

function setUp() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <FirstRun />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// The same switch the Class panel keeps under Extra tabs, named the same way, because
// what it decides is whether this class has the tab rather than how it is graded.
const QUESTION = 'Benchmarks'

// Through the wizard to the last step, naming the class on the way, then finish.
async function runTheWizard(
  user: ReturnType<typeof userEvent.setup>,
  options: { uncheckBenchmarks?: boolean } = {},
) {
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.type(screen.getByLabelText('Class name'), 'Room 12')
  await user.click(screen.getByRole('button', { name: 'Next' }))

  const asked = screen.getByRole('switch', { name: QUESTION })
  if (options.uncheckBenchmarks === true) await user.click(asked)

  await user.click(screen.getByRole('button', { name: 'Open gradebook' }))
}

describe('the benchmarks question in the first run', () => {
  it('is asked on the last step, already on', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByLabelText('Class name'), 'Room 12')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    const asked = screen.getByRole('switch', { name: QUESTION })
    expect(asked).toBeChecked()
  })

  it('turns the mode on for the class it creates', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await runTheWizard(user)

    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('The wizard created no gradebook')
    const section = selectSections(gb)[0]
    expect(section?.name).toBe('Room 12')
    expect(isTabOn(section, 'benchmarks')).toBe(true)
  })

  it('leaves it off for a class that says it gives none', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await runTheWizard(user, { uncheckBenchmarks: true })

    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('The wizard created no gradebook')
    const section = selectSections(gb)[0]
    expect(isTabOn(section, 'benchmarks')).toBe(false)
  })
})

// Benchmarks is one of three, and the wizard asks about all three under the heading the
// Class panel keeps them under. It used to ask about benchmarks alone, so the other two
// tabs existed and were found only by a teacher who went looking in Setup.
describe('the other two tabs a class can turn on', () => {
  it('are asked about beside benchmarks, and start off', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByLabelText('Class name'), 'Room 12')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByRole('switch', { name: 'Behaviors' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Contacts' })).not.toBeChecked()
  })

  it('turn their modes on for the class the wizard creates', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByLabelText('Class name'), 'Room 12')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('switch', { name: 'Behaviors' }))
    await user.click(screen.getByRole('switch', { name: 'Contacts' }))
    await user.click(screen.getByRole('button', { name: 'Open gradebook' }))

    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('The wizard created no gradebook')
    const section = selectSections(gb)[0]
    expect(isTabOn(section, 'behaviors')).toBe(true)
    expect(isTabOn(section, 'contacts')).toBe(true)
  })
})
