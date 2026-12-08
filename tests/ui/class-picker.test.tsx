import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { assignments as assignmentCopy, common, copies as copyFor } from '@/copy'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import type { Gradebook, Section } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { AssignmentPanel } from '@/ui/grid/assignment-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The class picker, through the panel it lives in. Driven by accessible name and asserted
// on store state rather than on the popover's markup, the way the rest of tests/ui works.
function setup(base: Gradebook, section: Section) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(base)
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs: createUiPrefsStore(`test-${Math.random()}`),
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
  return stores
}

function twoPeriods() {
  const base = buildSecondaryGradebook()
  const [p3, p5] = Object.values(base.sections)
  if (p3 === undefined || p5 === undefined) throw new Error('fixture changed')
  return { base, p3, p5 }
}

// The store holds no gradebook until one is loaded, and these tests load one first.
function loaded(store: AppStores['gradebook']): Gradebook {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('the store has a gradebook')
  return gb
}

const titled = (gb: Gradebook, title: string) =>
  Object.values(gb.assignments).filter((a) => a.title === title)

async function nameIt(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.type(screen.getByLabelText(common.name), title)
}

describe('the class picker', () => {
  it('is absent for a teacher with one class', () => {
    // Built down to one class rather than read off a fixture: the sample class is two
    // classes now, on purpose, and a picker with nothing to pick is the case this is about.
    const base = buildElementaryGradebook()
    const only = Object.values(base.sections)[0]
    if (only === undefined) throw new Error('fixture changed')
    setup(
      {
        ...base,
        sections: { [only.id]: only },
      },
      only,
    )

    expect(screen.queryByRole('button', { name: common.classes })).toBeNull()
  })

  it('names the class it opened in, and adds to both classes when a second is chosen', async () => {
    const user = userEvent.setup()
    const { base, p3, p5 } = twoPeriods()
    const { gradebook } = setup(base, p3)

    const trigger = screen.getByRole('button', { name: common.classes })
    expect(trigger).toHaveTextContent(p3.name)

    await nameIt(user, 'Unit 4 quiz')
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: p5.name }))
    // Still open, so choosing three classes is not three trips.
    expect(screen.getByRole('option', { name: p3.name })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveTextContent(p5.name)

    await user.click(screen.getByRole('button', { name: assignmentCopy.add }))
    const both = titled(loaded(gradebook), 'Unit 4 quiz')
    expect(both).toHaveLength(2)
    expect(new Set(both.map((a) => a.sectionId))).toEqual(new Set([p3.id, p5.id]))
    // Each in its own class's category, never the one the form was filled in against.
    for (const a of both)
      expect(loaded(gradebook).categories[a.categoryId]?.sectionId).toBe(a.sectionId)
  })

  it('says which subject a class that teaches something else is missing', async () => {
    const user = userEvent.setup()
    const { base, p3, p5 } = twoPeriods()
    // The other class teaches one thing and calls it something else. It used to be given the
    // work anyway -- a class with a single subject took it whatever that subject was called
    // -- so a quiz set in Math arrived filed under Woodwork with nothing saying so.
    const elsewhere: Gradebook = {
      ...base,
      subjects: Object.fromEntries(
        Object.entries(base.subjects).map(([id, s]) => [
          id,
          s.sectionId === p5.id ? { ...s, name: 'Woodwork' } : s,
        ]),
      ),
    }
    const mine = Object.values(base.subjects).find((s) => s.sectionId === p3.id)
    if (mine === undefined) throw new Error('fixture changed')
    setup(elsewhere, p3)

    await user.click(screen.getByRole('button', { name: common.classes }))
    const row = await screen.findByRole('option', { name: new RegExp(p5.name) })
    expect(row).toHaveAttribute('aria-disabled', 'true')
    expect(row).toHaveTextContent(copyFor.noSubject(mine.name))
  })

  it('says which category a class is missing', async () => {
    const user = userEvent.setup()
    const { base, p3, p5 } = twoPeriods()
    // The subjects agree, so what is in the way is the category the form is filled in
    // against.
    const elsewhere: Gradebook = {
      ...base,
      categories: Object.fromEntries(
        Object.entries(base.categories).filter(([, c]) => c.sectionId !== p5.id),
      ),
      assignments: Object.fromEntries(
        Object.entries(base.assignments).filter(([, a]) => a.sectionId !== p5.id),
      ),
      scores: Object.fromEntries(
        Object.entries(base.scores).filter(
          ([, s]) => base.assignments[s.assignmentId]?.sectionId !== p5.id,
        ),
      ),
    }
    setup(elsewhere, p3)

    // The category the form opens on, which is the one the other class is missing.
    const wanted = Object.values(base.categories).find((c) => c.sectionId === p3.id)
    if (wanted === undefined) throw new Error('fixture changed')

    await user.click(screen.getByRole('button', { name: common.classes }))
    const row = await screen.findByRole('option', { name: new RegExp(p5.name) })
    expect(row).toHaveAttribute('aria-disabled', 'true')
    // The missing thing is named, because the name is what the teacher would add.
    expect(row).toHaveTextContent(copyFor.noCategory(wanted.name))
  })

  it('will not let the last class be unticked', async () => {
    const user = userEvent.setup()
    const { base, p3 } = twoPeriods()
    setup(base, p3)

    await user.click(screen.getByRole('button', { name: common.classes }))
    // Not pressable, and it says nothing about why. The rule is unreachable by accident --
    // the only row it applies to is the one already ticked -- so a line of explanation under
    // every class list was a line spent on something a teacher never runs into.
    const own = await screen.findByRole('option', { name: new RegExp(p3.name) })
    expect(own).toHaveAttribute('aria-disabled', 'true')
  })
})

