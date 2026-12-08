import { describe, expect, it } from 'vitest'

import type { ScheduledBlock, ScheduledDay } from '@/domain/compute'
import { timeOfDay } from '@/domain/dates'
import { newId } from '@/domain/ids'
import {
  PX_PER_MINUTE,
  SNAP_MINUTES,
  columnsBetween,
  hoursIn,
  lanesFor,
  minutesAt,
  spanFromDrag,
  atScale,
  blockBox,
  dayText,
  gridShape,
  outsideWindow,
  weekText,
  windowFor,
} from '@/ui/calendar/calendar-geometry'
import { blockHint } from '@/ui/calendar/day-words'

// The arithmetic behind the week grid, which is the half of dragging a test can reach.
//
// jsdom has no layout: getBoundingClientRect answers zero for everything, so a test that
// pressed and moved a pointer would measure nothing and pass whatever the sums did. The
// gesture is walked in a real browser by scripts/schedule-spans.mjs; the sums are here.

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

// A block belonging to another of the teacher's classes, which the window has to reach:
// asking to see one is asking to see when it is.
const elsewhere = (start: string, end: string): ScheduledDay['elsewhere'][number] => ({
  blockId: newId.timeBlock(`other-${start}-${end}`),
  sectionId: newId.section('other'),
  className: 'Reading B',
  start: timeOfDay(start),
  end: timeOfDay(end),
  title: 'Reading',
})

const day = (blocks: ScheduledBlock[], groups: ScheduledBlock[] = []): ScheduledDay => ({
  sectionId: newId.section('s'),
  date: '2026-09-14' as ScheduledDay['date'],
  source: { kind: 'nothingSetUp' },
  classBlocks: blocks,
  outBlocks: [],
  groupBlocks: groups,
  ownBlocks: [],
  allInClass: [],
  elsewhere: [],
  drawsAs: undefined,
})

// The school day, which is where every grid starts and ends unless something is outside it.
const SCHOOL_DAY = { from: 7 * 60 + 30, to: 15 * 60 + 30 }

