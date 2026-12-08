import { calendar } from '@/copy'
import type { BehaviorMark } from '@/domain/compute'
import { minutesOf } from '@/domain/dates'

import { kindLabel } from '../behaviors/kind-color'
import { KindTriangle } from '../behaviors/kind-triangle'
import { HoverHint } from '../components/hover-hint'
import { formatTimeShort } from '../lib/format'
import type { DayWindow } from './calendar-geometry'

// How tall the row is. One triangle plus a hair, so the row costs a month cell almost
// nothing: a cell is an inch and the strip under this is the thing it exists to show.
const ROW_H = 14
const SIZE = 12

// What happened on a day, over the bar that says what the day was.
//
// The month is the one span with no clock in it -- a cell is a whole day and its strip is a
// silhouette -- so this is the only place a symbol can carry a time, and it carries it by
// sitting on the strip's own axis. A triangle over the middle of the long morning block is a
// record that happened during it, and that is a sentence the month could not say before.
//
// Above the strip rather than on it. On it, a mark would have to be drawn over a colored
// segment and read against whatever color that segment happened to be; above it, every mark
// is read against the cell, and the strip below keeps being a silhouette.
//
// They may sit close together. Two records five minutes apart are two triangles all but
// touching, which is the honest picture of five minutes apart, and the hairline in
// KindTriangle is what keeps each point its own.
export function BehaviorSymbols({
  marks,
  window,
  onOpen,
}: {
  // This day's marks, timed and untimed alike, in the order they happened.
  marks: readonly BehaviorMark[]
  // The month's hours, shared with the strips below, which is what makes a symbol's position
  // mean the same thing as a segment's. See Strip in month-grid.
  window: DayWindow
  onOpen: (mark: BehaviorMark) => void
}) {
  if (marks.length === 0) return null
  const span = window.to - window.from
  // Untimed first and apart. They are the ordinary case for a record written up after the
  // fact, and they have no place on the axis -- so they get the left edge, before the axis
  // begins, rather than a made-up hour on it.
  const untimed = marks.filter((m) => m.timeOfDay === undefined)
  const timed = marks.filter((m) => m.timeOfDay !== undefined)
  // Clipped to the hours on show, the way a strip segment is: a record before the window
  // would be laid out at a negative offset and float off the left of the cell.
  const across = (mark: BehaviorMark): number | undefined => {
    const at = mark.timeOfDay
    if (at === undefined) return undefined
    const minutes = minutesOf(at)
    if (minutes < window.clip.from || minutes > window.clip.to) return undefined
    return ((minutes - window.from) / span) * 100
  }
  return (
    <div className="relative flex-none" style={{ height: ROW_H }}>
      {untimed.length === 0 ? null : (
        // One group rather than one per record, because a cell an inch wide cannot spread
        // four triangles that have nowhere in particular to be. The count is in the hover.
        <div className="absolute top-0 left-0 flex items-start gap-px">
          {untimed.map((mark) => (
            <HoverHint key={mark.recordId} hint={hintFor(mark)}>
              <button
                type="button"
                data-behavior-symbol={mark.recordId}
                // Faded, so the row says at a glance which of its marks are placed and which
                // are only on the day. Not hidden: a record a teacher entered has to be
                // findable from the screen that shows the month.
                className="cursor-pointer opacity-60"
                onClick={(event) => {
                  event.stopPropagation()
                  onOpen(mark)
                }}
              >
                <Pair mark={mark} />
              </button>
            </HoverHint>
          ))}
        </div>
      )}
      {timed.map((mark) => {
        const left = across(mark)
        if (left === undefined) return null
        return (
          <HoverHint key={mark.recordId} hint={hintFor(mark)}>
            <button
              type="button"
              data-behavior-symbol={mark.recordId}
              className="absolute top-0 cursor-pointer"
              // Centred on its minute rather than starting at it, so a triangle points at
              // the moment it happened rather than beginning there and leaning right.
              style={{ left: `${String(left)}%`, transform: 'translateX(-50%)' }}
              onClick={(event) => {
                event.stopPropagation()
                onOpen(mark)
              }}
            >
              <Pair mark={mark} />
            </button>
          </HoverHint>
        )
      })}
    </div>
  )
}

// A record's kinds, side by side where it holds both. Two rather than one blended, for the
// reason bothFill splits a behaviors-grid cell rather than mixing it: a record of opposite
// kinds is two things that happened.
function Pair({ mark }: { mark: BehaviorMark }) {
  return (
    <span className="flex items-start gap-px">
      {mark.kinds.map((kind) => (
        <KindTriangle key={kind} kind={kind} size={SIZE} />
      ))}
    </span>
  )
}

function hintFor(mark: BehaviorMark): string[] {
  const at = mark.timeOfDay
  return [
    calendar.behaviors.said(
      mark.studentName,
      [...mark.behaviorNames],
      mark.kinds.map((k) => kindLabel(k)),
    ),
    at === undefined ? calendar.behaviors.noTime : calendar.behaviors.at(formatTimeShort(at)),
    ...(mark.note === undefined ? [] : [mark.note]),
    calendar.behaviors.opens,
  ]
}
