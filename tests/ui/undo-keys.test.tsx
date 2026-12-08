import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The whole shell rather than one tab, because the point of these shortcuts is that they
// are not the grid's: they answer wherever a teacher happens to be.
function setup(options: { embedded?: boolean } = {}) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  prefs.getState().setView('setup')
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
          <Shell embedded={options.embedded ?? false} />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// A change that has nothing to do with the spreadsheet, so undoing it proves the shortcut
// is about the gradebook rather than about one screen.
function renameFirstClass(store: ReturnType<typeof setup>['gradebook'], name: string) {
  const gb = store.getState().gradebook
  const section = gb === null ? undefined : Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  // Inside act, so the top bar has re-rendered against the new history before anything
  // reads its buttons.
  act(() => {
    store.getState().commit((d, at) => {
      actions.updateSection(d, section.id, { name }, at)
    })
  })
  return section.id
}

function nameOf(store: ReturnType<typeof setup>['gradebook'], id: string) {
  return store.getState().gradebook?.sections[id]?.name
}

describe('undo shortcuts', () => {
  it('undoes and redoes a change made outside the grid', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const id = renameFirstClass(gradebook, 'Renamed class')
    expect(nameOf(gradebook, id)).toBe('Renamed class')

    await user.keyboard('{Control>}z{/Control}')
    expect(nameOf(gradebook, id)).not.toBe('Renamed class')

    await user.keyboard('{Control>}y{/Control}')
    expect(nameOf(gradebook, id)).toBe('Renamed class')
  })

  it('redoes with ctrl+shift+z as well, which is what the browser taught teachers', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const id = renameFirstClass(gradebook, 'Renamed class')

    await user.keyboard('{Control>}z{/Control}')
    expect(nameOf(gradebook, id)).not.toBe('Renamed class')
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(nameOf(gradebook, id)).toBe('Renamed class')
  })

  it('leaves the gradebook alone while the caret is in a text box', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const id = renameFirstClass(gradebook, 'Renamed class')

    const box = document.createElement('input')
    document.body.append(box)
    box.focus()
    await user.keyboard('{Control>}z{/Control}')
    // The field's own undo is what a teacher means mid-typing, so the document is
    // untouched.
    expect(nameOf(gradebook, id)).toBe('Renamed class')
    box.remove()
  })

  it('undoes inside the sample class, on the sample class', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup({ embedded: true })
    const id = renameFirstClass(gradebook, 'Renamed class')

    await user.keyboard('{Control>}z{/Control}')
    expect(nameOf(gradebook, id)).not.toBe('Renamed class')
  })

  it('stands down while a sample class is open over the top of it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    const id = renameFirstClass(gradebook, 'Renamed class')

    // The tour's sample class is a fixed panel over the whole window, and the teacher's
    // own shell stays mounted underneath it. While it is there, Ctrl+Z belongs to the
    // sample, so the gradebook underneath must not move.
    const sandbox = document.createElement('div')
    sandbox.setAttribute('data-sandbox', '')
    document.body.append(sandbox)
    await user.keyboard('{Control>}z{/Control}')
    expect(nameOf(gradebook, id)).toBe('Renamed class')

    // And takes it back when the sample closes.
    sandbox.remove()
    await user.keyboard('{Control>}z{/Control}')
    expect(nameOf(gradebook, id)).not.toBe('Renamed class')
  })

  it('shows the redo button only once there is something to put back', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    renameFirstClass(gradebook, 'Renamed class')

    const redo = screen.getByRole('button', { name: 'Redo' })
    expect(redo).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled()
  })

  it('keeps the four tool buttons findable by their words', () => {
    setup()
    for (const name of ['Undo', 'Redo', 'Save and back up', 'Settings'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
  })
})
