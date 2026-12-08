import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { HideableTab } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { Shell } from '@/ui/shell/shell'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The Setup rail: Class at the top with the parts of a class itself nested under it, and
// below the group one row per tab whose vocabulary has to be set up somewhere -- in the
// order the bar above draws those tabs.

const classRows = ['Students', 'Subjects', 'Grading', 'Categories', 'Standards']

function setUp(tabs: Partial<Record<HideableTab, boolean>> = {}) {
  const b = new GradebookBuilder('rail', '2026-27', 'oneClassManySubjects')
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
  return { gradebook, prefs, sectionId: section.id }
}

// By its tour name rather than its role: the tab strip is a nav too, and half the rows
// here share a name with a tab up there.
const rail = (): HTMLElement => {
  const nav = document.querySelector<HTMLElement>('[data-tour="setup-rail"]')
  if (nav === null) throw new Error('the Setup rail is not on screen')
  return nav
}

// Every row the rail draws, in the order it draws them. The tour's help button is at the
// bottom of the same nav and is not a row.
const rows = () =>
  within(rail())
    .getAllByRole('button')
    .map((b) => b.textContent.trim())
    .filter((name) => name !== '')

async function openSetup(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Setup' }))
  await screen.findByText('Class name')
}

describe('the Class group', () => {
  // The name has to stay exactly "Class". Two screenshot scripts and every test here find
  // rows by the name they say, and a chevron that spoke would rename this one.
  it('is the first row, named Class and nothing else', async () => {
    const user = userEvent.setup()
    setUp()
    await openSetup(user)

    expect(rows()[0]).toBe('Class')
    expect(within(rail()).getByRole('button', { name: 'Class' })).toBeInTheDocument()
  })

  // The group has no chevron and never closes. The indent is what says the five belong
  // to the class; a control whose only job is to hide six rows of a ten-row rail would
  // leave a teacher who pressed it once hunting for Standards all year.
  it('shows the parts of the class whichever row is open', async () => {
    const user = userEvent.setup()
    setUp({ behaviors: true })
    await openSetup(user)
    for (const row of classRows)
      expect(within(rail()).getByRole('button', { name: row })).toBeInTheDocument()

    // Still there from a row inside the group, and from one below it.
    await user.click(within(rail()).getByRole('button', { name: 'Standards' }))
    for (const row of classRows)
      expect(within(rail()).getByRole('button', { name: row })).toBeInTheDocument()

    await user.click(within(rail()).getByRole('button', { name: 'Behaviors' }))
    for (const row of classRows)
      expect(within(rail()).getByRole('button', { name: row })).toBeInTheDocument()
  })

  it('has nothing to expand, so it says nothing about being expanded', async () => {
    const user = userEvent.setup()
    setUp()
    await openSetup(user)
    expect(within(rail()).getByRole('button', { name: 'Class' })).not.toHaveAttribute(
      'aria-expanded',
    )
  })

  // Indent alone carries the hierarchy, so it has to actually be there.
  it('indents the parts of the class and nothing else', async () => {
    const user = userEvent.setup()
    setUp({ behaviors: true })
    await openSetup(user)

    for (const row of classRows)
      expect(within(rail()).getByRole('button', { name: row }).className).toContain('pl-6')
    for (const row of ['Class', 'Behaviors'])
      expect(within(rail()).getByRole('button', { name: row }).className).not.toContain('pl-6')
  })

  // The rail used to forget the row it was on every time the teacher left the tab.
  it('remembers the row that was open', async () => {
    const user = userEvent.setup()
    setUp()
    await openSetup(user)

    await user.click(within(rail()).getByRole('button', { name: 'Subjects' }))
    await user.click(screen.getByRole('button', { name: 'Grades' }))
    await user.click(screen.getByRole('button', { name: 'Setup' }))

    await within(rail()).findByRole('button', { name: 'Subjects' })
    expect(within(rail()).getByRole('button', { name: 'Subjects' })).toHaveClass('font-semibold')
  })
})

describe('the rows below the group', () => {
  it('are drawn only for the tabs the class has', async () => {
    const user = userEvent.setup()
    setUp({ behaviors: true })
    await openSetup(user)

    expect(rows()).toContain('Behaviors')
    expect(rows()).not.toContain('Contacts')
    expect(rows()).not.toContain('Lists')
  })

  // Two orders for one class is one too many to hold in your head.
  it('read in the order the bar above them draws those tabs', async () => {
    const user = userEvent.setup()
    const { gradebook, sectionId } = setUp({ behaviors: true, contacts: true, lists: true })
    await openSetup(user)
    expect(rows().slice(-3)).toEqual(['Behaviors', 'Contacts', 'Lists'])

    gradebook.getState().commit((d, at) => {
      actions.reorderTabs(d, sectionId, ['setup', 'lists', 'contacts', 'behaviors'], at)
    })
    await within(rail()).findByRole('button', { name: 'Lists' })
    expect(rows().slice(-3)).toEqual(['Lists', 'Contacts', 'Behaviors'])
  })

  it('falls back to Class when the open row’s tab is switched off', async () => {
    const user = userEvent.setup()
    const { gradebook, sectionId } = setUp({ contacts: true })
    await openSetup(user)
    await user.click(within(rail()).getByRole('button', { name: 'Contacts' }))
    expect(within(rail()).getByRole('button', { name: 'Contacts' })).toHaveClass('font-semibold')

    gradebook.getState().commit((d, at) => {
      actions.setTabShown(d, sectionId, 'contacts', false, at)
    })

    // The row it was on is gone, so the rail lands on Class rather than on nothing with
    // a blank page beside it.
    await within(rail()).findByRole('button', { name: 'Class' })
    expect(within(rail()).queryByRole('button', { name: 'Contacts' })).not.toBeInTheDocument()
    expect(within(rail()).getByRole('button', { name: 'Class' })).toHaveClass('font-semibold')
  })
})

// The bar of things done to a whole class, which belongs on the Class tab.
//
// It stood over all ten panels for a while, so that Duplicate was reachable from the
// standards tree. What that bought was four buttons about the whole class above a panel
// about its categories -- and Add class, the one a stray press costs most, above every
// panel a teacher spends time in.
describe('the class bar', () => {
  const barButtons = ['Duplicate', 'Export template', 'Import template', 'Add class']

  it('is on the Class tab', async () => {
    const user = userEvent.setup()
    setUp()
    await openSetup(user)

    for (const name of barButtons) expect(screen.getByRole('button', { name })).toBeInTheDocument()
  })

  it('is on no other tab', async () => {
    const user = userEvent.setup()
    setUp()
    await openSetup(user)
    await user.click(within(rail()).getByRole('button', { name: 'Standards' }))

    for (const name of barButtons) expect(screen.queryByRole('button', { name })).toBeNull()
  })
})
