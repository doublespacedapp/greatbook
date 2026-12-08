import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ClassBar } from '@/ui/setup/class-bar'
import { ClassPanel } from '@/ui/setup/class-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const BUTTON = 'Import from Google Classroom'

function renderPanel(paid: boolean) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const premium = testPremiumStore(paid)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium,
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <ClassBar />
        <ClassPanel />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

describe('the way in to a Google Classroom import', () => {
  // Free, and it used to be paid. Getting a class in is how a teacher starts, so this is
  // the assertion that keeps it from drifting back behind the line: the button works and
  // says nothing about buying anything.
  it('works for a teacher who has bought nothing', async () => {
    renderPanel(false)
    const button = screen.getByRole('button', { name: BUTTON })
    expect(button).toBeEnabled()
    expect(screen.queryByText('A premium feature.')).not.toBeInTheDocument()

    await userEvent.click(button)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  // Under Class rather than Students, because a grades download brings the assignments
  // and the marks with it, not only a class list. Import template is the other thing that
  // fills a whole class at once, and now sits in the bar over every Setup panel.
  it('sits with the other things that fill a whole class at once', () => {
    renderPanel(true)
    expect(screen.getByRole('button', { name: 'Import template' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: BUTTON })).toBeInTheDocument()
  })

  it('opens the import for a teacher who has it', async () => {
    renderPanel(true)
    const button = screen.getByRole('button', { name: BUTTON })
    expect(button).toBeEnabled()

    await userEvent.click(button)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Download all grades as CSV/)).toBeInTheDocument()
  })

  // Nothing is chosen until a file has been read, so there is nothing to press Import
  // for. Guards against a dialog that could commit an empty plan.
  it('will not import before a file has been chosen', async () => {
    renderPanel(true)
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })

  it('says nothing changes until Import is pressed', async () => {
    renderPanel(true)
    await userEvent.click(screen.getByRole('button', { name: BUTTON }))
    expect(screen.getByText(/nothing changes until you press Import/i)).toBeInTheDocument()
  })
})
