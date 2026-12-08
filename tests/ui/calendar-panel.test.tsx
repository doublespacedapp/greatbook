import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendar as copyFor, common } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import type { Gradebook, Section, TimeBlock } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { BlockPanel } from '@/ui/calendar/block-panel'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The block editor. Driven by accessible name and asserted on what reached the document,
// which is the rule the rest of tests/ui follows: the panel's job is to turn what a teacher
// pressed into rows, and the rows are the only thing that outlives the panel.
//
// The secondary fixture, because it is the one that runs a rotation -- a six-day cycle with
// its days named 1 to 6. A class on an ordinary week never sees the cycle boxes at all, so
// the question these tests are about could not be asked of the elementary one.

// The day the drag landed on, which is what a block starts from and the only thing a block
// that does not repeat has to say when it happens. A Wednesday.
const DRAWN_ON = '2026-09-16' as CalendarDate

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
          <BlockPanel
            section={section}
            state={{
              kind: 'new',
              drawsAs: [],
              crossed: [],
              from: 9 * 60,
              to: 10 * 60,
              on: DRAWN_ON,
            }}
            onClose={() => undefined}
          />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

// Says what the block is, which every test below has to do before it can save one.
//
// A new block opens with all three of subject, activity and label empty -- it used to open
// on whichever subject sorted first -- so Add waits until one of them is filled. These
// tests are about recurrence and about who the block is for, so they say it in the box that
// needs no list behind it and leave the pickers alone.
async function callIt(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(copyFor.panel.label), 'Study hall')
}

// The first row of the picker that is a child rather than one of the two answers about
// the whole roster. By name rather than by position: All and None sit above the names, so
// an index into the list picks a different thing every time one of them is added.
function aChild(): HTMLElement {
  const rows = screen
    .getAllByRole('option')
    .filter((o) => o.textContent !== common.all && o.textContent !== common.none)
  const first = rows[0]
  if (first === undefined) throw new Error('the picker offers the roster')
  return first
}

function aClass() {
  const base = buildSecondaryGradebook()
  const [p3] = Object.values(base.sections)
  if (p3 === undefined) throw new Error('fixture changed')
  return { base, p3 }
}

function loaded(store: AppStores['gradebook']): Gradebook {
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('the store has a gradebook')
  return gb
}

// The blocks this class gained, which is what the panel is judged on. Compared against what
// was there before rather than counted, because the fixture arrives with a week already in
// it.
function added(before: Gradebook, after: Gradebook, section: Section): TimeBlock[] {
  return Object.values(after.timeBlocks).filter(
    (b) => b.sectionId === section.id && !(b.id in before.timeBlocks),
  )
}

const saying = (block: TimeBlock) => {
  const r = block.when.repeats
  if (r.kind === 'weekdays') return `weekdays ${r.days.join(',')}`
  if (r.kind === 'cycleDay') return `cycle ${String(r.slot)}`
  return 'once'
}

