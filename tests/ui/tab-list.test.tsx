import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { Gradebook, HideableTab, Section } from '@/domain/schema'
import { shownTabs } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { Shell } from '@/ui/shell/shell'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The list under Setup > Class: every tab the class could have, with a switch and a grip.
// It is the only place a teacher can say which tabs their bar holds and in what order, so
// the tests here are about both halves and about the bar actually following.

function setUp(tabs: Partial<Record<HideableTab, boolean>> = {}) {
  const b = new GradebookBuilder('tl', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  b.enroll(section, [b.student('Ana', 'Lee')])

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
          <Shell />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, prefs }
}

function sectionNow(gradebook: { getState: () => { gradebook: Gradebook | null } }): Section {
  const gb = gradebook.getState().gradebook
  const section = gb === null ? undefined : Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('no class')
  return section
}

// The list lives on the Class panel, which is where Setup opens.
async function openTheList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Setup' }))
  await screen.findByRole('heading', { name: 'Tabs' })
}

// The bar itself, read off the strip rather than out of the document, so these say what
// the teacher sees.
const barLabels: readonly (string | null)[] = [
  'Setup',
  'Grades',
  'Benchmarks',
  'Behaviors',
  'Contacts',
  'Calendar',
  'Lists',
  'Data',
  'Reports',
]

const barNames = () =>
  screen
    .getAllByRole('button')
    .map((b) => b.textContent)
    .filter((name) => barLabels.includes(name))

describe('the list of tabs', () => {
  it('has every tab in it, switched off ones included', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    // Behaviors is off for this class and still has a row, which is the whole point: the
    // block of switches this replaced could only be reached for the five it knew about.
    for (const tab of ['Setup', 'Grades', 'Benchmarks', 'Behaviors', 'Lists', 'Data', 'Reports'])
      expect(
        screen.getByRole('button', {
          name: `Move ${tab}. Drag it, or press the up and down arrows.`,
        }),
      ).toBeInTheDocument()
  })

  it('switches a tab on, and the bar draws it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)
    expect(barNames()).not.toContain('Contacts')

    await user.click(screen.getByRole('switch', { name: 'Contacts' }))
    expect(shownTabs(sectionNow(gradebook))).toContain('contacts')
    expect(barNames()).toContain('Contacts')
  })

  it('switches a tab off, and takes its Setup row with it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp({ behaviors: true })
    await openTheList(user)
    expect(screen.getAllByRole('button', { name: 'Behaviors' })).toHaveLength(2)

    await user.click(screen.getByRole('switch', { name: 'Behaviors' }))
    expect(shownTabs(sectionNow(gradebook))).not.toContain('behaviors')
    expect(screen.queryByRole('button', { name: 'Behaviors' })).not.toBeInTheDocument()
  })

  it('rearranges the bar from the keyboard', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)
    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup', 'grid', 'trends', 'reportCards'])

    // The list holds all nine rows, so an arrow steps past the switched-off ones too --
    // which is what a teacher sees themselves, and why the bar moves less than the list.
    // Reports starts last of nine; seven steps put it above Grades.
    const grip = screen.getByRole('button', {
      name: 'Move Reports. Drag it, or press the up and down arrows.',
    })
    grip.focus()
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup', 'grid', 'reportCards', 'trends'])

    for (let i = 0; i < 5; i += 1) await user.keyboard('{ArrowUp}')
    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup', 'reportCards', 'grid', 'trends'])
    expect(barNames()).toEqual(['Setup', 'Reports', 'Grades', 'Data'])
  })

  it('keeps where a switched-off tab was put, and shows it there when it comes back', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)

    // Lists is off. Move it to the top of the list anyway.
    const grip = screen.getByRole('button', {
      name: 'Move Lists. Drag it, or press the up and down arrows.',
    })
    grip.focus()
    for (let i = 0; i < 6; i += 1) await user.keyboard('{ArrowUp}')
    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup', 'grid', 'trends', 'reportCards'])

    await user.click(screen.getByRole('switch', { name: 'Lists' }))
    expect(shownTabs(sectionNow(gradebook))[0]).toBe('lists')
  })

  it('leaves Setup alone in the bar when every other tab is switched off', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)

    for (const tab of ['Grades', 'Data', 'Reports'])
      await user.click(screen.getByRole('switch', { name: tab }))

    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup'])
    expect(barNames()).toEqual(['Setup'])
    // And the teacher is left on Setup, looking at the list they just used.
    expect(screen.getByRole('heading', { name: 'Tabs' })).toBeInTheDocument()
  })
})

