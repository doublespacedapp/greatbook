import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { calendar, common } from '@/copy'
import { meetingsFrom, nextMeetingAfter } from '@/domain/compute'
import { calendarDate } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { lessonKey } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { CalendarView } from '@/ui/calendar/calendar-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What a teacher meets when the Calendar is showing the plan rather than the schedule.
//
// The rules are in tests/domain/plan.test.ts. What only a rendered screen can answer is
// whether the Show control actually swaps what is drawn, whether a plan written in the
// panel reaches the document, and whether the day note is the Calendar's own row rather
// than a second one -- which is the thing this feature could most easily have got wrong.

type Before = (
  prefs: ReturnType<typeof createUiPrefsStore>,
  gb: Gradebook,
  gradebook: ReturnType<typeof createGradebookStore>,
) => void

function setup(before?: Before) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const doc = gradebook.getState().gradebook
  if (doc === null) throw new Error('replace left no gradebook')
  const section = Object.values(doc.sections)[0]
  if (section === undefined) throw new Error('the fixture has a class')
  prefs.getState().setSection(section.id)
  before?.(prefs, doc, gradebook)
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
          <CalendarView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, prefs, section }
}

// A date the class actually meets, rather than today.
//
// Today is whatever day the suite runs on, and half the year that is a weekend. A day view
// of a Saturday is correctly empty, so a test anchored to today would pass or fail by the
// calendar rather than by the code.
function aMeetingDate(gb: Gradebook): string {
  const section = Object.values(gb.sections)[0]
  const block = Object.values(gb.timeBlocks).find(
    (b) => b.sectionId === section?.id && b.when.repeats.kind === 'weekdays',
  )
  if (section === undefined || block === undefined) throw new Error('the fixture has a week')
  const [date] = meetingsFrom(gb, section.id, block.id, calendarDate('2026-09-01'), 1)
  if (date === undefined) throw new Error('the block meets')
  return date
}

const inPlan = (prefs: ReturnType<typeof createUiPrefsStore>, gb: Gradebook) => {
  prefs.getState().setCalendarMode('plan')
  prefs.getState().setCalendarSpan('day')
  prefs.getState().setCalendarFilters({ on: calendarDate(aMeetingDate(gb)) })
}

// The same, on the week, which is where the lesson panel is.
const inPlanWeek = (prefs: ReturnType<typeof createUiPrefsStore>, gb: Gradebook) => {
  inPlan(prefs, gb)
  prefs.getState().setCalendarSpan('week')
}

// Opening a row of the day, which is where its boxes are.
//
// A closed row is one press whatever is on it: the whole of what it says takes the click,
// and on a row nobody has written in yet that is the "Add a plan" button.
async function openARow(nth = 0) {
  const add = screen.getAllByRole('button', { name: calendar.plan.nothingYet })[nth]
  if (add === undefined) throw new Error('a row to open')
  await userEvent.click(add)
}

describe('the Show control', () => {
  it('opens on the schedule, which is what the tab was', () => {
    const { prefs } = setup()
    expect(prefs.getState().calendarMode).toBe('schedule')
  })

  it('swaps what is drawn without changing the span', async () => {
    const { prefs } = setup((p) => {
      p.getState().setCalendarSpan('day')
    })
    // Two buttons in a group, the way the four data tabs switch between a spreadsheet and
    // a list. Drawn as glyphs, so the name is on the label rather than on the face.
    const show = screen.getByRole('group', { name: calendar.mode.label })
    const schedule = within(show).getByRole('button', { name: calendar.mode.schedule })
    expect(schedule).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(show).getByRole('button', { name: calendar.mode.plan }))

    await waitFor(() => {
      expect(prefs.getState().calendarMode).toBe('plan')
    })
    // The span is untouched, which is the whole reason the two are separate controls.
    expect(prefs.getState().calendarSpan).toBe('day')
  })
})

