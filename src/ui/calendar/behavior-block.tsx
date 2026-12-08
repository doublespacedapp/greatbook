import { calendar } from '@/copy'
import type { BehaviorMark } from '@/domain/compute'
import { addMinutes, minutesOf } from '@/domain/dates'

import { cellFill, kindLabel, kindStroke } from '../behaviors/kind-color'
import { KindTriangle } from '../behaviors/kind-triangle'
import { HoverHint } from '../components/hover-hint'
import { formatDuration, formatTimeShort } from '../lib/format'
import { type DayWindow, type Lane, type Laneable, boxIn } from './calendar-geometry'

// How long a record with no duration is drawn for.
//
// A record is a moment, not a stretch: most carry no minutes, and the ones that do carry
// them because a teacher timed how long it went on. Something has to be drawn, and ten
// minutes is what reads as a moment against a school day -- long enough to hold a name at
// the week's scale, short enough that three in a morning do not look like three lessons.
const MOMENT_MINUTES = 10

// The floor on a drawn mark, in pixels, so a one-minute record stays a thing a pointer can
// hit and a triangle can sit in. Under this the block is a line with nothing in it, which is
// a control a teacher cannot aim at and a fact they cannot read.
const MIN_HEIGHT = 16

// How tall a block has to be before each line of words is drawn at all.
//
// Gated rather than clipped, which is the rule the lesson block already keeps with
// showsTimes and showsNames: a line of text cut through the middle of its letters reads as a
// fault in the app, and says less than the blank the block would otherwise be. What survives
// at every size is the triangles, which is the part that answers "what kind of day was this"
// without being read.
const SHOWS_NAME = 22
const SHOWS_WHAT = 36

// A mark as something the lane packer can place: the same shape a block is, so the two go
// into lanesFor together and cannot land on top of each other.
//
// Keyed by the record's own id, which is what makes the lane map one map: a block's key is
// its blockId and a record's is its recordId, and no id is both.
export function markAsLaneable(mark: BehaviorMark): Laneable | undefined {
  if (mark.timeOfDay === undefined) return undefined
  return {
    blockId: mark.recordId,
    start: mark.timeOfDay,
    end: addMinutes(mark.timeOfDay, mark.minutes ?? MOMENT_MINUTES),
  }
}

