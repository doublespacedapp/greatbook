import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { errAsync, okAsync } from 'neverthrow'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { GradebookRepository } from '@/persistence'
import { PersistenceError, createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'

import {
  testCopies,
  testDestinations,
  testDestinationsWithAPlace,
  testEarlierCopiesStore,
  testPremiumStore,
} from './stores'

// Saving on purpose: Ctrl+S, and the floppy disk in the top bar.
//
// Neither makes a gradebook safer than it already was -- the working copy is written half
// a second after a keystroke and every other copy follows on its own beat. They exist
// because that is not the question a teacher is asking. Ctrl+S is a decades-old habit, and
// in a browser it used to be answered by the browser's own "save this page" dialog, which
// offers an HTML file of the screen and has nothing to do with their marking.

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

// Something unsaved to save, made away from the spreadsheet so that nothing here depends
// on which screen the teacher is standing on.
function changeSomething(store: ReturnType<typeof setup>['gradebook']) {
  const gb = store.getState().gradebook
  const section = gb === null ? undefined : Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  act(() => {
    store.getState().commit((d, at) => {
      actions.updateSection(d, section.id, { name: 'Renamed class' }, at)
    })
  })
}

describe('Ctrl+S', () => {
  // The reason this is taken at all. Left alone, a browser answers it with a dialog that
  // saves the page as HTML, which is worse than doing nothing.
  it('does not let the browser answer it', async () => {
    const user = userEvent.setup({ document })
    setup()
    let defaultPrevented: boolean | undefined
    const watch = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 's') defaultPrevented = e.defaultPrevented
    }
    document.addEventListener('keydown', watch)

    await user.keyboard('{Control>}s{/Control}')

    document.removeEventListener('keydown', watch)
    expect(defaultPrevented).toBe(true)
  })

  it('writes what was waiting to be written', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    changeSomething(gradebook)
    expect(gradebook.getState().saveStatus.kind).toBe('dirty')

    await user.keyboard('{Control>}s{/Control}')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
  })

  it('answers Cmd+S too, for a teacher on a Mac', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    changeSomething(gradebook)

    await user.keyboard('{Meta>}s{/Meta}')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
  })

  // Unlike Ctrl+Z, no text box has its own meaning for this, and a teacher half way
  // through typing means it exactly as much as one who has finished.
  it('answers while the caret is in a text box', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    changeSomething(gradebook)
    // A box of its own rather than one of Setup's, so this stays about where the caret is
    // and not about which fields that screen happens to have today.
    const box = document.createElement('input')
    document.body.append(box)
    box.focus()

    await user.keyboard('{Control>}s{/Control}')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
    box.remove()
  })

  it('leaves other shortcuts alone', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    changeSomething(gradebook)

    // Ctrl+Shift+S is a different shortcut and not this one.
    await user.keyboard('{Control>}{Shift>}s{/Shift}{/Control}')

    expect(gradebook.getState().saveStatus.kind).toBe('dirty')
  })
})

describe('the floppy disk in the top bar', () => {
  it('is named for both the things it does', () => {
    setup()

    expect(screen.getByRole('button', { name: 'Save and back up' })).toBeInTheDocument()
  })

  // Two things under one symbol, because a teacher reaching for a floppy disk means both.
  // The save goes first, so the backup is taken of a gradebook that has just been written
  // rather than one that was about to be.
  it('saves and then takes a backup', async () => {
    const user = userEvent.setup()
    const stores = setup()
    const takeOneNow = vi.spyOn(stores.earlierCopies.getState(), 'takeOneNow')
    changeSomething(stores.gradebook)

    await user.click(screen.getByRole('button', { name: 'Save and back up' }))

    expect(stores.gradebook.getState().saveStatus.kind).toBe('saved')
    expect(takeOneNow).toHaveBeenCalled()
  })
})