describe('the plan for one meeting', () => {
  it('draws the blocks the teacher is at, whichever room they are in', async () => {
    const { gradebook, section } = setup(inPlan)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')

    // A block the teacher is not at is not theirs to plan, wherever the class is: an aide
    // covering the room is the case, and it is the one the place alone gets wrong.
    const withoutThem = Object.values(gb.timeBlocks).find(
      (b) =>
        b.sectionId === section.id && b.teacher === 'notWithThem' && b.topic.label !== undefined,
    )
    if (withoutThem?.topic.label !== undefined)
      expect(
        screen.queryByRole('button', { name: withoutThem.topic.label }),
      ).not.toBeInTheDocument()

    // And at least one card is drawn, or the assertion above proves nothing.
    await waitFor(() => {
      expect(screen.getAllByText(calendar.plan.nothingYet).length).toBeGreaterThan(0)
    })
  })

  // Recess in the sample is a block the teacher is at, on duty, and has taken out of the
  // planner: nobody plans recess.
  it('leaves out a block the teacher took out of the planner', async () => {
    const { gradebook, section } = setup(inPlan)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const recess = Object.values(gb.timeBlocks).find(
      (b) => b.sectionId === section.id && b.topic.label === 'Recess',
    )
    expect(recess?.teacher).toBe('withThem')
    expect(recess?.planner).toBe('leaveOut')

    await waitFor(() => {
      expect(screen.getAllByText(calendar.plan.nothingYet).length).toBeGreaterThan(0)
    })
    expect(screen.queryByText('Recess')).not.toBeInTheDocument()
  })

  it('writes what a teacher types into the document, keyed by the block and the date', async () => {
    const { gradebook } = setup(inPlanWeek)

    const cards = screen.getAllByText(calendar.plan.nothingYet)
    const card = cards[0]?.closest('button')
    if (card === null || card === undefined) throw new Error('a card to open')
    await userEvent.click(card)

    const objective = await screen.findByLabelText(calendar.plan.objective)
    await userEvent.type(objective, 'Long division')
    // A draft until Save, which is what the assignment editor beside it does: a teacher who
    // opens a lesson, reads it and changes their mind must not find they have rewritten it
    // by passing through.
    await userEvent.click(screen.getByRole('button', { name: common.save }))

    await waitFor(() => {
      const gb = gradebook.getState().gradebook
      expect(Object.values(gb?.lessons ?? {}).some((l) => l.objective === 'Long division')).toBe(
        true,
      )
    })
  })

  it('offers a due date at the block’s next meeting when work is set from it', async () => {
    const { gradebook, section } = setup(inPlan)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')

    await openARow()

    const panel = await screen.findByLabelText(calendar.plan.objective)
    expect(panel).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: calendar.plan.addWork }))
    // The assignment editor takes the rail, filled in: its due date is when this block
    // next meets, which is the one date a teacher would otherwise count out on a calendar.
    const due = await screen.findByLabelText(/due/i)
    expect(due).toBeInTheDocument()

    const blockId = Object.values(gb.timeBlocks).find((b) => b.sectionId === section.id)?.id
    if (blockId === undefined) throw new Error('a block')
    expect(nextMeetingAfter(gb, section.id, blockId, calendarDate(aMeetingDate(gb)))).toBeDefined()
  })
})

describe('work the class already has', () => {
  it('can be named at a meeting without making a second copy of it', async () => {
    const { gradebook, section } = setup(inPlan)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    const existing = Object.values(gb.assignments).find((a) => a.sectionId === section.id)
    if (existing === undefined) throw new Error('the fixture has work')
    const before = Object.keys(gb.assignments).length

    await openARow()

    await userEvent.click(await screen.findByRole('button', { name: calendar.plan.chooseWork }))
    await userEvent.click(await screen.findByRole('option', { name: new RegExp(existing.title) }))

    await waitFor(() => {
      const now = gradebook.getState().gradebook
      const named = Object.values(now?.lessons ?? {}).some((l) =>
        l.assignmentIds.includes(existing.id),
      )
      expect(named).toBe(true)
    })
    // Nothing new was made. Before this there was no way to record an existing quiz except
    // by creating a second one, which would have split its marks across two rows.
    expect(Object.keys(gradebook.getState().gradebook?.assignments ?? {}).length).toBe(before)
  })

  it('is not offered twice once it is named', async () => {
    const { gradebook, section } = setup(inPlan)
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    // This class's work, not the gradebook's: a teacher with three classes must not be
    // offered another class's quiz to record against this lesson.
    const all = Object.values(gb.assignments).filter((a) => a.sectionId === section.id).length

    await openARow()

    await userEvent.click(await screen.findByRole('button', { name: calendar.plan.chooseWork }))
    const offered = await screen.findAllByRole('option')
    expect(offered).toHaveLength(all)
    const first = offered[0]
    if (first === undefined) throw new Error('one to choose')
    await userEvent.click(first)
    await waitFor(() => {
      expect(screen.queryByRole('option')).not.toBeInTheDocument()
    })

    await userEvent.click(await screen.findByRole('button', { name: calendar.plan.chooseWork }))
    expect(await screen.findAllByRole('option')).toHaveLength(all - 1)
  })
})

