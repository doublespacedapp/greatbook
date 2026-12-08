import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { setup } from '@/copy'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore, selectSections } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { FirstRun } from '@/ui/first-run/first-run'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// A class need not be for one grade, so the first run asks for a grade level without
// requiring one.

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

const gradeMenu = () =>
  screen
    .getAllByRole('combobox')
    .find(
      (box) =>
        box.textContent.includes(setup.class.noGradeLevel) || /Grade \d/.test(box.textContent),
    )

async function toTheClassStep(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.type(screen.getByLabelText('Class name'), 'Room 12')
}

async function finish(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Open gradebook' }))
}

function theClass(stores: AppStores) {
  const gb = stores.gradebook.getState().gradebook
  if (gb === null) throw new Error('The wizard created no gradebook')
  const section = selectSections(gb)[0]
  if (section === undefined) throw new Error('The wizard created no class')
  return section
}

describe('the grade level in the first run', () => {
  it('starts with no grade level, and a class finished that way has none', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await toTheClassStep(user)

    expect(gradeMenu()).toHaveTextContent(setup.class.noGradeLevel)
    await finish(user)

    expect('gradeLevel' in theClass(stores)).toBe(false)
  })

  it('keeps a grade level the teacher chooses', async () => {
    const user = userEvent.setup()
    const stores = setUp()
    await toTheClassStep(user)

    const menu = gradeMenu()
    if (menu === undefined) throw new Error('No grade level menu')
    await user.click(menu)
    await user.click(await screen.findByRole('option', { name: 'Grade 3' }))
    await finish(user)

    expect(theClass(stores).gradeLevel).toBe(3)
  })
})