describe('what the block editor writes', () => {
  it('saves one row for the weekdays and one for each day of the cycle', async () => {
    // The whole of what the two rows of boxes are for. A class can meet on Mondays and on
    // every day 3, and saying so used to mean entering the block twice -- the editor made
    // the two kinds of day a choice between, because a row of the document can only state
    // one recurrence. It still can: the panel writes three rows and the teacher enters one
    // block.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: 'Wednesday' }))
    await user.click(screen.getByRole('button', { name: '3' }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const rows = added(before, loaded(stores.gradebook), p3)
    expect(rows.map(saying).sort()).toEqual(['cycle 2', 'weekdays 1,3'])
  })

  it('writes nothing but the cycle where no weekday is ticked', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    // A drag opens with the column's own day already ticked, but this panel was opened from
    // nothing -- see the state above -- so the boxes start empty and only what is pressed
    // here is on the block.
    await user.click(screen.getByRole('button', { name: '2' }))
    await user.click(screen.getByRole('button', { name: '5' }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const rows = added(before, loaded(stores.gradebook), p3)
    expect(rows.map(saying).sort()).toEqual(['cycle 1', 'cycle 4'])
  })

  it('will not save a repeating block that is on no day at all', async () => {
    // It would be drawn nowhere, so it is refused while it can still be corrected rather
    // than saved and lost.
    //
    // Named first, so that the day is the only thing missing. Without that this passes on
    // the empty topic instead and says nothing about the days at all.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    setup(base, p3)

    await callIt(user)

    expect(screen.getByRole('button', { name: copyFor.add })).toBeDisabled()
  })

  it('will not save a block that says nothing about what it is', async () => {
    // The other half of the same rule, and the reason a new block no longer opens on a
    // subject: with all three boxes empty there is nothing to draw in the box on the week,
    // so Add waits rather than the panel guessing at a subject the teacher never chose.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    setup(base, p3)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    expect(screen.getByRole('button', { name: copyFor.add })).toBeDisabled()

    await callIt(user)
    expect(screen.getByRole('button', { name: copyFor.add })).toBeEnabled()
  })

  it('saves a block that does not repeat as the one day it starts on', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    await user.click(screen.getByRole('tab', { name: copyFor.panel.justOnce }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const rows = added(before, loaded(stores.gradebook), p3)
    expect(rows.map(saying)).toEqual(['once'])
    // On the day it was drawn on, which for a one-off is the whole of when it happens. It
    // used to start from today whatever day had been drawn, so a one-off drawn on Wednesday
    // was saved on whatever date the machine thought it was.
    expect(rows.map((b) => b.when.from)).toEqual([DRAWN_ON])
  })
})

// The second question about who is there, which the row above it does not answer.
describe('where the teacher is', () => {
  it('saves a block the class leaves without you', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('tab', { name: copyFor.panel.away }))
    await user.click(screen.getByRole('tab', { name: copyFor.panel.notWithThem }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    if (row === undefined) throw new Error('the panel saved a block')
    expect(row.place).toBe('away')
    expect(row.teacher).toBe('notWithThem')
  })

  it('is with them unless the teacher says otherwise', async () => {
    // A new block opens on the answer nine blocks in ten want, unlike the subject above it:
    // this has two answers and one of them is nearly always right, where a guessed subject
    // is a claim the teacher never made.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    expect(row?.teacher).toBe('withThem')
    expect(row?.adultIds).toEqual([])
  })
})

// Whether Plan draws the block: recess is a block the teacher is at and plans nothing for.
describe('adding a block to the planner', () => {
  it('saves a block left out of the planner', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('tab', { name: copyFor.panel.plannerNo }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    if (row === undefined) throw new Error('the panel saved a block')
    expect(row.planner).toBe('leaveOut')
  })

  it('is added unless the teacher says otherwise, and writes nothing to say so', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    expect(screen.getByRole('tab', { name: copyFor.panel.plannerYes })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    if (row === undefined) throw new Error('the panel saved a block')
    expect(row).not.toHaveProperty('planner')
  })

  // Asked of a block with no children on it too: a prep period may or may not want a plan.
  it('is asked of a block with no students on it', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))
    await user.click(screen.getByRole('tab', { name: copyFor.panel.plannerNo }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    expect(row?.audience.kind).toBe('nobody')
    expect(row?.planner).toBe('leaveOut')
  })
})

describe('who a block is for', () => {
  it('is the whole class while nobody is named', async () => {
    // Naming nobody is the class, so there is no state in which the block is for no one and
    // nothing for the editor to refuse. See wholeClass in the panel.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const rows = added(before, loaded(stores.gradebook), p3)
    expect(rows.map((b) => b.audience.kind)).toEqual(['wholeClass'])
  })

  it('goes back to the class when All is picked after a child was', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    const picker = screen.getByRole('button', { name: copyFor.panel.students })
    await user.click(picker)
    await user.click(aChild())
    expect(screen.getByRole('button', { name: copyFor.add })).toBeEnabled()

    // And All is the way back. Without it a teacher who named a child by mistake would have
    // to take the chip off again to say what they meant, which is the same thing said two
    // ways -- so the row is what puts the class back rather than a second control.
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.all }))

    await user.click(screen.getByRole('button', { name: copyFor.add }))
    const rows = added(before, loaded(stores.gradebook), p3)
    expect(rows.map((b) => b.audience.kind)).toEqual(['wholeClass'])
  })

  it('saves a block with no children on it, and stops asking where you are', async () => {
    // A prep period, a staff meeting, PD. There was no way to say it: the nearest was a
    // whole-class block marked away, which claims the children went somewhere.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))

    // With no children on it there is no "with them" to answer, so the row goes.
    expect(screen.queryByText(copyFor.panel.you)).toBeNull()

    await user.click(screen.getByRole('button', { name: copyFor.add }))
    const [row] = added(before, loaded(stores.gradebook), p3)
    expect(row?.audience.kind).toBe('nobody')
  })

  it('shows a chip for each child and none for All or None', async () => {
    // All and None are answers about the whole roster, said by the box itself. A chip
    // reading "None" beside a box reading "None" is the same word twice, and its cross
    // offers to take away a thing that is not there.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    setup(base, p3)
    const chips = () => screen.getAllByRole('button', { name: /✕|Remove/ }).length
    // The Students field alone: its label, its chips and its box. The Other adults box
    // reads "None" as well while the block names no adult, so the count is scoped to this
    // field.
    const studentsField = () => {
      let at: HTMLElement | null = screen.getByRole('button', { name: copyFor.panel.students })
      while (at !== null && at.querySelector('label') === null) at = at.parentElement
      if (at === null) throw new Error('the Students box sits in a labeled field')
      return at
    }

    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))
    expect(within(studentsField()).queryAllByText(common.none)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(aChild())
    // A child does get one, which is what makes the check above mean something.
    expect(chips()).toBeGreaterThan(0)
  })

  it('stays on None when None is picked a second time', async () => {
    // With no chip there is nothing to show None is on, so pressing it again is a thing a
    // teacher does. It must not read as "nothing new was added" and fall back to the class.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))

    await user.click(screen.getByRole('button', { name: copyFor.add }))
    const [row] = added(before, loaded(stores.gradebook), p3)
    expect(row?.audience.kind).toBe('nobody')
  })

  it('goes back to the class from None, and to None from a child', async () => {
    // Three answers to one question, so whichever was pressed last is the answer. The chip
    // list keeps what is picked, so without this a teacher who chose None and then a child
    // would still have None: it is still in the list.
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)
    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(screen.getByRole('option', { name: common.none }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(aChild())

    await user.click(screen.getByRole('button', { name: copyFor.add }))
    const [row] = added(before, loaded(stores.gradebook), p3)
    expect(row?.audience.kind).toBe('theseStudents')
  })

  it('keeps the children who were named on the block that is saved', async () => {
    const user = userEvent.setup()
    const { base, p3 } = aClass()
    const stores = setup(base, p3)
    const before = loaded(stores.gradebook)

    await callIt(user)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(aChild())
    await user.click(screen.getByRole('button', { name: copyFor.add }))

    const [row] = added(before, loaded(stores.gradebook), p3)
    if (row === undefined) throw new Error('the panel saved a block')
    expect(row.audience.kind).toBe('theseStudents')
    if (row.audience.kind !== 'theseStudents') return
    expect(row.audience.studentIds).toHaveLength(1)
  })
})