describe('the saved line in the top bar', () => {
  it('says the gradebook is saved once it is', async () => {
    vi.useFakeTimers()
    try {
      const { gradebook } = setup()
      await act(async () => {
        await gradebook.getState().flush()
      })

      expect(screen.getByText('Saved')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  // Faded rather than removed: taking it out would shuffle every button beside it sideways
  // a few seconds after each save, and the tour points at this spot.
  it('fades away after a few seconds, without leaving the bar', async () => {
    vi.useFakeTimers()
    try {
      const { gradebook } = setup()
      await act(async () => {
        await gradebook.getState().flush()
      })
      const line = screen.getByText('Saved')
      expect(line.className).toContain('opacity-100')

      act(() => {
        vi.advanceTimersByTime(4000)
      })

      expect(screen.getByText('Saved')).toBeInTheDocument()
      expect(screen.getByText('Saved').className).toContain('opacity-0')
    } finally {
      vi.useRealTimers()
    }
  })

  // The reassurance is the whole point, and this is the case it was missing.
  //
  // A gradebook that is already saved has nothing to write, so flush returns at once, the
  // top bar had no reason to redraw, and a teacher pressing Ctrl+S on a resting gradebook
  // got no answer at all -- the state they are most likely to be in when they press it.
  it('says Saved again when Ctrl+S is pressed with nothing to write', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    await act(async () => {
      await gradebook.getState().flush()
    })
    expect(gradebook.getState().saveStatus.kind).toBe('saved')
    const before = gradebook.getState().lastSavedAt

    // tests/setup.ts pins the clock, and a pinned clock does not advance between two saves,
    // so the second save is given a later moment to stamp. A save that kept the old stamp
    // would leave lastSavedAt at `before` whatever the clock reads.
    vi.setSystemTime(new Date(Date.now() + 1_000))
    await user.keyboard('{Control>}s{/Control}')

    // The moment moves, which is what puts the line back up unfaded.
    expect(gradebook.getState().lastSavedAt).not.toBe(before)
    expect(screen.getByText('Saved').className).toContain('opacity-100')
  })

  // The other three states are either asking the teacher for something or telling them to
  // wait, and both have to stay put until they stop being true.
  it('does not fade a gradebook that is not saved', () => {
    vi.useFakeTimers()
    try {
      const { gradebook } = setup()
      changeSomething(gradebook)

      act(() => {
        vi.advanceTimersByTime(4000)
      })

      expect(screen.getByText('Unsaved changes').className).toContain('opacity-100')
    } finally {
      vi.useRealTimers()
    }
  })
})

// What "Saved" is taken to mean, against what it was actually reporting.
//
// The word appears the moment the working copy is written, and it has to: a copy in Drive
// is a network round trip, and holding the toast behind one made a teacher press the key
// and watch nothing happen. But a teacher reads "Saved" as the afternoon being safe, and
// most of what makes that true is the copy that is not on this computer. So the word comes
// at once and the same line is rewritten when the rest has gone.
describe('Ctrl+S and the copies kept elsewhere', () => {
  // Sonner keeps its toasts in a module-level store, which outlives the tree each test
  // renders. Without this the sentence from the test above is still queued when the next
  // one looks, and a test asserting that it is absent fails on a leftover rather than on
  // anything the app did.
  beforeEach(() => {
    act(() => {
      toast.dismiss()
    })
  })

  // Rendered with the Toaster, which the ordinary setup above leaves out. Without it
  // nothing here would be on screen at all, and every expectation that a sentence is
  // absent would pass for the wrong reason.
  async function setupWith(keepingACopy: boolean) {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    prefs.getState().setView('setup')
    const stores: AppStores = {
      gradebook,
      destinations: keepingACopy
        ? await testDestinationsWithAPlace(gradebook, { kept: true })
        : testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs,
    }
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <Shell embedded={false} />
            <Toaster />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return stores
  }

  it('says the other copies are up to date once they are', async () => {
    const user = userEvent.setup({ document })
    const { gradebook } = await setupWith(true)
    changeSomething(gradebook)

    await user.keyboard('{Control>}s{/Control}')

    expect(await screen.findByText(/Other copies are up to date/)).toBeInTheDocument()
  })

  it('says nothing about other copies when none are kept', async () => {
    // A teacher carrying on in a browser with no file. There is nothing for the second
    // word to report, and naming copies that do not exist would be worse than silence.
    const user = userEvent.setup({ document })
    const { gradebook } = await setupWith(false)
    changeSomething(gradebook)

    await user.keyboard('{Control>}s{/Control}')

    // Found inside the toast rather than in the top bar, which says "Saved" of its own
    // accord: matching that would pass whatever the toast did.
    const toasts = await screen.findAllByText('Saved')
    expect(toasts.some((node) => node.closest('[data-sonner-toast]') !== null)).toBe(true)
    expect(screen.queryByText(/Other copies are up to date/)).not.toBeInTheDocument()
  })
})

// A write that failed is the one answer Ctrl+S must not dress up. The top bar says
// "Could not save" on its own, so a toast saying "Saved" beside it has the app
// contradicting itself -- and the toast is the thing the teacher pressed the key to get.
describe('Ctrl+S when the working copy cannot be written', () => {
  function setupFailing() {
    const repository: GradebookRepository = {
      load: () => okAsync(null),
      save: () => errAsync(new PersistenceError('unavailable', 'No room left')),
      clear: () => okAsync(undefined),
    }
    const gradebook = createGradebookStore({ repository })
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
            <Shell embedded={false} />
            <Toaster />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return stores
  }

  it('says it could not save, rather than Saved', async () => {
    const user = userEvent.setup({ document })
    const { gradebook } = setupFailing()
    changeSomething(gradebook)

    await user.keyboard('{Control>}s{/Control}')

    expect(gradebook.getState().saveStatus.kind).toBe('failed')
    expect(await screen.findByText(/Could not save on this computer/)).toBeInTheDocument()
  })
})
