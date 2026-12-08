import { type CalendarDate, type TimeOfDay, minutesOf } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'

import type { ScheduledDay } from '@/domain/compute'

// The week grid's geometry, as plain numbers.
//
// Numbers rather than rem for the reason the grades grid's are: a block's height is a
// share of a day, so it is worked out in pixels from two clock times and there is nothing
// for a relative unit to be relative to. Sized for the 20px root font set in
// src/index.css.

// The time axis down the left, and the rail down the side of each day's blocks.
export const AXIS_W = 52
export const OUT_W = 84
// How narrow the rail is when nothing is named in it, which is the width the all-in-class
// bands were drawn at when they had a track of their own. See railWidth.
export const SPINE_W = 22
// How narrow the rail may be squeezed before it stops giving ground. Under this a pull-out
// is an unreadable sliver, and a rail that has become a sliver should be a rail a teacher
// can still aim a pointer at.
export const RAIL_MIN = 72
// How much of a column the rail may take once the pane is too narrow for its full width.
export const RAIL_SHARE = '30%'
// The day's name, its date and its place in the cycle, over its column, with the day's note
// on a second line under them.
//
// A floor rather than the answer: how tall the heading is follows how big its words are, and
// its words follow the same room everything else on the week does. A single number could not
// hold both lines at the largest step without wasting a third of itself at the smallest, and
// a heading a line too short cuts the note through the middle of its letters -- which reads
// as a fault in the app rather than as a note. See headHeight.
export const HEAD_H = 40

// Which edge of the week something is against: an axis, the editor, the blank it covers.
// One name, because the five places that said 'left' | 'right' had to agree and a sixth
// spelling would have typechecked.
export type Side = 'left' | 'right'

// How wide the block editor is. Here rather than only in the panel's own class list,
// because the week has to leave exactly this much blank at the edge the panel covers: two
// numbers that had to match and did not would leave a column half under the panel with
// nothing left to scroll.
// Twenty-four rem at the 20px root font set in src/index.css, which is what the panel was
// sized at as a Tailwind width before the week had to know the number too.
export const PANEL_W = 480

// How wide the other two side panels are: the assignment editor and the plan's lesson
// editor, both w-85. Here beside PANEL_W and for the same reason -- the planbook has to
// leave exactly this much blank at the edge one of them covers, and two numbers that had to
// match and did not left a strip of the page's gray between the week and the panel.
export const SIDE_PANEL_W = 340

// How tall a minute is at the smallest the week is drawn: enough that a fifteen-minute
// block carries a line of text.
//
// The floor was 1.55, chosen so that the school day fits 1366 by 768 -- the smallest display
// the app targets -- without scrolling. At that scale a fifteen-minute block is twenty-three
// pixels and the week's ladder needs twenty-eight before it prints a name, so a quarter-hour
// block said nothing at all: a teacher whose day is cut into fifteen-minute slots read a
// column of blank colour and had to hover each one to find out what it was.
//
// Worked back from the block rather than from the pane. A block is drawn two pixels shorter
// than the span it covers (see `drawn` in week-grid), and a name wants thirty-four pixels at
// the step the type lands on here -- so fifteen minutes has to be at least 2.4 pixels a
// minute, and this is that with a little room over. The ROOMY gate at 1.8 is below it, which
// is the second half of the change: the week is now always at least the middle step of the
// type ladder.
//
// What it costs is the property the old number was chosen for. Seven and a half hours at
// this scale is over a thousand pixels, so on a laptop the week scrolls -- which the day
// span already did, and which is the trade for a quarter-hour block that can be read.
//
// The floor rather than the answer. What a minute is actually drawn at is worked out from
// the pane: see fittedScale.
export const PX_PER_MINUTE = 2.5

// As tall as a minute is allowed to get, which is a guard rather than a preference.
//
// A window is at least the school day, so on any ordinary display fitting the pane lands
// between the floor above and about three. The cap is for the unusual pane -- a very tall
// window, or one shortened by a browser's zoom -- where filling the height would turn a
// fifteen-minute block into a slab the size of a hand.
export const MAX_PX_PER_MINUTE = 4.5
export const MAX_DAY_PX_PER_MINUTE = 6

// How tall a minute should be so that the day fills the pane it is in.
//
// The pane height divided by the minutes on show, held between the two bounds. Zero pane --
// the first render, before anything has been measured -- gives the floor, which is what the
// app drew before it fitted anything, so nothing flashes at a different size on the way in.
export function fittedScale(
  paneHeight: number,
  window: { from: number; to: number },
  min: number,
  max: number,
): number {
  const minutes = window.to - window.from
  if (paneHeight <= 0 || minutes <= 0) return min
  return Math.min(max, Math.max(min, paneHeight / minutes))
}

// Five minutes is the step a drag snaps to, and the smallest block worth drawing.
export const SNAP_MINUTES = 5

