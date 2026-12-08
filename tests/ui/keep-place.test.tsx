import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { GradebookBuilder, buildElementaryGradebook } from '@/domain/fixtures'
import type { SectionId } from '@/domain/ids'
import type { Gradebook, HideableTab } from '@/domain/schema'
import { isTabOn } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { createBusyStore } from '@/store/busy-store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { Shell } from '@/ui/shell/shell'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// A teacher who leaves a tab finds it as they left it.
//
// What is tested here is the part a test without a layout can see: that the tab is kept
// rather than built again, and when it is let go. That a kept grid is still scrolled
// where it was is scripts/keep-place-walk.mjs, in a real browser.

function twoRooms(tabs: Partial<Record<HideableTab, boolean>>) {
  const b = new GradebookBuilder('keep', '2026-27', 'oneClassManySubjects')
  const room1 = b.section('Room 1', 2, { tabs })
  b.term(room1, 'Quarter 1', '2026-09-01', '2026-10-31')
  b.enroll(room1, [b.student('Ana', 'Lee')])
  const room2 = b.section('Room 2', 2, { tabs })
  b.term(room2, 'Quarter 1', '2026-09-01', '2026-10-31')
  b.enroll(room2, [b.student('Ben', 'Ortiz')])
  return { document: b.build(), room1: room1.id, room2: room2.id }
}

function open(document: Gradebook, sectionId: SectionId) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(document)
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  prefs.getState().setSection(sectionId)
  // The real one, so that what a tab holds and lets go of is what the app would see.
  const busy = createBusyStore()
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
    busy,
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
  return { gradebook, prefs, busy }
}

function setUp(tabs: Partial<Record<HideableTab, boolean>> = {}) {
  const { document, room1, room2 } = twoRooms(tabs)
  return { ...open(document, room1), room1, room2 }
}

// The box the shell draws a tab in, whether or not the tab is the one on the screen.
const kept = (tab: string) => document.querySelector<HTMLElement>(`[data-view="${tab}"]`)

// By its exact word, or by a pattern for a tab that may be carrying the mark, which is
// part of what the button says.
const tab = (name: string | RegExp) => {
  const bar = document.querySelector<HTMLElement>('[data-tour="tab-strip"]')
  if (bar === null) throw new Error('the tab bar is not on screen')
  return within(bar).getByRole('button', { name })
}

// Something only the Setup tab holds, and holds nowhere but in itself: a name half typed
// for a student not yet added.
async function typeAName(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(tab('Setup'))
  await screen.findByText('Class name')
  const rail = document.querySelector<HTMLElement>('[data-tour="setup-rail"]')
  if (rail === null) throw new Error('the Setup rail is not on screen')
  await user.click(within(rail).getByRole('button', { name: 'Students' }))
  await user.type(await screen.findByLabelText('New student first name'), name)
}

describe('leaving a tab and coming back', () => {
  it('finds what was half typed still there', async () => {
    const user = userEvent.setup()
    setUp()
    await typeAName(user, 'Zed')

    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })
    // Kept, and off the screen.
    expect(kept('setup')).not.toBeNull()
    expect(kept('setup')).not.toBeVisible()

    await user.click(tab(/^Setup/))
    expect(await screen.findByLabelText('New student first name')).toHaveValue('Zed')
  })

  it('finds it after a visit to Settings, which is not a tab', async () => {
    const user = userEvent.setup()
    const { prefs } = setUp()
    await typeAName(user, 'Zed')

    act(() => {
      prefs.getState().setView('settings')
    })
    await waitFor(() => {
      expect(kept('setup')).not.toBeVisible()
    })

    await user.click(tab(/^Setup/))
    expect(await screen.findByLabelText('New student first name')).toHaveValue('Zed')
  })
})

// A menu or a panel is drawn outside whatever opened it, which used to mean the end of the
// page. A kept tab is taken off the screen without leaving the page, so anything it opened
// has to be inside it to go with it -- otherwise a card from Grades sits over Setup.
describe('a popup opened from a tab', () => {
  it('is drawn inside that tab, so it leaves the screen with it', async () => {
    const user = userEvent.setup()
    setUp()
    const grades = kept('grid')
    if (grades === null) throw new Error('Grades is not on screen')

    await user.click(within(grades).getByRole('button', { name: /^Dates/ }))
    const choice = await screen.findByText('All dates')

    expect(grades).toContainElement(choice)
  })
})

