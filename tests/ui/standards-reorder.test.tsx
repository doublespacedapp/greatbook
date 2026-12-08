import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { StandardsPanel } from '@/ui/setup/standards-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Standards sit in a tree, so moving one is the one reordering in the app that has to
// answer where a row may land: among its own siblings, and nowhere else. The panel gets
// that from one useReorder per level, and these tests are about that rule holding from
// both the mouse and the keyboard.

function setup() {
  const b = new GradebookBuilder('std', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2)
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  b.enroll(section, [b.student('Ana', 'Lee')])
  const math = b.subject('Math', '#2563eb')
  b.standard(math, 'M.1', 'Counting')
  b.standard(math, 'M.2', 'Adding')
  const group = b.standard(math, 'M.G', 'Geometry')
  b.standard(math, 'M.G.1', 'Shapes', group)
  b.standard(math, 'M.G.2', 'Angles', group)

  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(b.build())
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
          <StandardsPanel />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook }
}

// The subject's standards, in the order the panel and the grid would read them.
function codesInOrder(gradebook: { getState: () => { gradebook: Gradebook | null } }): string[] {
  const gb = gradebook.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  return Object.values(gb.standards)
    .sort((a, c) => a.sortOrder - c.sortOrder)
    .map((s) => s.code ?? s.label)
}

const gripFor = (code: string): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^Move ${code.replace(/\./g, '\\.')} `) })

const rowFor = (code: string): HTMLElement => {
  const row = gripFor(code).parentElement
  if (row === null) throw new Error(`the ${code} grip is in no row`)
  return row
}

// Enough of a DataTransfer for the handlers, which set effectAllowed and one value.
const carrying = () => ({
  dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
})

describe('moving a standard', () => {
  it('drops it where it was carried, among its own siblings', () => {
    const { gradebook } = setup()
    expect(codesInOrder(gradebook)).toEqual(['M.1', 'M.2', 'M.G', 'M.G.1', 'M.G.2'])

    fireEvent.dragStart(gripFor('M.1'), carrying())
    fireEvent.dragOver(rowFor('M.2'), carrying())
    fireEvent.drop(rowFor('M.2'), carrying())

    // The group keeps its children, which is what the walk over the tree is for.
    expect(codesInOrder(gradebook)).toEqual(['M.2', 'M.1', 'M.G', 'M.G.1', 'M.G.2'])
  })

  it('moves under the group without disturbing the level above', () => {
    const { gradebook } = setup()

    fireEvent.dragStart(gripFor('M.G.2'), carrying())
    fireEvent.dragOver(rowFor('M.G.1'), carrying())
    fireEvent.drop(rowFor('M.G.1'), carrying())

    expect(codesInOrder(gradebook)).toEqual(['M.1', 'M.2', 'M.G', 'M.G.2', 'M.G.1'])
  })

  it('moves from the keyboard, which the tree had no way to do before', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()

    gripFor('M.G.1').focus()
    await user.keyboard('{ArrowDown}')

    expect(codesInOrder(gradebook)).toEqual(['M.1', 'M.2', 'M.G', 'M.G.2', 'M.G.1'])
  })

  // A row list asks the reorder hook for no axis and must keep getting the vertical one.
  // Without this, a change to that default would take the keyboard path away from every
  // reorderable row in Setup at once and nothing else would notice.
  it('still answers to the up and down arrows, and says so on the grip', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()

    gripFor('M.2').focus()
    await user.keyboard('{ArrowUp}')
    expect(codesInOrder(gradebook)).toEqual(['M.2', 'M.1', 'M.G', 'M.G.1', 'M.G.2'])

    await user.keyboard('{ArrowDown}')
    expect(codesInOrder(gradebook)).toEqual(['M.1', 'M.2', 'M.G', 'M.G.1', 'M.G.2'])

    expect(gripFor('M.2').getAttribute('aria-label')).toContain('up and down')
  })

  it('offers no landing on a row at another level, and changes nothing if one is tried', () => {
    const { gradebook } = setup()

    fireEvent.dragStart(gripFor('M.1'), carrying())
    fireEvent.dragOver(rowFor('M.G.1'), carrying())
    expect(rowFor('M.G.1').hasAttribute('data-over')).toBe(false)
    fireEvent.drop(rowFor('M.G.1'), carrying())

    expect(codesInOrder(gradebook)).toEqual(['M.1', 'M.2', 'M.G', 'M.G.1', 'M.G.2'])
  })

  it('marks the row being hovered while a sibling is in the air', () => {
    setup()

    fireEvent.dragStart(gripFor('M.1'), carrying())
    fireEvent.dragOver(rowFor('M.2'), carrying())
    expect(rowFor('M.2').hasAttribute('data-over')).toBe(true)

    fireEvent.dragEnd(gripFor('M.1'))
    expect(rowFor('M.2').hasAttribute('data-over')).toBe(false)
  })

  // WebKit starts no drag from a form control, so a grip that is a <button> is dead on
  // macOS while working everywhere else. The role is what keeps it a button to the
  // keyboard and to a screen reader; the element must not be one.
  it('hangs the drag on something WebKit will actually drag', () => {
    setup()
    const grip = gripFor('M.1')
    expect(grip.tagName).toBe('SPAN')
    expect(grip.getAttribute('draggable')).toBe('true')
    expect(grip.tabIndex).toBe(0)
  })
})

// There is one kind of thing in the tree. Any standard can hold others, and a standard
// needs only a name.
describe('adding a standard', () => {
  const standardsOf = (gradebook: { getState: () => { gradebook: Gradebook | null } }) => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    return Object.values(gb.standards)
  }

  it('offers to add under every standard, not only the ones that already hold some', () => {
    setup()
    for (const code of ['M.1', 'M.2', 'M.G', 'M.G.1', 'M.G.2'])
      expect(
        screen.getByRole('button', { name: `Add a standard under ${code}` }),
      ).toBeInTheDocument()
  })

  it('has no choice between a standard and a group', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Edit M.G' }))

    expect(screen.getByRole('heading', { name: 'Edit standard' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { hidden: true })).toBeNull()
    expect(screen.queryByText('Group')).toBeNull()
  })

  it('saves one with a name and no code, under a standard that held nothing', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup()
    await user.click(screen.getByRole('button', { name: 'Add a standard under M.1' }))

    const add = within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' })
    expect(add).toBeDisabled()
    await user.type(screen.getByLabelText('Name'), 'Counts by tens')
    expect(add).toBeEnabled()
    await user.click(add)

    const made = standardsOf(gradebook).find((s) => s.label === 'Counts by tens')
    const parent = standardsOf(gradebook).find((s) => s.code === 'M.1')
    expect(made).toBeDefined()
    expect(made).not.toHaveProperty('code')
    expect(made?.parentStandardId).toBe(parent?.id)
    // Known by its name wherever a code would have stood alone.
    expect(screen.getByRole('button', { name: 'Edit Counts by tens' })).toBeInTheDocument()
  })
})