// What a teacher is looking at, top to bottom: the school day, widened to hold anything
// outside it.
//
// A fixed pair of bounds rather than the blocks' own extent. The extent was tried and it
// put the grid somewhere different for every class, because a window has to have a floor --
// three blocks stretched over a whole pane are unreadable -- and a floor applied to an
// extent has to grow the window in some direction the blocks did not ask for. Growing
// downward, which is what it did, is how a class with one ten-o'clock block came to open on
// a window starting at five in the morning, and a class with one half-past-seven block on
// one starting at two.
//
// Anchored, the floor is the anchor and there is nothing left to grow: every class opens on
// the same hours, two classes can be compared, and a block outside them widens the window to
// the hour rather than moving it.
const DAY_START = 7 * 60 + 30
const DAY_END = 15 * 60 + 30

// What a teacher is looking at, and how tall a minute of it is drawn.
//
// The scale is part of the window rather than an argument to every measurement, because it
// is one answer for the whole grid and was being passed by hand to eight components and
// four helpers. Carried here, a view fits the window to its pane once -- see useFittedScale
// -- and everything that draws against that window is drawn at the same size by
// construction.
export type DayWindow = {
  // The hours the grid rules, labels and positions against.
  readonly from: number
  readonly to: number
  readonly px: number
  // The hours a block may occupy, which is not always the hours the grid draws.
  //
  // The two differ once the grid is padded to fill the pane: it then rules and labels hours
  // the teacher excluded, and nothing may be drawn in them. Required rather than optional,
  // and equal to the bounds where nothing is excluded -- an optional clip is a clip a view
  // can forget, and a view that forgot got no clipping and silently drew a block the hours
  // were meant to hide. See gridShape.
  readonly clip: { readonly from: number; readonly to: number }
}

// The hours a class gets when its teacher has said nothing, at a scale: the school day,
// widened for anything outside it, with nothing clipped.
export function windowFor(days: readonly ScheduledDay[], px = PX_PER_MINUTE): DayWindow {
  return atScale(defaultWindow(days), px)
}

// A pair of hours as a window that clips nothing, which is every window until a teacher
// narrows one. Saves each caller writing the clip out as a copy of the bounds.
export const atScale = (hours: { from: number; to: number }, px = PX_PER_MINUTE): DayWindow => ({
  from: hours.from,
  to: hours.to,
  px,
  clip: hours,
})

// The grid a view actually draws: the default hours, narrowed to what the teacher asked for,
// then padded back out to fill the pane, with the narrowed hours kept as the clip.
//
// One function for the whole decision, because the three steps only make sense in this order
// -- you cannot pad before you know what to clip to, and you cannot clip before you know the
// default -- and because each of the three views had been doing them by hand. Three hand-
// rolled copies of an ordering is how the day and the week came to draw another class's
// blocks two different ways.
//
// What each step is for:
//
// The teacher's bounds are taken one end at a time. Wanting the empty afternoon off the
// bottom is a whole answer, and making them name a start as well asks for one they have not
// got -- so an end left unset keeps the default and the other end clips.
//
// An end that is set is obeyed exactly, never widened for a block beyond it. That is a real
// edge: such a block is not drawn, and the grid is the only way to reach a block, so it
// cannot be pressed or edited until the hours are widened again. Deliberate, and nothing is
// lost -- the block is in the document and returns the moment the hours do. The count beside
// the Hours button is what says one is missing.
//
// A pair the wrong way round is ignored rather than obeyed, because obeying it means a window
// of no height and a grid of nothing at all.
export function gridShape(
  base: DayWindow,
  set: { from?: number | undefined; to?: number | undefined } | undefined,
  // Zero where there is no pane to fill -- the month, whose cells are not drawn to a scale.
  paneHeight = 0,
): DayWindow {
  const from = set?.from ?? base.from
  const to = set?.to ?? base.to
  const clip = to <= from ? { from: base.from, to: base.to } : { from, to }
  const padded = padToPane(clip, base.px, paneHeight)
  return { ...padded, px: base.px, clip }
}