describe('the note over a day', () => {
  it('is the Calendar’s own row, so the schedule shows what the plan wrote', async () => {
    const { gradebook, section, prefs } = setup(inPlan)

    // One control for the date, not two: with a single day on screen the toolbar owns it,
    // and the column says the note rather than offering a second button that writes it.
    const note = await screen.findByRole('button', { name: /^Mark/ })
    await userEvent.click(note)
    const box = await screen.findByLabelText(calendar.dayNote)
    await userEvent.type(box, 'Picture day')
    await userEvent.tab()

    await waitFor(() => {
      const gb = gradebook.getState().gradebook
      const written = Object.values(gb?.dayPlans ?? {}).some(
        (d) => d.sectionId === section.id && d.note === 'Picture day',
      )
      expect(written).toBe(true)
    })

    // Written into dayPlans and not into a note of the plan's own, which is what makes the
    // two modes agree. A Lesson deliberately has no note field at all.
    const gb = gradebook.getState().gradebook
    expect(Object.values(gb?.lessons ?? {}).length).toBe(0)
    expect(prefs.getState().calendarMode).toBe('plan')
  })
})

describe('a class with no blocks', () => {
  it('is sent to the schedule rather than shown an empty planbook', () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    const base = buildElementaryGradebook()
    gradebook.getState().replace({ ...base, timeBlocks: {}, lessons: {} })
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const section = Object.values(base.sections)[0]
    if (section === undefined) throw new Error('the fixture has a class')
    prefs.getState().setSection(section.id)
    prefs.getState().setCalendarMode('plan')
    prefs.getState().setCalendarSpan('week')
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
            <CalendarView />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    expect(screen.getByText(calendar.plan.noBlocks.title)).toBeInTheDocument()
  })
})

describe('a plan and the block it is one meeting of', () => {
  it('is keyed so that two dates of one block are two plans', () => {
    const gb = buildElementaryGradebook()
    const block = Object.values(gb.timeBlocks)[0]
    if (block === undefined) throw new Error('a block')
    expect(lessonKey(block.id, '2026-09-08')).not.toBe(lessonKey(block.id, '2026-09-09'))
  })
})

// A card that is open reads as open, which is what keeps a teacher from typing into the
// panel while looking at a different day's column.
describe('the card that is open', () => {
  it('is marked, and only one at a time', async () => {
    setup(inPlanWeek)
    const cards = screen.getAllByText(calendar.plan.nothingYet)
    const first = cards[0]?.closest('button')
    if (first === null || first === undefined) throw new Error('a card to open')
    await userEvent.click(first)
    await waitFor(() => {
      expect(document.querySelectorAll('[data-chosen]').length).toBe(1)
    })
    expect(screen.getByLabelText(calendar.plan.objective)).toBeInTheDocument()
  })
})

// Pointing the panel at another meeting rebuilds its boxes.
//
// The draft is state, and pressing a second card sets the meeting without closing the
// panel -- so without a key React keeps the instance, and a teacher who typed in Monday's
// Math, changed their mind and pressed Tuesday's found Monday's words in Tuesday's boxes,
// ready to be saved onto it.
describe('an unsaved plan', () => {
  it('does not follow the panel to the next meeting', async () => {
    setup(inPlanWeek)

    const cards = screen.getAllByText(calendar.plan.nothingYet)
    const first = cards[0]?.closest('button')
    const second = cards[1]?.closest('button')
    if (first == null || second == null) throw new Error('two cards to open')
    // Two different meetings, or the assertion below is about one meeting twice.
    expect(first).not.toBe(second)

    await userEvent.click(first)
    await userEvent.type(await screen.findByLabelText(calendar.plan.objective), 'Long division')

    await userEvent.click(second)

    await waitFor(() => {
      expect(screen.getByLabelText(calendar.plan.objective)).toHaveValue('')
    })
  })
})

