import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { ALL_PARTS, extractClass, serializeClass } from '@/domain/transfer'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { FirstRun } from '@/ui/first-run/first-run'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

const OFFER = 'Start from a template'

// What the file picker will hand back. Set per test, because a template that does not
// parse is half of what this screen has to get right.
const picked = vi.hoisted(() => ({ text: '', name: 'room-14.gradebook-template.json' }))

// The picker is a hidden input and a dialog jsdom does not have, so the one function that
// opens it is replaced. Everything after it is real.
vi.mock('@/ui/lib/files', async () => {
  const actual = await vi.importActual<typeof import('@/ui/lib/files')>('@/ui/lib/files')
  return {
    ...actual,
    pickFile: () =>
      Promise.resolve(new File([picked.text], picked.name, { type: 'application/json' })),
    readTextFile: () => Promise.resolve(picked.text),
  }
})

// A real template, written the way Setup writes one: Room 14 lifted out whole.
function templateText(parts = ALL_PARTS): string {
  const gb = buildElementaryGradebook()
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('The fixture has no class')
  const bundle = extractClass(gb, section.id, parts, gb.meta.updatedAt)
  if (bundle === undefined) throw new Error('The fixture class could not be lifted out')
  return serializeClass(bundle)
}

function renderFirstRun() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(true),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <FirstRun />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

async function openTheTemplate() {
  await userEvent.click(screen.getByRole('button', { name: OFFER }))
  await screen.findByText(/From room-14\.gradebook-template\.json/)
}

async function finishTheWizard() {
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await userEvent.click(screen.getByRole('button', { name: 'Open gradebook' }))
}

function opened(stores: AppStores): Gradebook {
  const gb = stores.gradebook.getState().gradebook
  if (gb === null) throw new Error('No gradebook was opened')
  return gb
}

describe('starting a gradebook from a template someone sent', () => {
  beforeEach(() => {
    picked.text = templateText()
  })

  it('fills the steps in rather than skipping them', async () => {
    renderFirstRun()
    await openTheTemplate()

    expect(screen.getByLabelText('Class name')).toHaveValue('Room 14')
    expect(screen.getByDisplayValue('Math')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Science')).toBeInTheDocument()
  })

  it('opens a gradebook holding the class the template describes', async () => {
    const stores = renderFirstRun()
    await openTheTemplate()
    await finishTheWizard()

    const gb = opened(stores)
    expect(Object.values(gb.sections)).toHaveLength(1)
    expect(
      Object.values(gb.subjects)
        .map((s) => s.name)
        .sort(),
    ).toEqual(['Math', 'Reading', 'Science', 'Writing'])
    expect(Object.values(gb.standards).length).toBeGreaterThan(0)
    expect(Object.values(gb.assignments).length).toBeGreaterThan(0)
    expect(Object.values(gb.terms).length).toBeGreaterThan(0)
  })

  // The template is somebody else's class, and their children are not this teacher's
  // roster, so they come only when asked for. Their marks never come at all.
  it('leaves the other teacher and their students behind', async () => {
    const stores = renderFirstRun()
    await openTheTemplate()
    await finishTheWizard()

    const gb = opened(stores)
    expect(Object.values(gb.students)).toEqual([])
    expect(Object.values(gb.scores)).toEqual([])
  })

  it('brings the students when they are asked for, and never their marks', async () => {
    const stores = renderFirstRun()
    await openTheTemplate()
    await userEvent.click(
      screen.getByRole('checkbox', { name: /Include the template's 24 students/ }),
    )
    await finishTheWizard()

    const gb = opened(stores)
    expect(Object.values(gb.students)).toHaveLength(24)
    expect(Object.values(gb.scores)).toEqual([])
  })

  // What the teacher types over the template is the class that opens, and typing over a
  // subject is a rename rather than a fifth subject beside the four.
  it('opens what the teacher changed, not what the file said', async () => {
    const stores = renderFirstRun()
    await openTheTemplate()

    const name = screen.getByLabelText('Class name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Room 9')
    const science = screen.getByDisplayValue('Science')
    await userEvent.clear(science)
    await userEvent.type(science, 'STEM')
    await finishTheWizard()

    const gb = opened(stores)
    expect(Object.values(gb.sections).map((s) => s.name)).toEqual(['Room 9'])
    expect(
      Object.values(gb.subjects)
        .map((s) => s.name)
        .sort(),
    ).toEqual(['Math', 'Reading', 'STEM', 'Writing'])
  })

  it('says what is wrong with a file that is not a template', async () => {
    picked.text = JSON.stringify({ hello: 'world' })
    renderFirstRun()
    await userEvent.click(screen.getByRole('button', { name: OFFER }))

    expect(await screen.findByText(/not a class template/)).toBeInTheDocument()
    // Still on the first step, with nothing filled in behind the message.
    expect(screen.getByText('Classes and subjects')).toBeInTheDocument()
  })
})