// The hours a class gets when its teacher has said nothing: the school day, widened for
// anything outside it.
function defaultWindow(days: readonly ScheduledDay[]): { from: number; to: number } {
  const times = days.flatMap((day) => [
    ...day.classBlocks.flatMap((b) => [minutesOf(b.start), minutesOf(b.end)]),
    ...day.outBlocks.flatMap((b) => [minutesOf(b.start), minutesOf(b.end)]),
    ...day.groupBlocks.flatMap((b) => [minutesOf(b.start), minutesOf(b.end)]),
    // And the teacher's own time, or a prep period before the children arrive falls above
    // the top of the grid and is reachable from nowhere.
    ...day.ownBlocks.flatMap((b) => [minutesOf(b.start), minutesOf(b.end)]),
    // Another class's blocks count towards the window too, or the one thing asking for them
    // cannot do is show a class that meets at an hour this one does not: a nine o'clock
    // Reading block behind a class whose own day starts at eleven fell above the top of the
    // window, and the button that fetched it looked broken.
    ...day.elsewhere.flatMap((b) => [minutesOf(b.start), minutesOf(b.end)]),
  ])
  if (times.length === 0) return { from: DAY_START, to: DAY_END }

  // The school day, widened outwards to the hour for anything beyond it. Never narrowed: a
  // class whose blocks all sit inside the day gets the whole day, so its grid is where the
  // grid always is.
  //
  // Rounded to the hour only where it has to widen, which keeps the ruled lines on the
  // hours a teacher is looking for -- see hoursIn. An eight o'clock breakfast club widens
  // the top to 7:00 rather than to 8:00, because the earliest block is 8:00 and the bound
  // already reaches 7:30.
  const earliest = Math.min(...times)
  const latest = Math.max(...times)
  return {
    from: Math.min(DAY_START, Math.floor(earliest / 60) * 60),
    to: Math.max(DAY_END, Math.ceil(latest / 60) * 60),
  }
}

// The window grown with empty hours, top and bottom, until it fills the pane.
//
// Only ever grows. A window taller than the pane scrolls, which is what a school day on a
// laptop already did.
//
// What this is for: cropping the grid to chosen hours leaves the rest of the pane blank,
// and a grid that stops two thirds of the way down the page reads as a grid that failed to
// load. Padded, the page is a whole day with ruled, labelled hours either side of the part
// the teacher asked for -- which is a calendar with quiet hours at its ends rather than a
// truncated one.
//
// Blocks are not what it pads for, and blocks do not come back in the padding: what may be
// drawn is still the chosen hours, and this only decides how much empty time is ruled around
// them. The two are kept apart by the clip; see gridShape.
//
// Whole hours, downward first. The axis rules whole hours, so padding by part of one would
// put the first line somewhere a teacher is not looking for it; downward first because a day
// is read from its start, and a grid that grew upward first would push the morning off the
// top of the pane to show an empty dawn.
//
// Held inside the day at both ends, so a huge pane cannot pad past midnight.
export function padToPane(
  hours: { from: number; to: number },
  px: number,
  paneHeight: number,
): { from: number; to: number } {
  if (paneHeight <= 0 || px <= 0) return hours
  // Whole hours, rounded down: padding to part of an hour would leave a strip below the last
  // ruled line, which is the blank this exists to remove.
  const wanted = Math.floor(paneHeight / px / 60) * 60
  const short = wanted - (hours.to - hours.from)
  if (short <= 0) return hours
  const to = Math.min(DAY_ENDS, hours.to + short)
  const from = Math.max(0, hours.from - (short - (to - hours.to)))
  return { from, to }
}

// Midnight, which is as far as a day can be padded.
const DAY_ENDS = 24 * 60

// Where a stretch of minutes sits in the window, clipped to it.
//
// Clipped rather than merely overflowing. A block from seven to half past eight on a grid
// starting at eight used to be placed at its real start, which is a negative offset here:
// the browser drew it above the top of the grid and the pane cut it off, and what it cut off
// was the first line of the block -- its name. A block whose name is off screen is a block a
// teacher cannot identify.
//
// Redrawn at the boundary instead, so a block that reaches into the hours on show starts at
// the edge of them, keeps the height it has inside them, and prints its name where a name
// can be read. What is outside is simply not there, which is what the hours were set to say.
// Positioned against the window, and clipped to the hours a block may occupy -- which is the
// window itself unless it has been padded. See DayWindow.clip.
export const boxIn = (
  window: DayWindow,
  from: number,
  to: number,
): { top: number; height: number } => {
  const start = Math.max(window.clip.from, from)
  const end = Math.min(window.clip.to, to)
  return { top: topOf(window, start), height: heightOf(window, start, end) }
}

// The same for a block, which is the common case.
export const blockBox = (
  window: DayWindow,
  block: { start: TimeOfDay; end: TimeOfDay },
): { top: number; height: number } => boxIn(window, minutesOf(block.start), minutesOf(block.end))

// How many of a set of days' blocks the hours on show leave out.
//
// The count beside the Hours button, and the only thing on screen that says a hidden block
// exists: the grid is the only route to a block, so a teacher who narrowed the hours in
// September and forgot has nothing else to tell them in March. Which days to hand it is the
// caller's question and a subtle one -- see datesOnShow.
//
// This class's own blocks only. Another class's are drawn as context and cannot be edited
// from here, so one being out of view is not something a teacher has to act on.
export const hiddenIn = (days: readonly ScheduledDay[], window: DayWindow): number =>
  days.reduce(
    (n, day) =>
      n +
      [...day.classBlocks, ...day.groupBlocks, ...day.outBlocks, ...day.ownBlocks].filter((b) =>
        outsideWindow(window, b),
      ).length,
    0,
  )