// A name half typed is something open on Setup. While the teacher is elsewhere it waits,
// it is marked, and it does not keep another computer's work out.
describe('a tab left with something open on it', () => {
  const mark = () => tab(/^Setup/).querySelector('[data-unfinished]')

  it('is marked in the bar, and stops holding, until the teacher is back', async () => {
    const user = userEvent.setup()
    const { busy } = setUp()
    await typeAName(user, 'Zed')
    expect(busy.getState().busy()).toBe(true)
    expect(mark()).toBeNull()

    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(mark()).not.toBeNull()
    })
    expect(busy.getState().busy()).toBe(false)

    await user.click(tab(/^Setup/))
    await waitFor(() => {
      expect(mark()).toBeNull()
    })
    expect(busy.getState().busy()).toBe(true)
  })

  it('is not marked when nothing was open on it', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(tab('Setup'))
    await screen.findByText('Class name')

    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })

    expect(mark()).toBeNull()
  })

  it('is kept through a change that removes nothing', async () => {
    const user = userEvent.setup()
    const { gradebook, room1 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(tab('Grades'))

    act(() => {
      gradebook.getState().commit((d, at) => {
        actions.addStudents(d, room1, [{ firstName: 'Cy', lastName: 'Park' }], at)
      })
    })

    await user.click(tab(/^Setup/))
    expect(await screen.findByLabelText('New student first name')).toHaveValue('Zed')
  })

  // What was open may have been about the thing that went, or have chosen it in a form,
  // and a form saved in that state writes a name for nothing into the gradebook. So the
  // tab is built again, which is what every change of tab did before tabs were kept.
  it('is built again when something in the gradebook was removed', async () => {
    const user = userEvent.setup()
    const { gradebook, room2 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(tab('Grades'))

    act(() => {
      gradebook.getState().commit((d, at) => {
        actions.removeSection(d, room2, at)
      })
    })

    // The same part of Setup, which is a preference and not something the tab held, with
    // the box as a tab just opened has it.
    await user.click(tab(/^Setup/))
    expect(await screen.findByLabelText('New student first name')).toHaveValue('')
  })

  it('is asked about before the tab is switched off', async () => {
    const user = userEvent.setup()
    const { gradebook, room1 } = setUp({ behaviors: true })
    await user.click(tab('Behaviors'))
    await user.click(await screen.findByRole('button', { name: 'Record behavior' }))
    await user.click(tab('Setup'))
    await screen.findByText('Class name')

    await user.click(screen.getByRole('switch', { name: 'Behaviors' }))

    // Asked, and nothing done yet.
    expect(await screen.findByText('Something on Behaviors is still open')).toBeInTheDocument()
    expect(isTabOn(gradebook.getState().gradebook?.sections[room1], 'behaviors')).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Switch off' }))
    expect(isTabOn(gradebook.getState().gradebook?.sections[room1], 'behaviors')).toBe(false)
  })

  it('is asked about before a change of class', async () => {
    const user = userEvent.setup()
    const { prefs, room1, room2 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(tab(/^Setup/).querySelector('[data-unfinished]')).not.toBeNull()
    })

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /^Room 2/ }))

    // Asked, and still in the class they were in.
    expect(await screen.findByText('Something on Setup is still open')).toBeInTheDocument()
    expect(prefs.getState().sectionId).toBe(room1)

    await user.click(screen.getByRole('button', { name: 'Change class' }))
    expect(prefs.getState().sectionId).toBe(room2)
  })

  it('is taken back to, when that is the answer', async () => {
    const user = userEvent.setup()
    const { prefs, room1 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(tab(/^Setup/).querySelector('[data-unfinished]')).not.toBeNull()
    })

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /^Room 2/ }))
    await user.click(await screen.findByRole('button', { name: 'Go to Setup' }))

    expect(prefs.getState().sectionId).toBe(room1)
    expect(await screen.findByLabelText('New student first name')).toHaveValue('Zed')
  })

  it('is not asked about when the tab has nothing open on it', async () => {
    const user = userEvent.setup()
    const { gradebook, room1 } = setUp({ behaviors: true })
    await user.click(tab('Behaviors'))
    await screen.findByRole('button', { name: 'Record behavior' })
    await user.click(tab('Setup'))
    await screen.findByText('Class name')

    await user.click(screen.getByRole('switch', { name: 'Behaviors' }))

    expect(isTabOn(gradebook.getState().gradebook?.sections[room1], 'behaviors')).toBe(false)
  })
})

