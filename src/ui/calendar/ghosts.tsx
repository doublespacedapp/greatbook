import { timeOfDayFromMinutes } from '@/domain/dates'
import { calendar } from '@/copy'

import { formatTimeOfDay } from '../lib/format'
import { type DayWindow, heightOf, topOf } from './calendar-geometry'

// What a drag looks like while it is happening: an outline for a box that is going to exist,
// a wash for one that is only being picked out.
//
// Their own file because both views draw them. The week had them and the day had no pointer
// gestures at all, so a teacher looking at one day closely -- which is where they are most
// likely to want to rearrange it -- was on the one screen where nothing could be swept,
// moved or stretched.

// The box a drag is drawing, moving or stretching. One readout, on the column the pointer is
// in: five would be five cursors.
export function Ghost({
  window,
  from,
  to,
  days,
  readout,
  onPress,
  pressed,
}: {
  window: DayWindow
  from: number
  to: number
  days: number
  readout: boolean
  // What pressing it does, for the one that is left on the week while the editor is open.
  //
  // The drag in progress has none and is drawn as a plain box: there is no pressing it,
  // because the pointer is already down on it.
  onPress?: (() => void) | undefined
  // And what to call it, which is what pressing it does. Only read where onPress is given.
  pressed?: string | undefined
}) {
  const span = `${formatTimeOfDay(timeOfDayFromMinutes(from))}–${formatTimeOfDay(timeOfDayFromMinutes(to))}`
  const look =
    'border-primary absolute inset-x-0 rounded-xs border-2 bg-[color-mix(in_oklab,var(--color-primary)_12%,transparent)]'
  const where = { top: topOf(window, from), height: heightOf(window, from, to) }
  const mark = readout ? (
    <span className="border-primary text-primary bg-card absolute right-0 bottom-full mb-1 rounded-xs border px-1.5 py-0.5 text-[0.55rem] font-semibold whitespace-nowrap">
      {calendar.block.drawing(span, days)}
    </span>
  ) : null

  if (onPress === undefined) {
    return (
      <div className={look} style={where}>
        {mark}
      </div>
    )
  }
  // A button, so that pressing the block being added takes it off that day -- the inverse of
  // the drag that put it there, and the same gesture as pressing an open block a second time.
  // A press on it is a press on a button, which is what tells the drag underneath that a
  // still press here means this rather than the start of drawing something new. See onBlock
  // in use-drag-block.
  return (
    <button type="button" aria-label={pressed} className={look} style={where} onClick={onPress}>
      {mark}
    </button>
  )
}

// The wash a sweep leaves over the columns it crosses.
//
// The whole column -- both tracks and the divider between them -- because that is what a
// sweep actually takes: blocksSwept walks the lessons, the pull-outs, the groups and the
// teacher's own blocks of every day it crosses. Drawn down one track it said it was taking
// half of that, and a teacher sweeping a field trip could not see that the speech pull-out
// beside the lesson was going too until it had gone.
//
// A fill rather than an outline, which is the rest of the difference. An outlined box is a
// block about to exist; this is not going to leave anything behind, and the thing it is
// about is underneath it.
export function Sweep({ window, from, to }: { window: DayWindow; from: number; to: number }) {
  return (
    <div
      aria-hidden
      className="border-primary/40 bg-primary/10 pointer-events-none absolute inset-x-0 rounded-xs border border-dashed"
      style={{ top: topOf(window, from), height: heightOf(window, from, to) }}
    />
  )
}