// Whether a block falls wholly outside the hours on show, and so is not drawn at all.
//
// Only ever true where a teacher has set the hours: the default window is worked out from
// these very blocks and cannot exclude one. See windowFor.
//
// Wholly outside rather than merely crossing an edge. A block from seven to half past eight
// under a grid starting at eight is a block that is partly on screen, and drawing the part
// that is there beats hiding the whole thing -- a teacher can see it, press it, and widen
// the hours if they want the rest. What this excludes is the block with nothing to draw,
// which otherwise lands at a negative offset and floats above the top of the grid.
export const outsideWindow = (
  window: DayWindow,
  block: { start: TimeOfDay; end: TimeOfDay },
): boolean => minutesOf(block.end) <= window.clip.from || minutesOf(block.start) >= window.clip.to

// Where each block sits across the width of a column, so that blocks sharing a minute
// share the width instead of the topmost one hiding the rest.
//
// Two blocks can genuinely occupy one minute, in two ways. A group of students working in
// the room happens *inside* a whole-class block. And two class blocks can simply overlap:
// the app warns about that and does not refuse it, because a teacher passes through an
// overlap on every drag and split groups are real -- so a screen that cannot draw one is a
// screen that lies about what the document holds.
//
// Until this, only the first case was handled, and only as a half each. The second was
// drawn as a pile: an assembly and the math it displaced landed in the same pixels with
// one name on top of the other, which is unreadable and looks like a fault in the app.
//
// Lanes rather than a special case for two, because the arithmetic is the same for three
// and the alternative is a rule that works until a teacher enters one more block. Here
// rather than in either view because both draw it, and a day that shared and a week that
// did not would be two answers to one question.
export type Lane = {
  readonly index: number
  readonly of: number
  // How many lanes this block's box reaches across, which is one for almost everything.
  //
  // More for a block that wholly contains another: its colour carries on behind what happens
  // during it, so a reading group on the rug reads as something inside the lesson rather than
  // as a second lesson beside it.
  //
  // Two blocks in one minute are not all the same thing, and this is what tells the two
  // apart. Nine to ten and half nine to half ten are a clash -- neither is the setting for
  // the other, and half the width each is the honest drawing, which is what they still get.
  // Nine to ten and quarter past to quarter to is one thing happening during another, and
  // side by side that read as two unrelated boxes with nothing but the times to say which
  // was which.
  //
  // Reaching rather than a strip drawn beside it, which was the first attempt: two
  // rectangles of one colour meeting have a seam down the middle, and a seam is the one
  // thing continuity cannot have. One box, with the shorter block opaque on top of it, has
  // nothing to seam. Nothing is hidden by it either -- the inner block sits in a lane of its
  // own, and the container's own words are in the lane it started in.
  readonly spans: number
}

// Structural rather than ScheduledBlock, because this reads three fields and the calendar
// now lays out two different things with it: the class's own blocks, and the behavior marks
// drawn beside them. Widened rather than written twice -- two lane packers would be two
// chances for a block and a mark sharing a minute to disagree about which is where.
export type Laneable = {
  readonly blockId: string
  readonly start: TimeOfDay
  readonly end: TimeOfDay
}

// A block with nothing sharing its minutes, for the one call in each view that has to draw
// something the packer was not given.
export const WHOLE_WIDTH: Lane = { index: 0, of: 1, spans: 1 }

// Whether the first block wholly contains the second, and is not simply the same span.
function wraps(outer: Laneable, inner: Laneable): boolean {
  const a = { from: minutesOf(outer.start), to: minutesOf(outer.end) }
  const b = { from: minutesOf(inner.start), to: minutesOf(inner.end) }
  return a.from <= b.from && a.to >= b.to && (a.from < b.from || a.to > b.to)
}