describe('the words the editor uses', () => {
  it('offers All rather than a second phrase for the whole of a set', async () => {
    // The class picker's own row and the toolbar's student filter both say All, and a third
    // wording for the same idea eighteen pixels away is a third thing to learn.
    const { base, p3 } = aClass()
    setup(base, p3)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    expect(screen.getByRole('option', { name: common.all })).toBeInTheDocument()
  })
})

describe('the panel handed a different block while it is open', () => {
  // The way to lose a block by pressing two of them.
  //
  // The panel is not unmounted between one block and the next: it stays open and is handed a
  // different `state`, and the draft was seeded once by its initializer. So pressing Math and
  // then pressing Pack up relabelled the panel "Edit block", moved the ring, and left Math's
  // subject and times in the boxes -- and Save wrote Math over Pack up.
  //
  // Rendered with a `state` this test controls rather than by driving the week, because what
  // is being checked is exactly the thing the week does to the panel: change the prop without
  // remounting it.
  // The elementary fixture rather than the secondary one, because this needs two blocks that
  // look different: a class on a rotation meets in one period, so every block it has starts
  // and ends at the same time and the panel would show the same boxes either way. An
  // ordinary week has a morning of different lessons.
  function twoBlocks() {
    const base = buildElementaryGradebook()
    const [section] = Object.values(base.sections)
    if (section === undefined) throw new Error('fixture changed')
    const mine = Object.values(base.timeBlocks).filter((b) => b.sectionId === section.id)
    const first = mine[0]
    const second = mine.find((b) => b.start !== first?.start)
    if (first === undefined || second === undefined) throw new Error('fixture changed')
    return { base, section, first, second }
  }

  function openOn(stores: AppStores, section: Section, block: TimeBlock) {
    return (
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <BlockPanel
              section={section}
              state={{ kind: 'block', blockId: block.id, date: block.when.from }}
              onClose={() => undefined}
            />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>
    )
  }

  it('shows the block it was handed, not the one before it', () => {
    const { base, section, first, second } = twoBlocks()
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

    const shown = render(openOn(stores, section, first))
    // Every box the panel holds, as one string. The date and time fields are a row of small
    // numeric inputs rather than anything with a role worth querying, and what matters here
    // is only whether the whole set changed.
    const boxes = () =>
      [...shown.container.querySelectorAll('input')].map((box) => box.value).join('|')
    const onFirst = boxes()

    // The same panel, a different block: the prop changes and nothing remounts.
    shown.rerender(openOn(stores, section, second))
    const overFirst = boxes()

    // And the second block on its own, which is what it should have looked like.
    shown.unmount()
    const fresh = render(openOn(stores, section, second))
    const alone = [...fresh.container.querySelectorAll('input')].map((box) => box.value).join('|')

    // The two blocks really do look different, so the check below is not vacuous.
    expect(onFirst).not.toBe(alone)
    expect(overFirst).toBe(alone)
  })
})

