import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ListsView } from '@/ui/lists/lists-view'
import { ListsPanel } from '@/ui/setup/lists-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Moving a column from the tab a teacher is already on, rather than from Setup.
//
// The gesture is the one every reorderable row uses, turned sideways. What only a rendered
// grid can answer is whether it survives the company it keeps here: the header sits inside
// a scroller that steers a cell ring with the same arrow keys, and the heading is already
// a button that opens the editor.

function setup(what: 'tab' | 'setup') {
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
  const view = render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>{what === 'tab' ? <ListsView /> : <ListsPanel />}</TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, stores, view }
}

// The class's columns in the order both the tab and Setup read them.
function columnsInOrder(gradebook: { getState: () => { gradebook: Gradebook | null } }): string[] {
  const gb = gradebook.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  const room = Object.values(gb.sections).find((s) =>
    Object.values(gb.lists).some((l) => l.sectionId === s.id),
  )
  if (room === undefined) throw new Error('no class with lists')
  return Object.values(gb.lists)
    .filter((l) => l.sectionId === room.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((l) => l.name)
}

const gripFor = (name: string): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^Move ${name}\\.`) })

// The header cell the grip belongs to, which is the drop target.
const headerFor = (name: string): HTMLElement => {
  const cell = gripFor(name).closest<HTMLElement>('[role="columnheader"]')
  if (cell === null) throw new Error(`the ${name} grip is in no header`)
  return cell
}

// Enough of a DataTransfer for the handlers, which set effectAllowed and one value.
const carrying = () => ({
  dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
})

describe('moving a list column from the tab', () => {
  it('drops it where it was carried', () => {
    const { gradebook } = setup('tab')
    expect(columnsInOrder(gradebook)).toEqual([
      'Table group',
      'Permission slip',
      'Star student turns',
      'Reading buddy',
    ])

    fireEvent.dragStart(gripFor('Table group'), carrying())
    fireEvent.dragOver(headerFor('Permission slip'), carrying())
    fireEvent.drop(headerFor('Permission slip'), carrying())

    expect(columnsInOrder(gradebook)).toEqual([
      'Permission slip',
      'Table group',
      'Star student turns',
      'Reading buddy',
    ])
  })

  it('marks the side the column would land on, not just that something is over it', () => {
    setup('tab')

    // Carried rightwards: it lands after the heading it is over.
    fireEvent.dragStart(gripFor('Table group'), carrying())
    fireEvent.dragOver(headerFor('Star student turns'), carrying())
    expect(headerFor('Star student turns').getAttribute('data-over')).toBe('after')
    fireEvent.dragEnd(gripFor('Table group'))

    // And leftwards, before it.
    fireEvent.dragStart(gripFor('Reading buddy'), carrying())
    fireEvent.dragOver(headerFor('Permission slip'), carrying())
    expect(headerFor('Permission slip').getAttribute('data-over')).toBe('before')
  })

  it('moves with the left and right arrows, and stops at the ends', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    gripFor('Permission slip').focus()
    await user.keyboard('{ArrowLeft}')
    expect(columnsInOrder(gradebook)).toEqual([
      'Permission slip',
      'Table group',
      'Star student turns',
      'Reading buddy',
    ])

    // Already first, so there is nowhere further to go and nothing should shuffle.
    gripFor('Permission slip').focus()
    await user.keyboard('{ArrowLeft}')
    expect(columnsInOrder(gradebook)).toEqual([
      'Permission slip',
      'Table group',
      'Star student turns',
      'Reading buddy',
    ])

    gripFor('Permission slip').focus()
    await user.keyboard('{ArrowRight}')
    expect(columnsInOrder(gradebook)).toEqual([
      'Table group',
      'Permission slip',
      'Star student turns',
      'Reading buddy',
    ])
  })

  // The grip sits inside the scroller that moves the cell ring on every arrow key. Without
  // the guard, one press would move the column and drop the ring into the first cell at the
  // same time, which reads as the grid glitching rather than as anything a teacher did.
  it('leaves the cell ring alone while a column is being moved', async () => {
    const user = userEvent.setup()
    setup('tab')
    expect(document.querySelector('[data-focused]')).toBeNull()

    gripFor('Permission slip').focus()
    await user.keyboard('{ArrowLeft}')

    expect(document.querySelector('[data-focused]')).toBeNull()
  })

  // Two gestures in one header cell. Only the grip is draggable, so the heading stays the
  // plain button it was.
  it('still opens the editor when the heading itself is clicked', async () => {
    const user = userEvent.setup()
    setup('tab')

    const heading = within(headerFor('Table group'))
      .getAllByRole('button')
      .find((button) => button !== gripFor('Table group'))
    if (heading === undefined) throw new Error('the header has no heading button')
    await user.click(heading)

    // The editor arrives with the column's name in a box to change, which nothing on the
    // grid behind it has.
    const named = await screen.findAllByDisplayValue('Table group')
    expect(named.length).toBeGreaterThan(0)
  })

  // A search that leaves a hidden column between two shown ones. Moving a shown one must
  // not give it the hidden one's place: every column keeps a position of its own.
  it('moves a column on a narrowed grid without landing on a hidden one', async () => {
    const user = userEvent.setup()
    const { gradebook, stores } = setup('tab')
    // "ta" is in Table group and Star student turns, and in nothing about the other two.
    act(() => {
      stores.prefs.getState().setListFilters({ search: 'ta' })
    })
    expect(screen.queryByText(/Permission slip/)).not.toBeInTheDocument()

    gripFor('Star student turns').focus()
    await user.keyboard('{ArrowLeft}')

    expect(columnsInOrder(gradebook)).toEqual([
      'Star student turns',
      'Permission slip',
      'Table group',
      'Reading buddy',
    ])
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const places = Object.values(gb.lists).map((l) => `${l.sectionId}:${String(l.sortOrder)}`)
    expect(new Set(places).size).toBe(places.length)
  })

  it('names the keys that actually work', () => {
    setup('tab')
    expect(gripFor('Table group').getAttribute('aria-label')).toContain('left and right')
  })

  // The two screens write and read the same sortOrder, so neither keeps an order of its
  // own that could drift from the other.
  it('shows the new order in Setup as well', async () => {
    const user = userEvent.setup()
    const { view, stores, gradebook } = setup('tab')

    gripFor('Reading buddy').focus()
    await user.keyboard('{ArrowLeft}')
    expect(columnsInOrder(gradebook)).toEqual([
      'Table group',
      'Permission slip',
      'Reading buddy',
      'Star student turns',
    ])

    // The same stores, so this is the document the move just landed in.
    view.unmount()
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <ListsPanel />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )

    // The columns' own card, not the band of categories above it, which has grips too.
    const card = document.querySelector<HTMLElement>('[data-tour="setup-lists"]')
    if (card === null) throw new Error('the panel has no list of columns')
    const inPanel = within(card)
      .getAllByRole('button', { name: /^Move .+\./ })
      .map((grip) => /^Move (.+?)\./.exec(grip.getAttribute('aria-label') ?? '')?.[1])
    expect(inPanel).toEqual([
      'Table group',
      'Permission slip',
      'Reading buddy',
      'Star student turns',
    ])
    // And down there it is a row again, with the keys a row answers to.
    expect(gripFor('Reading buddy').getAttribute('aria-label')).toContain('up and down')
  })
})