export function lanesFor(blocks: readonly Laneable[]): ReadonlyMap<string, Lane> {
  const lanes = new Map<string, Lane>()
  // Earliest first, and the longer of two starting together first, so a block that spans
  // others keeps the leftmost lane and the day still reads down the left edge.
  const order = [...blocks].sort(
    (a, b) => minutesOf(a.start) - minutesOf(b.start) || minutesOf(b.end) - minutesOf(a.end),
  )

  // One cluster at a time: a run of blocks that overlap something in the run. The width is
  // shared across a cluster rather than per pair, so three blocks in one minute are thirds
  // and a fourth beside only one of them does not make the other two narrower.
  let cluster: Laneable[] = []
  let clusterEnd = -1
  const settle = () => {
    // Each block takes the first lane nothing in it already occupies at that minute.
    const busyUntil: number[] = []
    const taken = new Map<string, number>()
    for (const block of cluster) {
      const from = minutesOf(block.start)
      let lane = busyUntil.findIndex((until) => until <= from)
      if (lane === -1) lane = busyUntil.length
      busyUntil[lane] = minutesOf(block.end)
      taken.set(block.blockId, lane)
    }
    const of = busyUntil.length
    for (const [id, index] of taken) {
      const block = cluster.find((b) => b.blockId === id)
      // How far right its colour carries: to the last lane holding something it wholly
      // contains. Strictly contains -- two blocks running the same hour contain each other
      // under no reading, and are a clash.
      const reach =
        block === undefined
          ? []
          : cluster
              .filter((other) => other.blockId !== id && wraps(block, other))
              .map((other) => taken.get(other.blockId) ?? index)
              .filter((lane) => lane > index)
      lanes.set(id, {
        index,
        of,
        spans: reach.length === 0 ? 1 : Math.max(...reach) - index + 1,
      })
    }
    cluster = []
    clusterEnd = -1
  }

  for (const block of order) {
    if (cluster.length > 0 && minutesOf(block.start) >= clusterEnd) settle()
    cluster.push(block)
    clusterEnd = Math.max(clusterEnd, minutesOf(block.end))
  }
  if (cluster.length > 0) settle()
  return lanes
}

// How tall a minute is in the one-day view, which is taller than the week's.
//
// A fifteen-minute block at the week's scale is twenty-three pixels, which is shorter than
// the word inside it: Recess was drawn with its own name cut in half, reading as though it
// overlapped the blocks either side of it. Five narrow columns have to fit side by side and
// cannot afford more; one day has the width to spare and only has to scroll, which it
// already does.
export const DAY_PX_PER_MINUTE = 2.4

// How big the words on the week may be, which follows how much room the week has.
//
// The sizes were fixed at what fits 1366 by 768: ten and twelve pixels at the 20px root, in
// a seventy-pixel column. They are the right sizes for that screen and are needlessly small
// on any other -- a teacher on a 27-inch monitor was reading a schedule set in the smallest
// type in the app, with half the pane empty under it.
//
// Two steps rather than a continuum. Type that grows by a fraction of a pixel as a window is
// dragged is type that never settles, and the thing that actually changes between a laptop
// and a monitor is whether there is room for the next size up.
// Three steps of room, by how tall a minute is drawn.
//
// The first pass at this had two steps with the gate at 2 pixels a minute, which the
// commonest big screen there is misses by a tenth: a 2560 by 1440 monitor at Windows 150%
// hands the page a 1706 by 960 viewport, the week's pane is 795 tall, and 795 over the 420
// minutes of a school day is 1.89. A teacher on a 27-inch screen was reading nine-pixel type
// because of a rounding.
//
// So the gate is lower, and there is a step above it: a pane with half as much room again
// can carry the size the rest of the app is set in. Steps rather than a continuum, because
// type that grows by fractions as a window is dragged never settles.
const ROOMY = 1.8
const LARGE = 2.6

// How wide the rail down the side of a day is, which follows the same room the words do: at
// 84 pixels a pull-out reads "Resource r...", and on a monitor with a third of the pane to
// spare there is no reason for it to.
//
// `named` is whether anything in it carries a name -- whether the week has a pull-out on it
// at all. The all-in-class bands share this rail and carry no words, so a week where nobody
// leaves the room needs a spine rather than a lane: a hundred and forty pixels of rail with
// nothing written in it is width taken off the blocks to say that nobody went anywhere.
// The spine is added on top of the width a pull-out needs, rather than taken out of it: the
// bands moved into this rail from a track of their own, so the column is no wider than it
// was and a pull-out is no narrower.
export const railWidth = (window: DayWindow, named: boolean): number =>
  !named ? SPINE_W : SPINE_W + (window.px >= LARGE ? 148 : window.px >= ROOMY ? 124 : OUT_W)

// Today's date, marked the same way in all three spans.
//
// One string because there were three, and two of them had already drifted apart inside the
// commit that added them: the month's cell, the week's column heading and the day's toolbar
// each said "today" at a different size and weight. Which is the thing the three spans are
// meant to stop doing -- one app saying three things about one date.
//
// A class string rather than a component. It goes on whichever element already holds the
// date, and each of the three is a different element in a different layout; a wrapper would
// be a fourth node for each of them to place.
export const TODAY_CHIP = 'bg-primary text-primary-foreground rounded-full px-1.5 font-semibold'

// The rail's width as CSS, which is the number above until the pane is too narrow to give
// it, and a share of the column after that.
//
// The rail used to be a fixed count of pixels, worked out from how tall a minute was drawn
// -- which is the vertical scale and says nothing about how wide the pane is. Narrowing the
// window therefore took every pixel off the blocks and none off the rail, until a Tuesday's
// Math was narrower than the word Speech beside it. A clamp is what makes a squeeze land on
// both of them.
export const railCss = (window: DayWindow, named: boolean): string => {
  const full = railWidth(window, named)
  if (!named) return `${String(full)}px`
  return `clamp(${String(RAIL_MIN)}px, ${RAIL_SHARE}, ${String(full)}px)`
}