describe('the visible day', () => {
  it('is the school day for a class whose blocks are all inside it', () => {
    // Never narrowed to the blocks. Trimming was tried and a window has to have a floor,
    // which meant growing it in a direction the blocks had not asked for: grown downward, a
    // class with one ten o'clock block opened on a window starting at five in the morning.
    const window = windowFor([day([block('08:40', '09:00'), block('14:20', '14:45')])])
    expect(window).toEqual(atScale(SCHOOL_DAY))
  })

  it('is the same hours for a class with one short block as for a full week', () => {
    // The shape that was worst before: one block, and a window six hours tall placed
    // wherever the arithmetic landed. Two classes could not be compared and neither grid was
    // where the teacher left it.
    expect(windowFor([day([block('10:00', '10:30')])])).toEqual(atScale(SCHOOL_DAY))
    expect(windowFor([day([block('13:00', '14:00')])])).toEqual(atScale(SCHOOL_DAY))
  })

  it('widens to the hour for a block outside the school day, and only at that end', () => {
    const early = windowFor([day([block('06:50', '07:20')])])
    expect(early.from).toBe(6 * 60)
    expect(early.to).toBe(SCHOOL_DAY.to)

    const late = windowFor([day([block('15:40', '16:10')])])
    expect(late.from).toBe(SCHOOL_DAY.from)
    expect(late.to).toBe(17 * 60)
  })

  it('falls back to the school day where there is nothing at all to bound it', () => {
    expect(windowFor([])).toEqual(atScale(SCHOOL_DAY))
  })

  it('is one window over the whole week, widened by whichever day reaches furthest', () => {
    // The week shares a window across its five days, so a Monday breakfast club and a
    // Friday after-school club both widen the same grid and every column stays aligned.
    const window = windowFor([day([block('06:30', '07:00')]), day([block('16:30', '17:00')])])
    expect(window.from).toBe(6 * 60)
    expect(window.to).toBe(17 * 60)
  })

  it('reaches another class meeting at an hour this one does not', () => {
    // The fault this holds: a teacher asking to see a class that meets before their own day
    // starts got nothing -- the window was built from this class's blocks alone, so the
    // borrowed block fell above its top edge and the Other classes button looked broken.
    //
    // Outside the school day at both ends, so the check cannot pass by accident: inside it,
    // every window is the school day and the elsewhere list would change nothing.
    const mine = day([block('09:00', '10:00')])
    expect(windowFor([mine]).from).toBe(SCHOOL_DAY.from)

    const window = windowFor([{ ...mine, elsewhere: [elsewhere('06:15', '07:00')] }])
    expect(window.from).toBe(6 * 60)
    expect(window.to).toBe(SCHOOL_DAY.to)
  })

  it('takes each end of the chosen hours on its own', () => {
    const base = windowFor([day([block('09:00', '10:00')])])

    // Only a start: the end keeps the default.
    const topOnly = gridShape(base, { from: 9 * 60 })
    expect([topOnly.clip.from, topOnly.clip.to]).toEqual([9 * 60, SCHOOL_DAY.to])

    // Only an end: the start keeps the default.
    const bottomOnly = gridShape(base, { to: 13 * 60 })
    expect([bottomOnly.clip.from, bottomOnly.clip.to]).toEqual([SCHOOL_DAY.from, 13 * 60])

    // Neither: the default, unclipped.
    const neither = gridShape(base, undefined)
    expect([neither.clip.from, neither.clip.to]).toEqual([SCHOOL_DAY.from, SCHOOL_DAY.to])
  })

  it('obeys the chosen hours exactly, without widening for a block outside them', () => {
    // The difference between a chosen bound and the default one. The default would widen to
    // 7:00 to hold this block; a chosen 9:00 does not, and the block is left out.
    const withEarly = day([block('07:10', '08:00'), block('09:00', '10:00')])
    expect(windowFor([withEarly]).from).toBe(7 * 60)

    const shape = gridShape(windowFor([withEarly]), { from: 9 * 60 })
    expect(shape.clip.from).toBe(9 * 60)
    expect(outsideWindow(shape, block('07:10', '08:00'))).toBe(true)
    expect(outsideWindow(shape, block('09:00', '10:00'))).toBe(false)
  })

  it('ignores a pair of hours the wrong way round', () => {
    // Obeying it means a window of no height and a grid of nothing at all.
    const base = windowFor([day([block('09:00', '10:00')])])
    const shape = gridShape(base, { from: 14 * 60, to: 9 * 60 })
    expect([shape.clip.from, shape.clip.to]).toEqual([SCHOOL_DAY.from, SCHOOL_DAY.to])
  })

  it('pads the drawn hours out to fill the pane, without widening what may be drawn', () => {
    // Five chosen hours in a pane nine hours tall. The grid rules nine so the page is not
    // left two thirds blank, and still lets nothing be drawn outside the five.
    const base = windowFor([day([block('09:00', '10:00')])])
    const chosen = { from: 9 * 60, to: 14 * 60 }
    const shape = gridShape({ ...base, px: 1 }, chosen, 9 * 60)

    expect(shape.to - shape.from).toBe(9 * 60)
    expect([shape.clip.from, shape.clip.to]).toEqual([chosen.from, chosen.to])
    // Downward first, because a day is read from its start.
    expect(shape.to).toBe(18 * 60)
    expect(shape.from).toBe(chosen.from)
  })

  it('pads upward too once the day has run out below', () => {
    const base = windowFor([day([block('09:00', '10:00')])])
    const shape = gridShape({ ...base, px: 1 }, { from: 20 * 60, to: 23 * 60 }, 8 * 60)
    expect(shape.to).toBe(24 * 60)
    expect(shape.from).toBe(16 * 60)
    expect([shape.clip.from, shape.clip.to]).toEqual([20 * 60, 23 * 60])
  })

  it('never pads a window that already fills the pane', () => {
    const base = windowFor([day([block('09:00', '10:00')])])
    const shape = gridShape({ ...base, px: 1 }, undefined, 60)
    expect([shape.from, shape.to]).toEqual([SCHOOL_DAY.from, SCHOOL_DAY.to])
  })

  it('redraws a block that reaches in from outside at the boundary', () => {
    // The fault this holds: placed at its real start, a block from 7:10 on a grid starting at
    // 9:00 sat at a negative offset, so the browser drew it above the grid and the pane cut
    // off its first line -- which is its name.
    const base = windowFor([day([block('07:10', '10:00')])])
    const shape = gridShape({ ...base, px: 1 }, { from: 9 * 60 })

    const box = blockBox(shape, block('07:10', '10:00'))
    expect(box.top).toBe(0)
    expect(box.height).toBe(60)
  })

  it('rules the whole hours rather than the top edge', () => {
    // A window starting at half past would otherwise be ruled at 8:30, 9:30, 10:30, which
    // is a set of times nobody was looking for.
    expect(hoursIn(atScale({ from: 8 * 60 + 30, to: 11 * 60 }))).toEqual([9 * 60, 10 * 60, 11 * 60])
  })
})

