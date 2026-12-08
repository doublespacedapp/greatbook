import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore, selectSections } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { FirstRun } from '@/ui/first-run/first-run'
import { GradingPanel } from '@/ui/setup/grading-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The late penalty is asked in two places -- the wizard, before Setup exists, and the
// Grading panel afterwards -- through one control, so both are checked against the same
// words and both are checked for what they actually write to the policy.

const AMOUNT = 'Amount taken off late work'

function storesFor(gradebook: ReturnType<typeof createGradebookStore>): AppStores {
  return {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
}

describe('the late penalty in the first run', () => {
  function setUp() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    const stores = storesFor(gradebook)
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <FirstRun />
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return stores
  }

  async function toLastStep(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByLabelText('Class name'), 'Room 12')
    await user.click(screen.getByRole('button', { name: 'Next' }))
  }

  // Nothing docked to begin with, and no amount box until there is something to put in it:
  // whether late work loses marks is usually a decision a school has already made.
  it('is asked on the last step, docking nothing', async () => {
    const user = userEvent.setup()
    setUp()
    await toLastStep(user)

    expect(screen.getByText('Late penalty')).toBeInTheDocument()
    expect(screen.queryByLabelText(AMOUNT)).not.toBeInTheDocument()
  })

  it('leaves the class docking nothing when it is not touched', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await toLastStep(user)
    await user.click(screen.getByRole('button', { name: 'Open gradebook' }))

    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('The wizard created no gradebook')
    expect(selectSections(gb)[0]?.gradingPolicy.latePenalty).toEqual({ kind: 'none' })
  })

  it('writes the penalty onto the class it creates', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await toLastStep(user)

    await user.click(screen.getByRole('combobox', { name: 'Late penalty' }))
    await user.click(screen.getByRole('option', { name: 'Percent' }))
    const amount = screen.getByLabelText(AMOUNT)
    await user.clear(amount)
    await user.type(amount, '25')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Open gradebook' }))

    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('The wizard created no gradebook')
    expect(selectSections(gb)[0]?.gradingPolicy.latePenalty).toEqual({
      kind: 'percent',
      amount: 25,
    })
  })
})

describe('the late penalty under Setup', () => {
  function setUp() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const stores = storesFor(gradebook)
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <GradingPanel />
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return stores
  }

  const policyOf = (stores: AppStores) => {
    const gb = stores.gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    return selectSections(gb)[0]?.gradingPolicy
  }

  it('writes points onto the class straight away', async () => {
    const user = userEvent.setup()
    const stores = setUp()

    await user.click(screen.getByRole('combobox', { name: 'Late penalty' }))
    await user.click(screen.getByRole('option', { name: 'Points' }))
    // Switching away from Nothing has to land on something, since zero is not a penalty.
    expect(policyOf(stores)?.latePenalty).toEqual({ kind: 'points', amount: 10 })

    const amount = screen.getByLabelText(AMOUNT)
    await user.clear(amount)
    await user.type(amount, '3')
    await user.tab()
    expect(policyOf(stores)?.latePenalty).toEqual({ kind: 'points', amount: 3 })
  })

  // A worked example against a real total, because "minus ten percent" says nothing until
  // it is put against one.
  it('shows what the setting does to a real score', async () => {
    const user = userEvent.setup()
    setUp()

    await user.click(screen.getByRole('combobox', { name: 'Late penalty' }))
    await user.click(screen.getByRole('option', { name: 'Percent' }))
    // 10% of a paper out of 20 is 2 points, so 18 becomes 16 -- not 8.
    expect(screen.getByText(/18 out of 20 handed in late counts as 16/)).toBeInTheDocument()
    expect(screen.getByText(/Levels and done \/ not done are never docked/)).toBeInTheDocument()
  })

  // A zero is not a penalty and a letter is not a number. Either would be refused by the
  // schema, so the box goes back to the amount still in force rather than sitting there
  // looking accepted.
  it('refuses an amount that is not a deduction', async () => {
    const user = userEvent.setup()
    const stores = setUp()

    await user.click(screen.getByRole('combobox', { name: 'Late penalty' }))
    await user.click(screen.getByRole('option', { name: 'Points' }))
    const amount = screen.getByLabelText(AMOUNT)
    await user.clear(amount)
    await user.type(amount, '0')
    await user.tab()

    expect(policyOf(stores)?.latePenalty).toEqual({ kind: 'points', amount: 10 })
    expect(screen.getByLabelText(AMOUNT)).toHaveValue('10')
  })
})