export type WeekText = {
  // A block's own name.
  readonly name: string
  // Its times, the students on it, and the rest of what a block says under its name.
  readonly small: string
  // The hours down either edge.
  readonly axis: string
  // The day names across the top.
  readonly head: string
  // The date beside the day's name, and its place in the cycle at the other end.
  readonly date: string
  // How tall the heading that holds them has to be, as one line of words. Part of the ladder
  // rather than a constant beside it, for the reason the block heights are: the words grew at
  // each step and a fixed box did not.
  readonly headH: number
  // What a day's note adds under them, where any day of the week carries one.
  //
  // A second number rather than slack in the first, because one number could not be both: a
  // heading tall enough for a note wasted that much space in every week without one -- the
  // words sat in the top two thirds of an empty gray bar -- and a heading sized for the words
  // alone cut a note through the middle of its letters. Neither is a week a teacher should
  // have to look at, and which of the two is on screen is known before anything is drawn.
  readonly noteH: number
  // How tall a block has to be before it says anything at all, before its times fit under
  // its name, and before the students on it fit under those.
  //
  // Part of the same step as the type rather than a constant beside it: the words grew by a
  // third at the roomy step and these did not, so a twenty-minute block printed a name and
  // half a line of times with the rest cut off by its own bottom edge.
  //
  // showsName is the one the block itself had never had. Every other line was gated and the
  // name was printed whatever the height, so under a line of its own text it came out
  // through the block's bottom edge -- a ten-minute lesson at the floor scale is fifteen
  // pixels and the name needs twenty-two. Blank instead: the colour edge and the tint still
  // say which lesson it is at a glance, and the hover says the rest. The same answer
  // behavior-block's SHOWS_NAME gives to the same question, at the same scale.
  readonly showsName: number
  readonly showsTimes: number
  readonly showsNames: number
}

const SMALLEST_WEEK_TEXT: WeekText = {
  name: 'text-[0.65rem]',
  small: 'text-[0.6rem]',
  axis: 'text-[0.6rem]',
  head: 'text-sm',
  date: 'text-[0.65rem]',
  headH: HEAD_H,
  noteH: 18,
  showsName: 28,
  showsTimes: 45,
  showsNames: 38,
}

const WEEK_TEXT: readonly [number, WeekText][] = [
  [
    LARGE,
    {
      name: 'text-base',
      small: 'text-sm',
      axis: 'text-sm',
      head: 'text-lg',
      date: 'text-sm',
      headH: 52,
      noteH: 24,
      showsName: 38,
      showsTimes: 58,
      showsNames: 80,
    },
  ],
  [
    ROOMY,
    {
      name: 'text-sm',
      small: 'text-xs',
      axis: 'text-xs',
      head: 'text-base',
      date: 'text-xs',
      headH: 46,
      noteH: 21,
      showsName: 34,
      showsTimes: 48,
      showsNames: 64,
    },
  ],
  [0, SMALLEST_WEEK_TEXT],
]

// The last step is the floor and matches every scale, so the find always lands; the
// fallback is for the compiler rather than for a case that can happen.
export const weekText = (window: DayWindow): WeekText =>
  WEEK_TEXT.find(([at]) => window.px >= at)?.[1] ?? SMALLEST_WEEK_TEXT

// And the day's own ladder, which starts where the week's ends: one day has the width for
// bigger words and only has to scroll, which it already does.
//
// Its floor is the size the day was fixed at before any of this, so the smallest display is
// unchanged and every larger one steps up. Left out of the first pass, which sized the
// week's words and not these -- and a teacher on a big monitor reads both.
const DAY_ROOMY = 2.9
const DAY_LARGE = 3.6

export type DayText = {
  // A block's name, and what it says under it.
  readonly name: string
  readonly small: string
  // The hours and half hours down the left.
  readonly axis: string
  // The names over the three tracks.
  readonly head: string
  // The heights at which the name, the times and the students fit. See WeekText.
  //
  // The name has two rungs here rather than one, because the day draws it at two sizes.
  // Under showsFullName it is set in the small type with no leading and no vertical
  // padding, which is how a block half an hour long keeps a name at all; under showsName
  // even that does not fit and the block says nothing.
  //
  // showsFullName was a constant beside the ladder called TIGHT_BLOCK, one number for
  // every scale. That is what left a thirty-four pixel block printing a name that wanted
  // thirty-seven: the type steps up on a big monitor and a fixed number does not, which is
  // the same fault the note beside showsTimes records.
  readonly showsFullName: number
  readonly showsName: number
  readonly showsTimes: number
  readonly showsNames: number
}

const SMALLEST_DAY_TEXT: DayText = {
  name: 'text-sm',
  small: 'text-xs',
  axis: 'text-xs',
  head: 'text-xs',
  showsFullName: 37,
  showsName: 14,
  showsTimes: 54,
  showsNames: 74,
}