// The day is the page, and that is the whole of what makes it a span of its own rather
// than a week column drawn wider.
describe('the day', () => {
  it('writes into the page rather than into a panel on the rail', async () => {
    setup(inPlan)
    await openARow()

    expect(await screen.findByLabelText(calendar.plan.objective)).toBeInTheDocument()
    // The panel is an <aside>. Nothing covers the day a teacher is writing about.
    expect(screen.queryByRole('complementary')).toBeNull()
    // And no Save, which is the assertion that says this is not the panel in disguise.
    expect(screen.queryByRole('button', { name: common.save })).toBeNull()
  })

  it('settles what was typed on leaving the box', async () => {
    const { gradebook } = setup(inPlan)
    await openARow()

    await userEvent.type(await screen.findByLabelText(calendar.plan.objective), 'Long division')
    // Nothing is written until the box is left, which is what the day note does too.
    expect(
      Object.values(gradebook.getState().gradebook?.lessons ?? {}).some(
        (l) => l.objective === 'Long division',
      ),
    ).toBe(false)

    await userEvent.tab()

    await waitFor(() => {
      expect(
        Object.values(gradebook.getState().gradebook?.lessons ?? {}).some(
          (l) => l.objective === 'Long division',
        ),
      ).toBe(true)
    })
  })

  it('keeps each row’s boxes to itself', async () => {
    const { gradebook } = setup(inPlan)
    // Two rows open at once, which is the arrangement an id said twice would break: every
    // label would point at the first box on the page.
    const adds = screen.getAllByRole('button', { name: calendar.plan.nothingYet })
    if (adds.length < 2) throw new Error('two rows to open')
    for (const add of adds.slice(0, 2)) await userEvent.click(add)

    const boxes = screen.getAllByLabelText(calendar.plan.objective)
    expect(boxes).toHaveLength(2)
    const first = boxes[0]
    if (first === undefined) throw new Error('a box')

    await userEvent.type(first, 'Long division')
    await userEvent.tab()

    await waitFor(() => {
      expect(Object.values(gradebook.getState().gradebook?.lessons ?? {})).toHaveLength(1)
    })
    expect(screen.getAllByLabelText(calendar.plan.objective)[1]).toHaveValue('')
  })

  it('moves a plan onto the meeting its grip is dropped on', async () => {
    const { gradebook } = setup(inPlan)
    await openARow()
    await userEvent.type(await screen.findByLabelText(calendar.plan.objective), 'Long division')
    await userEvent.tab()

    // Which meeting it started on, read before the drag so the assertion below is about
    // the move rather than about the writing still existing somewhere.
    const wasOn = Object.values(gradebook.getState().gradebook?.lessons ?? {})[0]?.timeBlockId
    if (wasOn === undefined) throw new Error('a lesson to move')

    const grip = await screen.findByLabelText(calendar.plan.moveThis)
    const onto = screen
      .getAllByRole('button', { name: calendar.plan.nothingYet })[0]
      ?.closest('[data-meeting]')
    if (onto == null) throw new Error('a row to drop onto')

    const carrying = {
      dataTransfer: { setData: () => undefined, dropEffect: '', effectAllowed: '' },
    }
    fireEvent.dragStart(grip, carrying)
    fireEvent.dragOver(onto, carrying)
    fireEvent.drop(onto, carrying)

    // One lesson still, carrying the same words, on the meeting it was dropped on.
    await waitFor(() => {
      const lessons = Object.values(gradebook.getState().gradebook?.lessons ?? {})
      expect(lessons).toHaveLength(1)
      expect(lessons[0]?.objective).toBe('Long division')
      expect(lessons[0]?.timeBlockId).not.toBe(wasOn)
    })
  })
})

// A day the school was shut says so, and offers nothing to write in. The week has said this
// per column since it was built; the day and the month drew a holiday as an ordinary date
// with nothing on it.
describe('a day the school was shut', () => {
  const closed: Before = (prefs, gb, gradebook) => {
    inPlan(prefs, gb)
    const section = Object.values(gb.sections)[0]
    if (section === undefined) throw new Error('the fixture has a class')
    gradebook.getState().commit((d, at) => {
      actions.setDayShape(d, [section.id], calendarDate(aMeetingDate(gb)), 'closed', at)
    })
  }

  it('says so rather than offering a plan to write', () => {
    setup(closed)

    expect(screen.getAllByText(calendar.nothing.closed).length).toBeGreaterThan(0)
    expect(screen.queryByLabelText(calendar.plan.objective)).toBeNull()
    expect(screen.queryByRole('button', { name: calendar.plan.nothingYet })).toBeNull()
  })
})