// Changing a repeating block asks which of its occurrences the edit is for, the way taking
// one off already does. This is the path a roster that differs by date is written through.
describe('saving one occurrence of a repeating block', () => {
  function openSpeech() {
    const base = buildElementaryGradebook()
    const [section] = Object.values(base.sections)
    if (section === undefined) throw new Error('fixture changed')
    // A repeating pull-out, which is the block a teacher changes the roster of.
    const block = Object.values(base.timeBlocks).find(
      (b) => b.sectionId === section.id && b.audience.kind === 'theseStudents',
    )
    if (block === undefined) throw new Error('the fixture has a pull-out')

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
            <BlockPanel
              section={section}
              state={{ kind: 'block', blockId: block.id, date: '2026-09-15' as CalendarDate }}
              onClose={() => undefined}
            />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    // The ids the document already had, so a row made by the save can be told from the
    // fixture's own -- which includes a one-off assembly that would otherwise be mistaken
    // for it.
    const had = new Set(Object.keys(base.timeBlocks))
    return { stores, block, section, had }
  }

  it('adds a child to one date without touching the rest of the year', async () => {
    const user = userEvent.setup()
    const { stores, block, had } = openSpeech()
    const was = block.audience.kind === 'theseStudents' ? block.audience.studentIds.length : 0

    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(aChild())
    await user.click(screen.getByRole('button', { name: common.save }))
    await user.click(screen.getByRole('button', { name: copyFor.panel.justThisOne }))

    const after = loaded(stores.gradebook)
    // The block the teacher opened is unchanged but for the date it now skips.
    const original = after.timeBlocks[block.id]
    expect(original?.when.except).toContain('2026-09-15')
    expect(
      original?.audience.kind === 'theseStudents' ? original.audience.studentIds.length : 0,
    ).toBe(was)
    // And one new row, on that date alone, carrying the child.
    const [fresh] = Object.values(after.timeBlocks).filter((b) => !had.has(b.id))
    expect(fresh?.when.repeats).toEqual({ kind: 'once' })
    expect(fresh?.when.from).toBe('2026-09-15')
    expect(
      fresh?.audience.kind === 'theseStudents' ? fresh.audience.studentIds.length : 0,
    ).toBeGreaterThan(was)
  })

  it('adds a child to every Tuesday and leaves the block its other day', async () => {
    const user = userEvent.setup()
    const { stores, block, had } = openSpeech()
    const was = block.audience.kind === 'theseStudents' ? block.audience.studentIds.length : 0

    await user.click(screen.getByRole('button', { name: copyFor.panel.students }))
    await user.click(aChild())
    await user.click(screen.getByRole('button', { name: common.save }))
    // Named by the day the block was opened from, which is a Tuesday, and offered both ways.
    expect(
      screen.getByRole('button', { name: copyFor.panel.thisWeekdayOnward('Tuesday') }),
    ).toBeTruthy()
    await user.click(screen.getByRole('button', { name: copyFor.panel.thisWeekday('Tuesday') }))

    const after = loaded(stores.gradebook)
    const original = after.timeBlocks[block.id]
    expect(original?.when.repeats).toEqual({
      kind: 'weekdays',
      days: [1, 3, 4, 5],
      every: 1,
      unit: 'weeks',
    })
    expect(original?.when.except).not.toContain('2026-09-15')
    expect(
      original?.audience.kind === 'theseStudents' ? original.audience.studentIds.length : 0,
    ).toBe(was)
    const [fresh] = Object.values(after.timeBlocks).filter((b) => !had.has(b.id))
    expect(fresh?.when.repeats).toEqual({ kind: 'weekdays', days: [2], every: 1, unit: 'weeks' })
    expect(
      fresh?.audience.kind === 'theseStudents' ? fresh.audience.studentIds.length : 0,
    ).toBeGreaterThan(was)
  })

  it('saves straight through once the days have changed, with nothing to choose between', async () => {
    // The rhythm is what "this Tuesday" is measured against, so a teacher who has just
    // changed the days is editing the series and there is nothing left to scope.
    const user = userEvent.setup()
    const { stores, block } = openSpeech()

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: common.save }))

    // Saved outright: no popover, and the block itself took the change.
    expect(screen.queryByText(copyFor.panel.justThisOne)).toBeNull()
    const after = loaded(stores.gradebook)
    expect(after.timeBlocks[block.id]?.when.except).not.toContain('2026-09-15')
  })
})