const DAY_TEXT: readonly [number, DayText][] = [
  [
    DAY_LARGE,
    {
      name: 'text-lg',
      small: 'text-base',
      axis: 'text-base',
      head: 'text-base',
      showsFullName: 48,
      showsName: 18,
      showsTimes: 72,
      showsNames: 98,
    },
  ],
  [
    DAY_ROOMY,
    {
      name: 'text-base',
      small: 'text-sm',
      axis: 'text-sm',
      head: 'text-sm',
      showsFullName: 42,
      showsName: 16,
      showsTimes: 62,
      showsNames: 84,
    },
  ],
  [0, SMALLEST_DAY_TEXT],
]

export const dayText = (window: DayWindow): DayText =>
  DAY_TEXT.find(([at]) => window.px >= at)?.[1] ?? SMALLEST_DAY_TEXT

export const topOf = (window: DayWindow, minutes: number): number =>
  (minutes - window.from) * window.px

export const heightOf = (window: DayWindow, from: number, to: number): number =>
  (to - from) * window.px

export const columnHeight = (window: DayWindow): number => heightOf(window, window.from, window.to)

// Where an hour's label sits, which is not quite where its line does.
//
// Lifted by half its own height so the words straddle the line they name rather than
// hanging below it. Clamped at the top, because the first hour of the window has no line
// above it and nothing above the axis to hang into: unclamped, the first label was drawn
// six pixels above the column and the day headings above it cut "8:00 AM" in half.
//
// It only showed once the padding above the headings went, and the padding had to go --
// see the note on the sticky row in week-grid. Two right answers that were wrong together.
const LABEL_LIFT = 6

export const labelTopOf = (window: DayWindow, minutes: number): number =>
  Math.max(0, topOf(window, minutes) - LABEL_LIFT)

// Whether an hour's label has to sit above its line rather than beside it.
//
// The last hour of the window is the bottom edge of the day, and a label hung below that
// edge is outside the column: at the narrow width of the axis "3:00 PM" wraps to two lines,
// so it hung forty pixels into nothing -- which the pane counted as content and scrolled to,
// leaving a strip at the bottom that the columns and their borders did not reach. The same
// problem the clamp above solves at the top, at the other end.
export const labelSitsAbove = (window: DayWindow, minutes: number): boolean => minutes >= window.to

// The whole hours inside the window.
//
// The lines and the labels sit on the hours rather than on the top edge: a window that
// starts at half past would otherwise be ruled at 8:30, 9:30 and 10:30, which is a set of
// times nobody was looking for.
export function hoursIn(window: DayWindow): number[] {
  const hours: number[] = []
  for (let m = Math.ceil(window.from / 60) * 60; m <= window.to; m += 60) hours.push(m)
  return hours
}

// Where a pointer is, in minutes, snapped.
//
// The one piece of arithmetic a drag needs, kept here so it can be tested without a
// browser: jsdom has no layout, so the gesture itself is checked by a script in scripts/
// and the sums are checked in the suite.
// Read against the whole grid and held inside the drawable part of it.
//
// The offset is measured from the top of the track, which is the padded window, so the sum
// uses window.from. What it may answer is the clip: a grid padded to fill the pane rules
// hours the teacher excluded, and a press in those used to come back as a real time -- so
// the ghost was drawn there and saving made a block that nothing draws on any span, in the
// one place a block can be reached from. Held to the clip, a press in the padding lands on
// its nearest edge instead.
export function minutesAt(window: DayWindow, offsetY: number, snap: number = SNAP_MINUTES): number {
  const raw = window.from + offsetY / window.px
  const snapped = Math.round(raw / snap) * snap
  return Math.max(window.clip.from, Math.min(window.clip.to, snapped))
}

// Which columns a drag has reached, from the one it began in to where the pointer is.
//
// Worked out from the pitch of a column rather than by asking the DOM where every one of
// them is: they are all the same width, so this is a division and there is nothing to keep
// in step.
//
// The answer is which column the pointer is *in*, worked out from where the week begins --
// not how far it has travelled from where the press landed. Three things were wrong about
// measuring the travel, and each of them put the drag on a day the pointer was not over.
//
// It was handed the width of the *middle track* -- the element the pointer goes down on --
// as though that were the whole column, when a column also holds the rail, the gaps and its
// padding; so one column of travel divided out as two or three.
//
// It rounded, so a press in the right half of a column reported a column already crossed
// before the pointer had moved at all.
//
// And flooring alone only moved the seam rather than removing it: measured from the start
// column's own left edge, a press at a fifth of the way into Tuesday and a nudge to the left
// gave a negative fraction, which floors to minus one -- so a pointer still plainly inside
// Tuesday had already picked up Monday. Any arithmetic in travel has a seam somewhere,
// because it has to decide when a fraction of a column counts as a column. Asking which
// column holds the pointer has no seam to place: the columns are all one width, so the left
// edge of the first is the start column's own edge less its place in the week, and the rest
// is a division.
export function columnsBetween(
  slots: readonly number[],
  slot: number,
  columnLeft: number,
  columnWidth: number,
  clientX: number,
): number[] {
  if (columnWidth <= 0) return [slot]
  const startedAt = slots.indexOf(slot)
  if (startedAt < 0) return [slot]
  const weekLeft = columnLeft - startedAt * columnWidth
  const over = Math.floor((clientX - weekLeft) / columnWidth)
  const nowAt = Math.max(0, Math.min(slots.length - 1, over))
  const lo = Math.min(startedAt, nowAt)
  const hi = Math.max(startedAt, nowAt)
  return slots.slice(lo, hi + 1)
}