// The ring is a row and a column, and means a child and a piece of work only while the
// rows and columns stay where they were.
describe('the chosen cell on a tab the teacher comes back to', () => {
  const ring = () => kept('grid')?.querySelector('[data-focused]') ?? null

  async function chooseACell(user: ReturnType<typeof userEvent.setup>) {
    const document = buildElementaryGradebook()
    const section = Object.values(document.sections)[0]
    if (section === undefined) throw new Error('fixture changed')
    const stores = open(document, section.id)
    await user.click(tab('Grades'))
    const grades = kept('grid')
    if (grades === null) throw new Error('Grades is not on screen')
    const row = (await within(grades).findAllByRole('row'))[1]
    if (row === undefined) throw new Error('no row to choose from')
    const cell = within(row).getAllByRole('gridcell')[1]
    if (cell === undefined) throw new Error('no cell to choose')
    await user.click(cell)
    await waitFor(() => {
      expect(ring()).not.toBeNull()
    })
    return { ...stores, sectionId: section.id }
  }

  it('is still chosen when nothing changed while they were away', async () => {
    const user = userEvent.setup()
    await chooseACell(user)

    await user.click(tab('Setup'))
    await screen.findByText('Class name')
    await user.click(tab('Grades'))

    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })
    expect(ring()).not.toBeNull()
  })

  it('is let go of when the gradebook changed while they were away', async () => {
    const user = userEvent.setup()
    const { gradebook, sectionId } = await chooseACell(user)

    await user.click(tab('Setup'))
    await screen.findByText('Class name')
    act(() => {
      gradebook.getState().commit((d, at) => {
        actions.addStudents(d, sectionId, [{ firstName: 'Cy', lastName: 'Park' }], at)
      })
    })
    await user.click(tab('Grades'))

    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })
    expect(ring()).toBeNull()
  })
})

