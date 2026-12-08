import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { ScheduledBlock, ScheduledDay } from '@/domain/compute'
import { calendarDate, timeOfDay } from '@/domain/dates'
import { newId } from '@/domain/ids'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { atScale, PX_PER_MINUTE } from '@/ui/calendar/calendar-geometry'
import { WeekGrid } from '@/ui/calendar/week-grid'

// What a block says, and at what size it stops saying it.
//
// A block is as tall as it is long, so how much of itself it can print is decided by the
// clock. Under a line of its own text it prints nothing -- the alternative was a name cut
// through the middle of its letters by the block's own bottom edge -- and the hover is
// where the words go instead.
//
// The grid is rendered directly rather than through CalendarView, because the case this is
// about is a ten-minute lesson and the fixture's timetable has none: built here, the short
// block is genuinely short and the test cannot pass by accident.

const block = (
  start: string,
  end: string,
  extra: Partial<ScheduledBlock> = {},
): ScheduledBlock => ({
  blockId: newId.timeBlock(`${start}-${end}`),
  start: timeOfDay(start),
  end: timeOfDay(end),
  minutes: 0,
  title: 'Math',
  topic: { label: 'Math' },
  place: 'here',
  teacher: 'withThem',
  planner: 'include',
  adults: [],
  who: { kind: 'wholeClass' },
  ...extra,
})

const day = (blocks: readonly ScheduledBlock[]): ScheduledDay => ({
  sectionId: newId.section('s'),
  date: calendarDate('2026-09-14'),
  source: { kind: 'usual', cycleName: '' },
  drawsAs: undefined,
  classBlocks: blocks,
  outBlocks: [],
  groupBlocks: [],
  ownBlocks: [],
  allInClass: [],
  elsewhere: [],
})

const noSelection = {
  has: () => false,
  hasAnyOf: () => false,
  size: 0,
  all: [],
  only: () => undefined,
  add: () => undefined,
  toggle: () => undefined,
  replaceAll: () => undefined,
  clear: () => undefined,
}

function setup(blocks: readonly ScheduledBlock[]) {
  // The floor scale, which is what jsdom measures its way to: a minute is 1.55 pixels, so
  // ten minutes is fifteen and an hour is ninety-three.
  const window = atScale({ from: 8 * 60, to: 15 * 60 }, PX_PER_MINUTE)
  render(
    <TooltipProvider delayDuration={0}>
      <WeekGrid
        days={[day(blocks)]}
        pane={{ current: null }}
        window={window}
        chosen={noSelection}
        onPick={() => undefined}
      />
    </TooltipProvider>,
  )
}

// The block as the eye meets it, rather than as the document holds it: a name kept only for
// a screen reader is sr-only, which is what a blank block leaves behind.
const printsItsName = (name: string) =>
  screen
    .getAllByRole('button', { name: new RegExp(`^${name}`) })
    .some((b) => b.querySelector('span.sr-only') === null)

describe('a block too short for its own name', () => {
  it('prints nothing, where an hour prints everything', () => {
    setup([block('09:00', '09:10', { title: 'Recess' }), block('10:00', '11:00')])

    // Fifteen pixels against the twenty-two the name wants: blank.
    expect(printsItsName('Recess')).toBe(false)
    // And the same gate is a gate rather than a blanket -- an hour is ninety-three pixels.
    expect(printsItsName('Math')).toBe(true)
  })

  it('is still a button a screen reader can announce', () => {
    setup([block('09:00', '09:10', { title: 'Recess' })])
    // The name is in the document even where the box does not draw it, so the block is
    // reachable and the tour can find it. See the sr-only span in week-grid's Block.
    expect(screen.getByRole('button', { name: /^Recess/ })).toBeTruthy()
  })

  it('says the whole of itself on hover', async () => {
    const user = userEvent.setup()
    setup([
      block('09:00', '09:10', {
        title: 'Recess',
        note: 'wet play indoors',
        adults: [{ id: newId.adult('a'), name: 'Ms Ruiz', symbol: '🧑' }],
      }),
    ])

    await user.hover(screen.getByRole('button', { name: /^Recess/ }))
    const card = await screen.findByRole('tooltip')
    expect(card.textContent).toContain('Recess')
    expect(card.textContent).toContain('9:00–9:10')
    expect(card.textContent).toContain('wet play indoors')
    // Named, not drawn: the symbol the face uses does not come to the card.
    expect(card.textContent).toContain('Ms Ruiz')
    expect(card.textContent).not.toContain('🧑')
  })
})