describe('where a drag is', () => {
  // The scale is part of the window now, so a drag reads the pointer against the size the
  // grid is actually drawn at rather than against the one constant it used to assume.
  const window = atScale({ from: 8 * 60, to: 15 * 60 })

  it('reads a pointer offset as a time, snapped to five minutes', () => {
    // One hour down from the top of an eight o'clock window is nine o'clock.
    expect(minutesAt(window, 60 * PX_PER_MINUTE)).toBe(9 * 60)
    // And anything between snaps to the nearest five.
    expect(minutesAt(window, 63 * PX_PER_MINUTE)).toBe(9 * 60 + 5)
    expect(minutesAt(window, 61 * PX_PER_MINUTE)).toBe(9 * 60)
  })

  it('stops at the ends of the day rather than running off them', () => {
    expect(minutesAt(window, -500)).toBe(window.from)
    expect(minutesAt(window, 100000)).toBe(window.to)
  })

  it('puts the two ends in order whichever way the drag went', () => {
    expect(spanFromDrag(window, 10 * 60, 9 * 60)).toEqual({ from: 9 * 60, to: 10 * 60 })
    expect(spanFromDrag(window, 9 * 60, 10 * 60)).toEqual({ from: 9 * 60, to: 10 * 60 })
  })

  it('gives a drag that barely moved a block a teacher can see and grab', () => {
    const span = spanFromDrag(window, 9 * 60, 9 * 60)
    expect(span.to - span.from).toBe(SNAP_MINUTES)
  })

  it('keeps that floor inside the day at the very bottom', () => {
    const span = spanFromDrag(window, window.to, window.to)
    expect(span.to).toBeLessThanOrEqual(window.to)
    expect(span.to - span.from).toBe(SNAP_MINUTES)
  })

  // A padded grid: nine hours ruled, three of them drawable. The drag has to answer in the
  // three, not the nine.
  //
  // The fault these hold: the drag read the pointer against the padded bounds, so a press in
  // the empty hours below the chosen ones came back as a real time, the ghost was drawn there
  // at full size, and saving made a block outside the clip -- which nothing draws, on any
  // span. The grid is the only way to a block, so it could not be pressed or edited again
  // until the hours were widened.
  const padded = { ...atScale({ from: 9 * 60, to: 18 * 60 }), clip: { from: 9 * 60, to: 12 * 60 } }

  it('answers inside the drawable hours, not the padded ones', () => {
    // Four hours down is one o'clock, which is in the padding. It comes back as noon.
    expect(minutesAt(padded, 4 * 60 * PX_PER_MINUTE)).toBe(12 * 60)
    expect(minutesAt(padded, 100000)).toBe(padded.clip.to)
    expect(minutesAt(padded, -500)).toBe(padded.clip.from)
    // And a pointer inside them still reads straight through.
    expect(minutesAt(padded, 60 * PX_PER_MINUTE)).toBe(10 * 60)
  })

  it('never grows a barely-moved drag past the drawable hours', () => {
    const span = spanFromDrag(padded, padded.clip.to, padded.clip.to)
    expect(span.to).toBeLessThanOrEqual(padded.clip.to)
    expect(span.from).toBeGreaterThanOrEqual(padded.clip.from)
    expect(span.to - span.from).toBe(SNAP_MINUTES)
  })
})