// The same promise one level down: the spreadsheet and the list of one tab, the rows of
// the Setup rail.
describe('looking at a tab another way and coming back', () => {
  const part = (name: string) => document.querySelector<HTMLElement>(`[data-part="${name}"]`)
  const rail = () => {
    const el = document.querySelector<HTMLElement>('[data-tour="setup-rail"]')
    if (el === null) throw new Error('the Setup rail is not on screen')
    return within(el)
  }
  // The switch on the layout that is on the screen. The one kept off it has its own.
  // Waited for, because the list arrives as its own chunk and brings its switch with it.
  const showAs = async (choice: string | RegExp) => {
    const grades = kept('grid')
    if (grades === null) throw new Error('Grades is not on screen')
    const group = await within(grades).findByRole('group', { name: 'Show grades as' })
    return within(group).getByRole('button', { name: choice })
  }

  async function chooseACell(user: ReturnType<typeof userEvent.setup>) {
    const book = buildElementaryGradebook()
    const section = Object.values(book.sections)[0]
    if (section === undefined) throw new Error('fixture changed')
    const stores = open(book, section.id)
    await user.click(tab('Grades'))
    const grades = kept('grid')
    if (grades === null) throw new Error('Grades is not on screen')
    const row = (await within(grades).findAllByRole('row'))[1]
    if (row === undefined) throw new Error('no row to choose from')
    const cell = within(row).getAllByRole('gridcell')[1]
    if (cell === undefined) throw new Error('no cell to choose')
    await user.click(cell)
    await waitFor(() => {
      expect(part('grid:grid')?.querySelector('[data-focused]')).not.toBeNull()
    })
    return { ...stores, sectionId: section.id }
  }

  it('does not build a layout nobody has looked at', async () => {
    const user = userEvent.setup()
    setUp()
    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(part('grid:grid')).not.toBeNull()
    })
    expect(part('grid:list')).toBeNull()
  })

  it('finds the chosen cell still chosen after a look at the list', async () => {
    const user = userEvent.setup()
    await chooseACell(user)

    await user.click(await showAs('List'))
    await waitFor(() => {
      expect(part('grid:list')).toBeVisible()
    })
    expect(part('grid:grid')).not.toBeVisible()

    await user.click(await showAs('Grid'))
    await waitFor(() => {
      expect(part('grid:grid')).toBeVisible()
    })
    expect(part('grid:grid')?.querySelector('[data-focused]')).not.toBeNull()
  })

  it('lets go of the chosen cell when the gradebook changed meanwhile', async () => {
    const user = userEvent.setup()
    const { gradebook, sectionId } = await chooseACell(user)

    await user.click(await showAs('List'))
    await waitFor(() => {
      expect(part('grid:list')).toBeVisible()
    })
    act(() => {
      gradebook.getState().commit((d, at) => {
        actions.addStudents(d, sectionId, [{ firstName: 'Cy', lastName: 'Park' }], at)
      })
    })
    await user.click(await showAs('Grid'))

    await waitFor(() => {
      expect(part('grid:grid')).toBeVisible()
    })
    expect(part('grid:grid')?.querySelector('[data-focused]')).toBeNull()
  })

  it('finds what was half typed on one row of Setup after a look at another', async () => {
    const user = userEvent.setup()
    const { busy } = setUp()
    await typeAName(user, 'Zed')
    const students = () => rail().getByRole('button', { name: /^Students/ })
    expect(students().querySelector('[data-unfinished]')).toBeNull()

    await user.click(rail().getByRole('button', { name: 'Subjects' }))
    await waitFor(() => {
      expect(part('setup:subjects')).toBeVisible()
    })
    // Kept, off the screen, marked on its row, and no longer holding.
    expect(part('setup:students')).not.toBeVisible()
    expect(students().querySelector('[data-unfinished]')).not.toBeNull()
    expect(busy.getState().busy()).toBe(false)

    await user.click(students())
    expect(await screen.findByLabelText('New student first name')).toHaveValue('Zed')
    expect(students().querySelector('[data-unfinished]')).toBeNull()
    expect(busy.getState().busy()).toBe(true)
  })

  it('marks the tab too, once the teacher has left it', async () => {
    const user = userEvent.setup()
    setUp()
    await typeAName(user, 'Zed')
    await user.click(rail().getByRole('button', { name: 'Subjects' }))
    await waitFor(() => {
      expect(part('setup:subjects')).toBeVisible()
    })

    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(tab(/^Setup/).querySelector('[data-unfinished]')).not.toBeNull()
    })
    // And back on the tab, the row is still the one that says so.
    await user.click(tab(/^Setup/))
    await waitFor(() => {
      expect(tab(/^Setup/).querySelector('[data-unfinished]')).toBeNull()
    })
    expect(
      rail()
        .getByRole('button', { name: /^Students/ })
        .querySelector('[data-unfinished]'),
    ).not.toBeNull()
  })

  // The tab on the screen goes along to the other class. A part of it that is off the
  // screen would go along holding the first class's work.
  it('asks before a change of class closes a part that is off the screen', async () => {
    const user = userEvent.setup()
    const { prefs, room1, room2 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(rail().getByRole('button', { name: 'Subjects' }))
    await waitFor(() => {
      expect(part('setup:subjects')).toBeVisible()
    })

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /^Room 2/ }))
    expect(await screen.findByText('Something on Setup is still open')).toBeInTheDocument()
    expect(prefs.getState().sectionId).toBe(room1)

    await user.click(screen.getByRole('button', { name: 'Change class' }))
    expect(prefs.getState().sectionId).toBe(room2)
    await waitFor(() => {
      expect(part('setup:students')).toBeNull()
    })
    await user.click(rail().getByRole('button', { name: 'Students' }))
    expect(await screen.findByLabelText('New student first name')).toHaveValue('')
  })
})

describe('letting go of a kept tab', () => {
  it('happens when the class changes, for every tab but the one on screen', async () => {
    const user = userEvent.setup()
    const { prefs, room2 } = setUp()
    await typeAName(user, 'Zed')
    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })
    expect(kept('setup')).not.toBeNull()

    act(() => {
      prefs.getState().setSection(room2)
    })

    await waitFor(() => {
      expect(kept('setup')).toBeNull()
    })
    expect(kept('grid')).toBeVisible()
  })

  it('happens when the class switches the tab off', async () => {
    const user = userEvent.setup()
    const { gradebook, room1 } = setUp({ behaviors: true })
    await user.click(tab('Behaviors'))
    await waitFor(() => {
      expect(kept('behaviors')).toBeVisible()
    })
    await user.click(tab('Grades'))
    await waitFor(() => {
      expect(kept('grid')).toBeVisible()
    })
    expect(kept('behaviors')).not.toBeNull()

    act(() => {
      gradebook.getState().commit((d, at) => {
        actions.setTabShown(d, room1, 'behaviors', false, at)
      })
    })

    await waitFor(() => {
      expect(kept('behaviors')).toBeNull()
    })
  })
})