// One behavior record, drawn where it happened.
//
// A block rather than a dot, because the question this answers is "what was that" and a dot
// answers "there was something". The face carries the child first and what they did under
// it, which is the opposite of the Behaviors tab's order and right here: that tab is already
// arranged by child, and on a calendar the first thing a mark raises is who.
//
// Tinted in its kind's color rather than left on the card's ground with a colored edge. The
// edge alone was a three-pixel line in a column of lesson blocks that all have one, so a
// record read as one more lesson until its face was read; the fill is what makes a run of
// interfering records visible as a red afternoon at a glance, which is the whole reason for
// drawing them here. The same fill the behaviors grid tints a cell with -- see cellFill --
// so a day is the same color on both screens.
//
// Shared by the day and the week rather than written in each, which is the lesson Elsewhere
// records in other-classes.tsx: two near-copies differing only in text size drifted into two
// different answers about how another class's blocks are drawn.
//
// Pressing it leaves the tab. A record is edited in Behaviors, in the panel that holds the
// student, the date, the antecedents and the note -- none of which fits here, and a second
// editor for one record would be two places a teacher could change it from. The hover says
// so before the press rather than after.
export function BehaviorBlock({
  mark,
  window,
  lane,
  words,
  onOpen,
}: {
  mark: BehaviorMark
  window: DayWindow
  lane: Lane
  // How big the words are, which follows the room the view has. The week and the day scale
  // their text differently, so each passes its own rather than this picking one for both --
  // the same arrangement Elsewhere uses.
  words: { small: string; name: string }
  onOpen: (mark: BehaviorMark) => void
}) {
  const at = mark.timeOfDay
  if (at === undefined) return null
  const span = markAsLaneable(mark)
  if (span === undefined) return null
  const box = boxIn(window, minutesOf(at), minutesOf(span.end))
  const height = Math.max(MIN_HEIGHT, box.height - 2)
  const interfering = mark.kinds.includes('interfering')
  const desired = mark.kinds.includes('desired')
  // The edge takes the first kind on the record. Where a record holds both the fill is the
  // split one, which is what says "both"; an edge cannot be two colors without becoming a
  // gradient, and a gradient down three pixels is a smudge rather than an answer.
  const edge = mark.kinds[0] ?? 'interfering'
  const hint = [
    calendar.behaviors.said(
      mark.studentName,
      [...mark.behaviorNames],
      mark.kinds.map((k) => kindLabel(k)),
    ),
    calendar.behaviors.at(formatTimeShort(at)),
    ...(mark.minutes === undefined ? [] : [formatDuration(mark.minutes)]),
    ...(mark.note === undefined ? [] : [mark.note]),
    calendar.behaviors.opens,
  ]
  return (
    <HoverHint hint={hint}>
      <button
        type="button"
        data-behavior-mark={mark.recordId}
        onClick={(event) => {
          // Kept off the column underneath, unlike a lesson block. A press on a block falls
          // through so that a teacher can start drawing a new one over it -- see the note on
          // Block -- but nothing is ever drawn over a behavior: it is not a thing this tab
          // creates, and a drag that began on one would be a teacher aiming at a record and
          // getting a lesson.
          event.stopPropagation()
          onOpen(mark)
        }}
        // The card's ground under the tint, so the tint is read against the card rather than
        // against whatever hour rule or block happens to be behind it. The same arrangement
        // the lesson block uses for its own color.
        // Centred down the block while there is one row, and against the top once there are
        // two. A short block is mostly triangle, and triangles hugging its ceiling read as a
        // block that has been clipped; a two-line block reads top down like every other
        // block on the grid.
        className={
          'bg-card hover:ring-primary/50 absolute flex flex-col overflow-hidden rounded-xs border border-l-[3px] px-1 py-0.5 text-left hover:ring-2 ' +
          (height >= SHOWS_WHAT ? 'justify-start' : 'justify-center')
        }
        style={{
          top: box.top,
          height,
          left: `${String((lane.index / lane.of) * 100)}%`,
          width: `${String((1 / lane.of) * 100)}%`,
          borderLeftColor: kindStroke[edge],
          backgroundImage: fillImage(interfering, desired),
        }}
      >
        <div className="flex flex-none items-center gap-0.5">
          {mark.kinds.map((kind) => (
            <KindTriangle key={kind} kind={kind} size={10} />
          ))}
          {/* The child's name, where there is a line to put it on. Hidden rather than cut
              short under that, for the reason SHOWS_NAME gives. */}
          {height >= SHOWS_NAME ? (
            <span className={`truncate font-medium ${words.name}`}>{mark.studentName}</span>
          ) : null}
        </div>
        {/* What they did, on a second line, where there is room for a second line. */}
        {height >= SHOWS_WHAT ? (
          <div className={`text-muted-foreground truncate ${words.small}`}>
            {mark.behaviorNames.join(', ')}
          </div>
        ) : null}
      </button>
    </HoverHint>
  )
}

// The tint, as a background image over the card's ground rather than a background color.
//
// An image for the reason the lesson block paints its color as one: a color would sit under
// the hour rules that cross the block, and every rule would carry on straight through it.
function fillImage(interfering: boolean, desired: boolean): string | undefined {
  const fill = cellFill(interfering ? 1 : 0, desired ? 1 : 0)
  if (fill === undefined) return undefined
  // bothFill is already a gradient and can be used as it is; one kind's fill is a flat color,
  // which becomes an image by being a gradient from itself to itself.
  return fill.startsWith('linear-gradient') ? fill : `linear-gradient(${fill}, ${fill})`
}