describe('blocks sharing a minute', () => {
  const lanesOf = (bs: ReturnType<typeof block>[]) => {
    const lanes = lanesFor(bs)
    return bs.map((b) => {
      const lane = lanes.get(b.blockId)
      return lane === undefined ? 'missing' : `${String(lane.index)}/${String(lane.of)}`
    })
  }

  it('gives a block with nothing beside it the whole width', () => {
    expect(lanesOf([block('09:00', '10:00')])).toEqual(['0/1'])
  })

  it('leaves blocks in a row at full width, one after another', () => {
    // Touching is not overlapping: a block ending as the next begins is two blocks in a
    // row, and neither gives up any width for the other.
    expect(lanesOf([block('09:00', '10:00'), block('10:00', '11:00')])).toEqual(['0/1', '0/1'])
  })

  it('halves two that overlap', () => {
    // The case that was drawn as a pile: an assembly and the block it displaced in the
    // same minute, one name over the other.
    expect(lanesOf([block('09:00', '10:00'), block('09:30', '10:30')])).toEqual(['0/2', '1/2'])
  })

  it('thirds three, and keeps the one that spans them on the left', () => {
    expect(
      lanesOf([block('09:00', '12:00'), block('09:30', '10:30'), block('10:00', '11:00')]),
    ).toEqual(['0/3', '1/3', '2/3'])
  })

  it('reuses a lane down a chain rather than narrowing everything in it', () => {
    // B overlaps A and C overlaps B, but A and C do not overlap. One cluster, so one width
    // for all three -- and C takes A's lane back, because A has finished by the time C
    // starts. Two lanes are enough for three blocks, and narrowing them to thirds would
    // waste a third of the column to no purpose.
    expect(
      lanesOf([block('09:00', '10:00'), block('09:45', '10:45'), block('10:30', '11:30')]),
    ).toEqual(['0/2', '1/2', '0/2'])
  })

  it('starts a new cluster once nothing is still running', () => {
    expect(
      lanesOf([block('09:00', '10:00'), block('09:30', '10:30'), block('11:00', '12:00')]),
    ).toEqual(['0/2', '1/2', '0/1'])
  })

  it('puts a group in a lane of its own beside the block it sits inside', () => {
    // The case this replaced: a reading group on the rug during Reading. It falls out of
    // the same arithmetic rather than needing a rule of its own.
    const reading = block('10:20', '11:25')
    const group = block('10:20', '11:05', {
      who: { kind: 'theseStudents', students: [], names: ['Maya'] },
    })
    expect(lanesOf([reading, group])).toEqual(['0/2', '1/2'])
  })
})

describe('a block that something else happens during', () => {
  // How far each block's box reaches across the lanes, which is one for almost everything
  // and more for a block whose colour has to carry on behind what is happening inside it.
  const spansOf = (bs: ReturnType<typeof block>[]) => {
    const lanes = lanesFor(bs)
    return bs.map((b) => lanes.get(b.blockId)?.spans ?? 0)
  }

  it('reaches behind the shorter block inside it', () => {
    // The reading group on the rug during Reading. Side by side these were two boxes of the
    // same height class with nothing but the times to say which was the setting for which.
    expect(spansOf([block('10:20', '11:25'), block('10:20', '11:05')])).toEqual([2, 1])
  })

  it('reaches behind two of them at once, with no bare card between', () => {
    expect(
      spansOf([block('09:00', '12:00'), block('09:30', '10:30'), block('09:45', '11:00')]),
    ).toEqual([3, 1, 1])
  })

  it('leaves a clash alone, because neither is the setting for the other', () => {
    // Nine to ten and half nine to half ten. Two lessons at one time is a clash, and half
    // the width each is the honest drawing of it.
    expect(spansOf([block('09:00', '10:00'), block('09:30', '10:30')])).toEqual([1, 1])
  })

  it('leaves two running exactly the same hour alone', () => {
    // Neither contains the other under any reading, so neither reaches behind the other --
    // and a rule that let it would have them each reach behind the other.
    expect(spansOf([block('09:00', '10:00'), block('09:00', '10:00')])).toEqual([1, 1])
  })
})

describe('which columns a drag sideways has crossed', () => {
  // Five columns two hundred pixels wide, the first starting at a hundred. The numbers are
  // the column's, not the track inside it: that is the whole of what went wrong -- see the
  // note on columnsBetween.
  const slots = [0, 1, 2, 3, 4]
  const LEFT = 100
  const WIDE = 200
  const crossed = (startedIn: number, clientX: number) =>
    columnsBetween(slots, startedIn, LEFT + startedIn * WIDE, WIDE, clientX)

  it('stays in the column it began in until the pointer leaves it', () => {
    // Every one of these is inside Monday, and the last is a pixel short of Tuesday.
    expect(crossed(0, 100)).toEqual([0])
    expect(crossed(0, 180)).toEqual([0])
    // The half that used to round up. A press in the right half of a column reported a
    // column already crossed before the pointer had moved at all.
    expect(crossed(0, 210)).toEqual([0])
    expect(crossed(0, 299)).toEqual([0])
  })

  it('does the same in a column that is not the first one', () => {
    // The seam that flooring the travel only moved rather than removed: measured from the
    // start column's own edge, a press near the left of Wednesday and a nudge left gave a
    // negative fraction and picked up Tuesday, with the pointer still plainly in Wednesday.
    expect(crossed(2, 520)).toEqual([2])
    expect(crossed(2, 501)).toEqual([2])
    expect(crossed(2, 699)).toEqual([2])
    // And one pixel the other side of each edge is the neighbour, both ways.
    expect(crossed(2, 499)).toEqual([1, 2])
    expect(crossed(2, 700)).toEqual([2, 3])
  })

  it('counts one column of travel as one column', () => {
    expect(crossed(0, 300)).toEqual([0, 1])
    expect(crossed(0, 520)).toEqual([0, 1, 2])
  })

  it('reads backwards as well as forwards', () => {
    expect(crossed(2, 320)).toEqual([1, 2])
    expect(crossed(2, 120)).toEqual([0, 1, 2])
  })

  it('stops at the ends of the week however far the pointer goes', () => {
    expect(crossed(0, 5000)).toEqual([0, 1, 2, 3, 4])
    expect(crossed(2, -5000)).toEqual([0, 1, 2])
  })

  it('gives up rather than guessing when there is nothing to measure', () => {
    // Zero width is jsdom, and a column the week does not know about is a day nothing can
    // be drawn on. Either way the drag is the one column it started in.
    expect(columnsBetween(slots, 2, 500, 0, 900)).toEqual([2])
    expect(columnsBetween(slots, -1, 100, WIDE, 900)).toEqual([-1])
  })
})