// Every occurrence a sweep picked up: the blocks it crossed, each with the date it was
// crossed on.
//
// The date is half the answer, not decoration. A block that repeats is one row drawn on
// five days, and "take this one off" has to know which -- so what comes back is a pair, and
// the selection is a set of pairs. See useBlockSelection.
//
// Four lists per day, and deliberately not the fifth: `elsewhere` is another class's block,
// which carries no topic and no minutes and which nothing on this screen may count or
// delete. Behavior marks are left out for the same reason -- they are edited where they are
// recorded.
//
// Blocks the hours on show would not draw are skipped, because a teacher cannot sweep up
// what they cannot see. See outsideWindow.
export function blocksSwept(
  // Indexed by slot, which is what the sweep's columns are numbered by.
  days: readonly ScheduledDay[],
  window: DayWindow,
  sweep: { readonly slots: readonly number[]; readonly from: number; readonly to: number },
): { blockId: TimeBlockId; date: CalendarDate }[] {
  const found: { blockId: TimeBlockId; date: CalendarDate }[] = []
  for (const slot of sweep.slots) {
    if (slot < 0) continue
    const day = days[slot]
    if (day === undefined) continue
    for (const block of [
      ...day.classBlocks,
      ...day.outBlocks,
      ...day.groupBlocks,
      ...day.ownBlocks,
    ]) {
      if (outsideWindow(window, block)) continue
      if (!sweptBy(sweep, block)) continue
      found.push({ blockId: block.blockId, date: day.date })
    }
  }
  return found
}

// Whether a block falls inside a sweep: does it overlap these minutes at all.
//
// A sweep is a range of minutes over a range of day columns, not a rectangle of pixels, and
// that is the decision worth writing down. The columns come from columnsBetween above and
// each one is a whole day, both of its tracks -- so a sweep drawn down the lessons takes the
// pull-outs beside them too. Drawn as pixels it would not, and a teacher clearing a field
// trip would sweep the day, see it empty, and still have three children marked out of a
// room nobody was in.
//
// Touching counts. A block half inside the sweep is a block the pointer went over, and the
// alternative -- only what is wholly contained -- means a careful drag from the top of the
// first lesson to the bottom of the last misses both of them.
export function sweptBy(
  sweep: { readonly from: number; readonly to: number },
  block: { readonly start: TimeOfDay; readonly end: TimeOfDay },
): boolean {
  return minutesOf(block.start) < sweep.to && minutesOf(block.end) > sweep.from
}

// The two ends of a drag, in the order a block wants them, with a floor on how short it
// can be: a click that barely moved should make a block a teacher can see and grab rather
// than a sliver a pixel tall.
export function spanFromDrag(
  window: DayWindow,
  startedAt: number,
  nowAt: number,
  snap: number = SNAP_MINUTES,
): { from: number; to: number } {
  const from = Math.min(startedAt, nowAt)
  const to = Math.max(startedAt, nowAt)
  if (to - from >= snap) return { from, to }
  // Grown inside the drawable hours, not the padded ones: a press on the last drawable
  // minute must not be given its five minutes out in the padding, where the block it makes
  // would never be drawn again. See minutesAt.
  const grown = Math.min(window.clip.to, from + snap)
  return { from: Math.max(window.clip.from, grown - snap), to: grown }
}

// How tall the row of day headings is: one line of words and one for a day's note, always.
//
// One answer for the whole week rather than one per column, because the five columns and the
// two axes have to line up -- a column that sized itself to its own words would put Tuesday's
// name half a line above Monday's, which is what the alignment note in week-grid is about.
//
// And the same answer in every week, whether or not any day of this one carries a note. Sized
// to what each week happens to hold, the row grew and shrank as a teacher stepped through the
// term: the whole grid jumped a line on the week of the assembly and back again on the next,
// which reads as the page reloading rather than as a note appearing. The line is kept empty
// instead, and a week with nothing to say in it centres its names in the space.
export function headHeight(words: WeekText): number {
  return words.headH + words.noteH
}