// Where the tab will land, while it is still being carried.
//
// The tint the other lists use marks the row under the pointer, which does not answer
// where the tab goes: dropping on a row puts it *at* that row, so the same hovered row
// means above it coming down and below it going up. On a list with no dividers the tint
// is also all but invisible.
describe('the drop indicator', () => {
  // Enough of a DataTransfer for the handler, which sets effectAllowed and one value.
  const carrying = () => ({
    dataTransfer: { effectAllowed: '', setData: () => undefined, getData: () => '' },
  })

  const rowFor = (name: string): HTMLElement => {
    const row = screen.getByRole('button', {
      name: `Move ${name}. Drag it, or press the up and down arrows.`,
    }).parentElement
    if (row === null) throw new Error(`the ${name} grip is in no row`)
    return row
  }

  it('is nowhere until something is picked up', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)
    expect(document.querySelector('[data-drop-line]')).toBeNull()
  })

  it('draws below the hovered row when a tab is carried down the list', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    fireEvent.dragStart(screen.getByRole('button', { name: /^Move Setup\./ }), carrying())
    fireEvent.dragOver(rowFor('Benchmarks'), carrying())

    const drawn = document.querySelector('[data-drop-line]')
    expect(drawn?.getAttribute('data-drop-line')).toBe('below')
    expect(rowFor('Benchmarks').contains(drawn)).toBe(true)
  })

  it('draws above the hovered row when a tab is carried up the list', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    fireEvent.dragStart(screen.getByRole('button', { name: /^Move Reports\./ }), carrying())
    fireEvent.dragOver(rowFor('Benchmarks'), carrying())

    const drawn = document.querySelector('[data-drop-line]')
    expect(drawn?.getAttribute('data-drop-line')).toBe('above')
  })

  it('draws nothing over the row being carried itself', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    fireEvent.dragStart(screen.getByRole('button', { name: /^Move Grades\./ }), carrying())
    fireEvent.dragOver(rowFor('Grades'), carrying())
    expect(document.querySelector('[data-drop-line]')).toBeNull()
  })

  // The drag itself, end to end. Until this there was no test in the repo driving HTML5
  // drag on any of the reordering lists; the arrow keys were the only path covered.
  it('drops the tab where the line said it would go, and clears the line', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)

    const grip = screen.getByRole('button', { name: /^Move Reports\./ })
    fireEvent.dragStart(grip, carrying())
    const target = rowFor('Grades')
    fireEvent.dragOver(target, carrying())
    expect(document.querySelector('[data-drop-line]')?.getAttribute('data-drop-line')).toBe('above')
    fireEvent.drop(target, carrying())

    expect(shownTabs(sectionNow(gradebook))).toEqual(['setup', 'reportCards', 'grid', 'trends'])
    expect(document.querySelector('[data-drop-line]')).toBeNull()
  })
})

// Setup is the one row that cannot be switched off: a class with no Setup tab has nowhere
// to turn anything back on. Said on the row rather than on a switched-off switch, which
// reports no hover and so could only explain itself in a title nobody reaches.
describe('the Setup row', () => {
  it('has no switch, and says why on the screen', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    expect(screen.queryByRole('switch', { name: 'Setup' })).not.toBeInTheDocument()
    expect(screen.getByText('Always on.')).toBeInTheDocument()
  })

  it('carries no title attribute, which a keyboard would never reach', async () => {
    const user = userEvent.setup()
    setUp()
    await openTheList(user)

    const row = screen.getByText('Always on.').closest('div')
    expect(row).not.toBeNull()
    expect(row?.getAttribute('title')).toBeNull()
    // Counted rather than looped over: a loop over an empty list asserts nothing, which
    // is exactly what this test would do on the day somebody put a title back.
    expect(row?.querySelectorAll('[title]')).toHaveLength(0)
    // And the row really is the one with the grip in it, so the check has something to be
    // about.
    expect(row?.querySelector('[aria-label^="Move Setup"]')).not.toBeNull()
  })

  it('still moves', async () => {
    const user = userEvent.setup()
    const { gradebook } = setUp()
    await openTheList(user)

    const grip = screen.getByRole('button', {
      name: 'Move Setup. Drag it, or press the up and down arrows.',
    })
    grip.focus()
    await user.keyboard('{ArrowDown}')

    expect(shownTabs(sectionNow(gradebook))).toEqual(['grid', 'setup', 'trends', 'reportCards'])
  })
})
