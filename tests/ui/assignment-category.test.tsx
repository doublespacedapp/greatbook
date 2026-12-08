import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { assignments as assignmentCopy, common } from '@/copy'
import { buildSecondaryGradebook } from '@/domain/fixtures'
import type { Gradebook, Section } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { AssignmentPanel } from '@/ui/grid/assignment-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Adding a category while setting the work it is for.
//
// Driven the way a teacher does it -- open the picker, type a name nobody has, press the
// add row -- and asserted on what the gradebook holds afterwards.
function setup(base: Gradebook, section: Section) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <AssignmentPanel section={section} assignment={undefined} onClose={() => undefined} />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return () => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('the store has a gradebook')
    return gb
  }
}

function twoPeriods() {
  const base = buildSecondaryGradebook()
  const [p3, p5] = Object.values(base.sections)
  if (p3 === undefined || p5 === undefined) throw new Error('fixture changed')
  return { base, p3, p5 }
}

const named = (gb: Gradebook, name: string) =>
  Object.values(gb.categories).filter((c) => c.name === name)

async function addCategory(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: common.category }))
  await user.type(await screen.findByPlaceholderText(common.picker.chooseCategory), name)
  await user.click(await screen.findByRole('option', { name: common.add }))
}

describe('the category on an assignment', () => {
  it('opens on a category the class has', () => {
    const { base, p3 } = twoPeriods()
    setup(base, p3)
    const first = Object.values(base.categories)
      .filter((c) => c.sectionId === p3.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)[0]
    expect(screen.getByRole('button', { name: common.category })).toHaveTextContent(
      first?.name ?? 'no category',
    )
  })

  it('adds a typed name as a new category with no weight, and files the work under it', async () => {
    const user = userEvent.setup()
    const { base, p3 } = twoPeriods()
    const now = setup(base, p3)

    await addCategory(user, 'Labs')
    const [labs, ...others] = named(now(), 'Labs')
    expect(others).toHaveLength(0)
    expect(labs).toMatchObject({ sectionId: p3.id })
    expect(labs).not.toHaveProperty('weight')
    expect(screen.getByRole('button', { name: common.category })).toHaveTextContent('Labs')

    await user.type(screen.getByLabelText(common.name), 'Density lab')
    await user.click(screen.getByRole('button', { name: assignmentCopy.add }))
    const made = Object.values(now().assignments).find((a) => a.title === 'Density lab')
    expect(made?.categoryId).toBe(labs?.id)
  })

  it('gives the new category to the other class the work is saved into', async () => {
    const user = userEvent.setup()
    const { base, p3, p5 } = twoPeriods()
    const now = setup(base, p3)

    await addCategory(user, 'Labs')
    await user.type(screen.getByLabelText(common.name), 'Density lab')
    await user.click(screen.getByRole('button', { name: common.classes }))
    const other = await screen.findByRole('option', { name: p5.name })
    // Offered, where a class missing any other category is refused with its name.
    expect(other).not.toHaveAttribute('aria-disabled', 'true')
    await user.click(other)
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: assignmentCopy.add }))

    const gb = now()
    const copies = Object.values(gb.assignments).filter((a) => a.title === 'Density lab')
    expect(new Set(copies.map((a) => a.sectionId))).toEqual(new Set([p3.id, p5.id]))
    for (const copy of copies)
      expect(gb.categories[copy.categoryId]).toMatchObject({
        name: 'Labs',
        sectionId: copy.sectionId,
      })
    expect(named(gb, 'Labs')).toHaveLength(2)
  })
})
