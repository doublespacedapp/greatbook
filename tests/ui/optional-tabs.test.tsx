import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { Gradebook, HideableTab, Section } from '@/domain/schema'
import { applyTabOrder } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TourProvider } from '@/ui/tour/tour-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { tabsFor, viewFor } from '@/ui/shell/tabs'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function build(tabs: Partial<Record<HideableTab, boolean>>) {
  const b = new GradebookBuilder('opt', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const ana = b.student('Ana', 'Lee')
  b.enroll(section, [ana])
  return b.build()
}

function setup(tabs: Partial<Record<HideableTab, boolean>>) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(build(tabs))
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
  return { prefs }
}

const tabNames = () => screen.getAllByRole('button').map((b) => b.textContent)

function sectionOf(gb: Gradebook): Section {
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('no class')
  return section
}

// The registry exists so the bar and the shell cannot disagree about which tabs a class
// has. The failure it replaces was silent in a specific way -- a tab drawn in the bar that
// drops the teacher back on Grades when clicked -- so these check both halves together.
describe('the tabs a class has', () => {
  it('leaves an optional tab out of the bar when the class has not turned it on', () => {
    setup({})
    expect(tabNames()).toContain('Grades')
    expect(tabNames()).not.toContain('Contacts')
    expect(tabNames()).not.toContain('Behaviors')
    expect(tabNames()).not.toContain('Benchmarks')
  })

  it('draws it once the class turns it on, and opens it', async () => {
    const user = userEvent.setup()
    setup({ contacts: true })
    expect(tabNames()).toContain('Contacts')

    await user.click(screen.getByRole('button', { name: 'Contacts' }))
    // Every tab drawn in the bar has to actually open, which is the half that used to be
    // stated separately and could go out of step.
    expect(await screen.findByRole('group', { name: 'Show contacts as' })).toBeInTheDocument()
  })

  it('falls back when the remembered tab belongs to a class without it', () => {
    const { prefs } = setup({})
    prefs.getState().setView('contacts')
    expect(viewFor('contacts', sectionOf(build({}))).key).toBe('grid')
  })

  // Grades is where a teacher spends their days, so it stays the fallback wherever a
  // class has it -- even though the bar now opens on Setup. Only a class that has
  // switched Grades off falls somewhere else, and a class that has switched off
  // everything falls to Setup, which cannot be switched off.
  it('falls back to the first tab the class draws when it has no grades tab', () => {
    const gb = build({ grid: false, trends: false, reportCards: false, contacts: true })
    expect(viewFor('behaviors', sectionOf(gb)).key).toBe('setup')
  })

  it('leaves Setup alone in the bar when every other tab is switched off', () => {
    setup({ grid: false, trends: false, reportCards: false })
    expect(tabNames()).toContain('Setup')
    expect(tabNames()).not.toContain('Grades')
    expect(tabNames()).not.toContain('Data')
    expect(tabNames()).not.toContain('Reports')
  })

  it('agrees with itself: every tab in the bar resolves to itself', () => {
    const section = sectionOf(build({ benchmarks: true, behaviors: true, contacts: true }))
    for (const tab of tabsFor(section)) {
      expect(viewFor(tab.key, section).key).toBe(tab.key)
    }
  })

  it('draws the bar in the order the class put it in', () => {
    const gb = build({ contacts: true })
    const section = sectionOf(gb)
    const rearranged = {
      ...section,
      tabs: applyTabOrder(section.tabs, ['contacts', 'setup']),
    }
    expect(tabsFor(rearranged).map((t) => t.key)).toEqual([
      'contacts',
      'setup',
      'grid',
      'trends',
      'reportCards',
    ])
    // And each one still opens itself, which is the half that used to go out of step.
    for (const tab of tabsFor(rearranged)) {
      expect(viewFor(tab.key, rearranged).key).toBe(tab.key)
    }
  })
})

// Setting up the vocabulary of a tab a class does not have is a row in the way of the
// panels it does have, and the rail is what a teacher scans to find anything in Setup.
describe('the setup rail', () => {
  it('leaves out the panels for tabs the class has not turned on', async () => {
    const user = userEvent.setup()
    setup({})
    await user.click(screen.getByRole('button', { name: 'Setup' }))

    expect(await screen.findByRole('button', { name: 'Class' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Behaviors' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Contacts' })).not.toBeInTheDocument()
  })

  it('offers them once the class has', async () => {
    const user = userEvent.setup()
    setup({ behaviors: true, contacts: true })
    await user.click(screen.getByRole('button', { name: 'Setup' }))

    // Two of each name now: the tab in the bar, and the panel in the rail.
    expect((await screen.findAllByRole('button', { name: 'Contacts' })).length).toBe(2)
    expect(screen.getAllByRole('button', { name: 'Behaviors' })).toHaveLength(2)
  })
})
