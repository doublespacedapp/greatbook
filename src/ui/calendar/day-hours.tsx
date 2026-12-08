import { Clock } from 'lucide-react'

import { calendar } from '@/copy'
import { type TimeOfDay, minutesOf } from '@/domain/dates'
import type { CalendarHours } from '@/store'

import { Field } from '../components/field'
import { TimeField } from '../components/time-field'
import { Button } from '../components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { formatTimeShort } from '../lib/format'
import { anchor } from '../tour/anchors'

// Which hours the grid draws, where the school day the app works out is the wrong one.
//
// The default takes the school day and widens it for anything outside, which is right for
// almost every class and wrong for the ones it is wrong for: a teacher whose club meets at
// seven, or whose afternoon is empty after one, had no way to say so. This is that way.
//
// A button over a popover rather than two boxes in the toolbar. A TimeField is two number
// boxes, an AM/PM pair, Now and Clear, and two of those is more than the toolbar has room
// for and more than a control used twice a year deserves of it.
//
// No state of its own. Each end is written the moment it reads as a time and cleared the
// moment it does not, so what the boxes show and what the grid is drawn on are the same
// thing -- a draft held here would be a second answer to the same question, and the
// teacher's own Clear would have to be undone in two places.
export function DayHours({
  hours,
  // The hours the grid is actually on, in minutes, which is what the button says once
  // either end has been set. Worked out by the tab, because only it holds the days the
  // default is derived from.
  shown,
  // How many blocks the chosen hours are leaving out. Zero in the ordinary case.
  hidden,
  onChange,
}: {
  hours: CalendarHours | undefined
  shown: { from: number; to: number }
  hidden: number
  onChange: (hours: CalendarHours | null) => void
}) {
  const set = (next: CalendarHours) => {
    // Nothing said at either end is nothing said: the key goes, and the class is back to
    // taking its hours from its blocks rather than pinned to whatever the default was on
    // the day a teacher opened this.
    if (next.from === undefined && next.to === undefined) {
      onChange(null)
      return
    }
    onChange(next)
  }

  // Only when both ends are set and crossed. One end alone cannot be backwards -- it is
  // measured against a default that is always a real day -- and windowFor ignores a crossed
  // pair rather than drawing a grid of no height.
  const backwards =
    hours?.from !== undefined &&
    hours.to !== undefined &&
    minutesOf(hours.to) <= minutesOf(hours.from)

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* The hours on the button once either end is set, so the one teacher who has changed
            them can see what the grid is on without opening anything. The word alone where
            they have not, because "7:30 AM-3:30 PM" on every install would be the widest
            thing in the toolbar saying the least. */}
        {/* The count's own words are on the button's accessible name rather than in a hover:
            a bare red 11 reads as a number to anyone who can see it and as nothing at all to
            a screen reader, and a hover inside a popover trigger is a second thing for one
            press to mean. */}
        <Button
          variant={hours === undefined ? 'outline' : 'default'}
          size="sm"
          aria-label={hidden === 0 ? undefined : calendar.hours.hiding(hidden)}
          {...anchor('calendar-hours')}
        >
          <Clock />
          {hours === undefined
            ? calendar.hours.button
            : `${formatTimeShort(asTime(shown.from))}–${formatTimeShort(asTime(shown.to))}`}
          {/* What the hours are leaving out, on the button rather than beside it.
              Beside it, as a sentence, it was the widest thing in the toolbar and pushed Add
              block onto a second row. The count is the information; which noun it counts is
              on the hover, and the popover it opens says the rest. */}
          {hidden === 0 ? null : (
            <span className="bg-destructive rounded-full px-1.5 py-0.5 text-xs leading-none font-semibold text-white">
              {hidden}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      {/* Sized to its contents, with a floor: a whole TimeField is two number boxes, the
          AM/PM pair, Now and Clear on one line, and at a fixed w-72 the last of those hung
          outside the card. */}
      <PopoverContent align="end" className="flex w-max min-w-72 flex-col gap-3">
        {/* One above the other rather than side by side, which is how the block editor
            stacks the same pair: two of these in one line is a row nothing fits in.
            Either may be left empty. An empty end is not a missing answer -- it is the
            teacher saying they have nothing to say about that end, and it takes the
            default. */}
        <Field label={calendar.hours.from} htmlFor="grid-hours-from">
          <TimeField
            id="grid-hours-from"
            value={hours?.from}
            onChange={(from) => {
              set({ from, to: hours?.to })
            }}
          />
        </Field>
        <Field label={calendar.hours.to} htmlFor="grid-hours-to">
          <TimeField
            id="grid-hours-to"
            value={hours?.to}
            onChange={(to) => {
              set({ from: hours?.from, to })
            }}
          />
        </Field>
        {/* Only the error, and only when there is one. No standing explanation under the
            boxes: what the hours do is visible on the grid the moment they change, and the
            count beside the button says when they are leaving a block out. */}
        {backwards ? <p className="text-destructive text-xs">{calendar.hours.backwards}</p> : null}
      </PopoverContent>
    </Popover>
  )
}

// Minutes back as a clock time, for the one place that has the window and wants to print it.
function asTime(minutes: number): TimeOfDay {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` as TimeOfDay
}

// The count of hidden blocks used to be its own element beside the button. As a sentence it
// was the widest thing in the toolbar and pushed Add block onto a second row, so it is a
// badge on the button itself now -- see the note there.
