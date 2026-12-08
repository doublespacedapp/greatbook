import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { setup as setupCopy } from '@/copy'
import { buildSecondaryGradebook } from '@/domain/fixtures'
import type { Category, Gradebook, Section } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { AssignmentPanel } from '@/ui/grid/assignment-panel'
import { CategoriesPanel } from '@/ui/setup/categories-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Setting a category aside from the grade, and being told so where work is filed under it.

const words = setupCopy.categories

function stores(base: Gradebook) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
  const all: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${String(Math.random())}`),
  }
  const now = () => {
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('the store has a gradebook')
    return gb
  }
  return { all, now }
}

function within(all: AppStores, children: React.ReactNode) {
  render(
    <StoresContext.Provider value={all}>
      <TooltipProvider>
        <TourProvider>{children}</TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

// The first class and its categories in the order the screens list them.
function firstClass(base: Gradebook): { section: Section; categories: Category[] } {
  const section = Object.values(base.sections).sort((a, b) => a.sortOrder - b.sortOrder)[0]
  if (section === undefined) throw new Error('fixture changed')
  const categories = Object.values(base.categories)
    .filter((c) => c.sectionId === section.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  return { section, categories }
}

const with_ = (base: Gradebook, id: string, patch: Partial<Category>): Gradebook => ({
  ...base,
  categories: Object.fromEntries(
    Object.entries(base.categories).map(([key, c]) => [key, key === id ? { ...c, ...patch } : c]),
  ),
})

describe('the categories panel in Setup', () => {
  it('offers every category as counting, and sets one aside when unticked', async () => {
    const user = userEvent.setup()
    const base = buildSecondaryGradebook()
    const { categories } = firstClass(base)
    const one = categories[0]
    if (one === undefined) throw new Error('fixture changed')
    const { all, now } = stores(base)
    within(all, <CategoriesPanel />)

    const box = screen.getByRole('checkbox', { name: words.countsFor(one.name) })
    expect(box).toBeChecked()
    await user.click(box)
    expect(now().categories[one.id]?.countsTowardGrade).toBe(false)
    expect(screen.getByRole('checkbox', { name: words.countsFor(one.name) })).not.toBeChecked()

    // Ticked again it is the row it was, with nothing written to say yes.
    await user.click(screen.getByRole('checkbox', { name: words.countsFor(one.name) }))
    expect(now().categories[one.id]).toEqual(base.categories[one.id])
  })
})

describe('the note under the category on an assignment', () => {
  const panel = (base: Gradebook, section: Section) => {
    within(
      stores(base).all,
      <AssignmentPanel section={section} assignment={undefined} onClose={() => undefined} />,
    )
  }

  it('says nothing for an ordinary category', () => {
    const base = buildSecondaryGradebook()
    const { section, categories } = firstClass(base)
    const one = categories[0]
    if (one === undefined) throw new Error('fixture changed')
    panel(base, section)
    expect(screen.queryByText(words.notCounted(one.name))).not.toBeInTheDocument()
  })

  it('says the work will not count where the category is set aside', () => {
    const base = buildSecondaryGradebook()
    const { section, categories } = firstClass(base)
    const one = categories[0]
    if (one === undefined) throw new Error('fixture changed')
    panel(with_(base, one.id, { countsTowardGrade: false }), section)
    expect(screen.getByText(words.notCounted(one.name))).toBeInTheDocument()
  })

  it('says what a category with no weight counts as, in a class that weights them', () => {
    const base = buildSecondaryGradebook()
    const { section, categories } = firstClass(base)
    const [one, two] = categories
    if (one === undefined || two === undefined) throw new Error('fixture changed')
    // The first category, which the panel opens on, with no weight; the next with 40.
    const bare = Object.fromEntries(
      Object.entries(one).filter(([key]) => key !== 'weight'),
    ) as Category
    const weighted: Gradebook = {
      ...with_(base, two.id, { weight: 40 }),
      sections: {
        ...base.sections,
        [section.id]: {
          ...section,
          gradingPolicy: {
            ...section.gradingPolicy,
            standardsMode: false,
            mode: { kind: 'weightedCategories' },
          },
        },
      },
    }
    const others = categories
      .filter((c) => c.id !== one.id && c.id !== two.id && c.weight !== undefined)
      .map((c) => c.weight ?? 0)
    const average = [40, ...others].reduce((sum, w) => sum + w, 0) / (others.length + 1)
    const doc: Gradebook = {
      ...weighted,
      categories: { ...weighted.categories, [one.id]: bare },
    }
    const live = doc.sections[section.id]
    if (live === undefined) throw new Error('fixture changed')
    panel(doc, live)
    expect(
      screen.getByText(words.noWeightYet(one.name, Math.round(average * 10) / 10)),
    ).toBeInTheDocument()
  })
})