// The rungs at which a block's own words drop off it.
//
// Nothing covered these until the name joined them, which is the one that had been missing:
// every other line was gated and the name was printed at any height, so a ten-minute lesson
// wrote its title through its own bottom edge.
describe('what a block has room to say', () => {
  const weekSteps = [1.0, 1.8, 2.6, 4.5]
  const daySteps = [2.4, 2.9, 3.6, 6.0]

  // The name is the last thing to go, at every step of both ladders. The times and the
  // students are not ordered against each other on purpose -- they gate different blocks,
  // since a block for some children never prints times -- so only the name is asserted.
  it('gives up its name last of all', () => {
    for (const px of weekSteps) {
      const w = weekText(atScale({ from: 8 * 60, to: 15 * 60 }, px))
      expect(w.showsName).toBeLessThan(w.showsTimes)
      expect(w.showsName).toBeLessThan(w.showsNames)
    }
    for (const px of daySteps) {
      const d = dayText(atScale({ from: 8 * 60, to: 15 * 60 }, px))
      expect(d.showsName).toBeLessThan(d.showsTimes)
      expect(d.showsName).toBeLessThan(d.showsNames)
      // The day has two name rungs: small and tight above showsName, full size above
      // showsFullName, and both below the height at which a second line joins them.
      expect(d.showsName).toBeLessThan(d.showsFullName)
      expect(d.showsFullName).toBeLessThan(d.showsTimes)
    }
  })

  it('asks for more room as the words grow', () => {
    const at = (px: number) => weekText(atScale({ from: 8 * 60, to: 15 * 60 }, px)).showsName
    expect(at(1.0)).toBeLessThan(at(1.8))
    expect(at(1.8)).toBeLessThan(at(2.6))
    // Above the top step nothing grows further: the ladder has three rungs, not one per
    // pixel.
    expect(at(4.5)).toBe(at(2.6))
  })

  it('leaves a ten-minute block on the week with no room for its name', () => {
    // The case the whole thing is for. At the floor scale a ten-minute block is fifteen
    // pixels and the name wants twenty-two, so the block is blank; an hour is ninety-three
    // and says everything.
    const window = atScale({ from: 8 * 60, to: 15 * 60 }, PX_PER_MINUTE)
    const words = weekText(window)
    expect(blockBox(window, block('09:00', '09:10')).height).toBeLessThan(words.showsName)
    expect(blockBox(window, block('09:00', '10:00')).height).toBeGreaterThan(words.showsNames)
  })
})

describe('what a block says on hover', () => {
  it('says every part of itself, in the order its face uses', () => {
    expect(
      blockHint(
        block('09:15', '10:00', {
          title: 'Math',
          symbol: '📐',
          note: 'bring protractors',
          teacher: 'notWithThem',
          comesRound: { every: 2, unit: 'weeks' },
          adults: [{ id: newId.adult('a'), name: 'Ms Ruiz', symbol: '🧑' }],
          who: { kind: 'theseStudents', students: [], names: ['Maya', 'Theo'] },
        }),
      ),
    ).toEqual([
      '📐 Math',
      '9:15–10:00',
      'Every other week',
      'Maya, Theo',
      // Named rather than drawn: the symbol on the face does not come to the card.
      'Ms Ruiz',
      'without you',
      'bring protractors',
    ])
  })

  it('says only what a plain block has', () => {
    expect(blockHint(block('09:00', '09:10'))).toEqual(['Math', '9:00–9:10'])
  })
})
