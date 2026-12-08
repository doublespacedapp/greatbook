import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GridView } from '@/ui/grid/grid-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Moving a column of the grades grid, which is the same gesture the Lists tab and the
// trends table use. What only a rendered grid can answer is whether it survives the
// company it keeps: the header sits inside a scroller that steers a cell ring with the
// same arrow keys, and the title is already a button that opens the assignment.

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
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
        <TourProvider>
          <GridView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// The assignment columns as the grid draws them, left to right.
const drawn = (): string[] =>
  screen
    .getAllByRole('button', { name: /^Move .+\. Drag it/ })
    .map((grip) => /^Move (.+?)\. Drag it/.exec(grip.getAttribute('aria-label') ?? '')?.[1] ?? '')

const gripFor = (title: string): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^Move ${title}\\.`) })

const headerFor = (title: string): HTMLElement => {
  const cell = gripFor(title).closest('[role="columnheader"]')
  if (cell === null) throw new Error(`the ${title} grip is in no header`)
  return cell as HTMLElement
}

// Enough of a DataTransfer for the handlers, which set effectAllowed and one value.
const carrying = () => ({
  dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
})

describe('moving a column of the grades grid', () => {
  it('drops it where it was carried', () => {
    setup()
    const before = drawn()
    expect(before.length).toBeGreaterThan(1)
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two columns')

    fireEvent.dragStart(gripFor(first), carrying())
    fireEvent.dragOver(headerFor(second), carrying())
    fireEvent.drop(headerFor(second), carrying())

    expect(drawn()).toEqual([second, first, ...before.slice(2)])
  })

  it('moves with the left and right arrows, and stops at the ends', async () => {
    const user = userEvent.setup()
    setup()
    const before = drawn()
    const [first, second] = before
    if (first === undefined || second === undefined) throw new Error('two columns')

    gripFor(second).focus()
    await user.keyboard('{ArrowLeft}')
    expect(drawn()).toEqual([second, first, ...before.slice(2)])

    // Already first, so there is nowhere further to go.
    gripFor(second).focus()
    await user.keyboard('{ArrowLeft}')
    expect(drawn()).toEqual([second, first, ...before.slice(2)])

    gripFor(second).focus()
    await user.keyboard('{ArrowRight}')
    expect(drawn()).toEqual(before)
  })

  // The grip sits inside the scroller that moves the ring on every arrow key. Without the
  // guard, one press would move the column and move the ring at once, which reads as the
  // grid glitching rather than as anything a teacher did.
  it('leaves the cell ring alone while a column is being moved', async () => {
    const user = userEvent.setup()
    setup()
    const [first] = drawn()
    if (first === undefined) throw new Error('a column')
    expect(document.querySelector('[data-focused]')).toBeNull()

    gripFor(first).focus()
    await user.keyboard('{ArrowRight}')

    expect(document.querySelector('[data-focused]')).toBeNull()
  })

  // Two gestures in one header. Only the grip is draggable, so the title stays the plain
  // button it was.
  it('still opens the assignment when the title is pressed', async () => {
    const user = userEvent.setup()
    setup()
    const [first] = drawn()
    if (first === undefined) throw new Error('a column')

    const title = within(headerFor(first))
      .getAllByRole('button')
      .find((b) => !(b.getAttribute('aria-label') ?? '').startsWith('Move '))
    if (title === undefined) throw new Error('the header has no title button')
    await user.click(title)

    expect(await screen.findByDisplayValue(first)).toBeInTheDocument()
  })

  it('names the keys that actually work', () => {
    setup()
    const [first] = drawn()
    if (first === undefined) throw new Error('a column')
    expect(gripFor(first).getAttribute('aria-label')).toContain('left and right')
  })
})