describe('unticking a class that has scores on the work', () => {
  // The same quiz in both classes with a score in the second, then edited from the first.
  function inBoth({ scored = true }: { scored?: boolean } = {}) {
    const { base, p3, p5 } = twoPeriods()
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(base)
    const source = Object.values(base.assignments).find((a) => a.sectionId === p3.id)
    const student = Object.values(base.enrollments).find((e) => e.sectionId === p5.id)
    if (source === undefined || student === undefined) throw new Error('fixture changed')

    gradebook.getState().commit((d, at) => {
      const draft = d.assignments[source.id]
      if (draft === undefined) throw new Error('fixture changed')
      actions.setAssignmentClasses(
        d,
        source.id,
        {
          sectionId: draft.sectionId,
          subjectId: draft.subjectId,
          title: draft.title,
          dueDate: draft.dueDate,
          scoreType: draft.scoreType,
          categoryId: draft.categoryId,
          standardIds: [...draft.standardIds],
          countsTowardGrade: draft.countsTowardGrade,
          extraCredit: draft.extraCredit,
        },
        [p3.id, p5.id],
        at,
      )
    })
    const copy = Object.values(loaded(gradebook).assignments).find(
      (a) => a.sectionId === p5.id && a.copyGroupId !== undefined,
    )
    if (copy === undefined) throw new Error('nothing copied')
    if (scored)
      gradebook.getState().commit((d, at) => {
        actions.applyScoreInput(
          d,
          student.studentId,
          copy.id,
          { kind: 'set', status: { kind: 'scored', value: 18 } },
          at,
        )
      })

    const stores: AppStores = {
      gradebook,
      destinations: testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs: createUiPrefsStore(`test-${Math.random()}`),
    }
    const editing = loaded(gradebook).assignments[source.id]
    if (editing === undefined) throw new Error('fixture changed')
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <AssignmentPanel section={p3} assignment={editing} onClose={() => undefined} />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    return { gradebook, p3, p5, copy }
  }

  const untick = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole('button', { name: common.classes }))
    await user.click(await screen.findByRole('option', { name: new RegExp(name) }))
    await user.keyboard('{Escape}')
  }

  it('asks first, naming the class and its scores, and erases nothing if canceled', async () => {
    const user = userEvent.setup()
    const { gradebook, p5, copy } = inBoth()

    await untick(user, p5.name)
    await user.click(screen.getByRole('button', { name: common.save }))

    const asked = await screen.findByRole('dialog')
    expect(asked).toHaveTextContent(p5.name)
    expect(asked).toHaveTextContent('1 score')
    // Nothing has happened yet, which is the whole point of asking.
    expect(loaded(gradebook).assignments[copy.id]).toBeDefined()

    await user.click(within(asked).getByRole('button', { name: common.cancel }))
    expect(loaded(gradebook).assignments[copy.id]).toBeDefined()
    expect(
      Object.values(loaded(gradebook).scores).filter((s) => s.assignmentId === copy.id),
    ).toHaveLength(1)
  })

  it('takes the copy and its scores once it is agreed to', async () => {
    const user = userEvent.setup()
    const { gradebook, p5, copy } = inBoth()

    await untick(user, p5.name)
    await user.click(screen.getByRole('button', { name: common.save }))
    const asked = await screen.findByRole('dialog')
    await user.click(within(asked).getByRole('button', { name: copyFor.remove }))

    expect(loaded(gradebook).assignments[copy.id]).toBeUndefined()
    expect(Object.values(loaded(gradebook).scores).some((s) => s.assignmentId === copy.id)).toBe(
      false,
    )
  })

  // A class ticked by mistake this morning, with nothing recorded in it yet. Nothing
  // visible is lost, so nothing is asked.
  it('asks nothing when the class it drops has no scores', async () => {
    const user = userEvent.setup()
    const { gradebook, p5, copy } = inBoth({ scored: false })

    await untick(user, p5.name)
    await user.click(screen.getByRole('button', { name: common.save }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loaded(gradebook).assignments[copy.id]).toBeUndefined()
  })
})
