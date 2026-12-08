import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { setup } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { firstLast } from '@/domain/names'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ClassBar } from '@/ui/setup/class-bar'
import { ClassPanel } from '@/ui/setup/class-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

import allGrades from '../fixtures/classroom/all-grades.csv?raw'

// The file picker is a hidden input and a dialog jsdom does not have, so the one function
// that opens it is replaced. Everything the teacher sees afterwards is real.
vi.mock('@/ui/lib/files', async () => {
  const actual = await vi.importActual<typeof import('@/ui/lib/files')>('@/ui/lib/files')
  return {
    ...actual,
    pickFile: () => Promise.resolve(new File([allGrades], 'all-grades.csv', { type: 'text/csv' })),
    readTextFile: () => Promise.resolve(allGrades),
  }
})

// Room 14 has a Mateo Silva, whom the file matches on his name, and a Noah Kim, who is
// the same child as the file's Alexander Kim and whom nothing but a teacher could know
// that about. Chinelo Okafor and Bao Nguyen really are new.
const IN_FILE_ONLY = ['Alexander Kim', 'Chinelo Okafor', 'Bao Nguyen']

function renderPanel() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const premium = testPremiumStore(true)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium,
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <ClassBar />
        <ClassPanel />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

async function openWithFile(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: setup.classroomImport.title }))
  await user.click(await screen.findByRole('button', { name: setup.classroomImport.chooseFile }))
  return screen.getByRole('dialog')
}

function studentNamed(stores: AppStores, name: string) {
  const gb = stores.gradebook.getState().gradebook
  if (gb === null) throw new Error('no gradebook')
  return Object.values(gb.students).find((s) => firstLast(s) === name)
}

describe('pairing the students a Google Classroom file could not place', () => {
  it('asks about every student in the file who is not in the class', async () => {
    const user = userEvent.setup()
    renderPanel()
    const dialog = await openWithFile(user)

    expect(await within(dialog).findByText(setup.classroomImport.pairTitle)).toBeInTheDocument()
    for (const name of IN_FILE_ONLY)
      expect(within(dialog).getByRole('combobox', { name })).toBeInTheDocument()
    // Matched on her name without being asked, so there is nothing to answer about her.
    expect(within(dialog).queryByRole('combobox', { name: 'Mateo Silva' })).not.toBeInTheDocument()
  })

  it('adds them as new students unless the teacher says otherwise', async () => {
    const user = userEvent.setup()
    const stores = renderPanel()
    const dialog = await openWithFile(user)

    expect(within(dialog).getByRole('combobox', { name: 'Alexander Kim' })).toHaveTextContent(
      setup.classroomImport.pairAsNew,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Import' }))
    expect(studentNamed(stores, 'Alexander Kim')).toBeDefined()
  })

  it('puts the file onto the child the teacher picked instead of adding a second one', async () => {
    const user = userEvent.setup()
    const stores = renderPanel()
    const dialog = await openWithFile(user)

    await user.click(within(dialog).getByRole('combobox', { name: 'Alexander Kim' }))
    await user.click(await screen.findByRole('option', { name: 'Noah Kim' }))
    await user.click(within(dialog).getByRole('button', { name: 'Import' }))

    expect(studentNamed(stores, 'Alexander Kim')).toBeUndefined()
    // The next import finds him by this without having to ask again.
    expect(studentNamed(stores, 'Noah Kim')?.source?.externalId).toBe('akim@school.org')
  })

  it('offers each child once, and gives one back when the answer changes', async () => {
    const user = userEvent.setup()
    renderPanel()
    const dialog = await openWithFile(user)

    await user.click(within(dialog).getByRole('combobox', { name: 'Alexander Kim' }))
    await user.click(await screen.findByRole('option', { name: 'Noah Kim' }))

    // Taken by the row above, so the next row down cannot claim him as well.
    await user.click(within(dialog).getByRole('combobox', { name: 'Chinelo Okafor' }))
    expect(screen.queryByRole('option', { name: 'Noah Kim' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    // The row that has him still shows him, so the answer can be taken back.
    await user.click(within(dialog).getByRole('combobox', { name: 'Alexander Kim' }))
    await user.click(await screen.findByRole('option', { name: setup.classroomImport.pairAsNew }))
    expect(within(dialog).getByRole('combobox', { name: 'Alexander Kim' })).toHaveTextContent(
      setup.classroomImport.pairAsNew,
    )
  })
})
