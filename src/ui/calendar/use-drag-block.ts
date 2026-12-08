import { useCallback, useRef, useState } from 'react'

import {
  type DayWindow,
  SNAP_MINUTES,
  columnsBetween,
  minutesAt,
  spanFromDrag,
} from './calendar-geometry'

// A drag across the week: sweeping up the blocks it crosses, or drawing a new one.
//
// One gesture with two meanings, decided once when the pointer goes down and by nothing
// afterwards. A plain drag sweeps; Alt held at the press draws.
//
// Which way round that is took a teacher to settle. Drawing had the plain drag, on the
// reasoning that dragging out a block is how a week gets built -- and then somebody
// building one from scratch reached for the Add block button every time. Three things were
// against the drag and none was taste: it worked in the week and not in the day, where the
// button was already the only way; a press that never moved still made a block, so no click
// anywhere on the grid was free; and a drag says one day at one time where a block says
// "Math, Mon-Fri, 9:00-10:05", so it filled in two fields and left the panel to do the rest.
// Drawing suits a one-off. A timetable is not mostly one-offs.
//
// So the plain drag buys what it is worth more for -- selecting, which is what the delete
// controls and everything built on them need -- and drawing keeps the gesture behind Alt.
//
// The arithmetic lives in calendar-geometry so it can be tested without a browser: jsdom
// has no layout, so `getBoundingClientRect` is all zeroes there and the gesture itself is
// checked by scripts/calendar-drag-walk.mjs against a real one.

// What a day column is marked with, so that a drag can measure the column it began in
// rather than the track inside it. The two differ by the rail, the gaps and the padding,
// which is most of a narrow column -- see columnsBetween for what measuring the wrong one
// did to a drag sideways.
export const COLUMN_MARK = 'data-calendar-column'

// Which half of a column a surface is: the room, or away from it. Nothing in the app reads
// it -- the place a drag lands in is passed to onDrawStart directly -- but a column is two
// tracks with a divider down the middle now, so its centre is the one part of it a drag
// cannot start on, and anything aiming at a column from outside needs to be told where the
// surfaces are. See scripts/calendar-drag-walk.mjs.
export const TRACK_MARK = 'data-calendar-track'

// How far a pointer has to move before the press counts as a drag rather than a click.
//
// It only decides what a press that began *on a block* meant. A hand resting on a mouse
// moves a pixel or two between pressing and letting go, and any less than this would turn
// some attempts to open a block into a five-minute block drawn over it.
const A_DRAG = 4

// How close to an edge of the pane the pointer has to be before the week scrolls under it,
// and how fast it goes.
//
// Both ways. A school day can be taller than the pane, so a block from the last period to
// the end of the day is longer than the screen -- without this the drag stopped at the edge
// and the block had to be drawn short and corrected in the panel afterwards. And the week is
// wider than the pane whenever the editor is open, by the width of the panel, so the column
// under the panel is off the side: a drag towards it had nowhere to go, which made the one
// column a teacher most often wants to extend a block onto the one they could not.
const EDGE = 40
const EDGE_SPEED = 12

// What the pointer is doing, as the views have to draw it.
//
// The two carry the same span and the same columns, because the maths is the same; what
// differs is what the release means and what is drawn while it happens -- a ghost block for
// one, a wash over the columns for the other.
export type DragKind = 'draw' | 'sweep' | 'move' | 'resize'

// How deep the zone at each end of a block is, and the most of a block the two may eat
// between them.
//
// Both, because either alone is wrong. A fixed band leaves a fifteen-minute block with no
// middle, so it could never be moved; a pure fraction makes the zones on an all-morning
// block half an hour deep, so a press in the middle of Math resizes it.
const EDGE_GRAB = 9
const EDGE_SHARE = 1 / 3

// How deep the zone is on a block of this height, for the block to draw its ends with.
export function grabDepth(height: number): number {
  return Math.min(EDGE_GRAB, height * EDGE_SHARE)
}

// Which end of a block the pointer took hold of, or nothing for the middle of it.
//
// Read off the element the press landed on rather than measured against the block's
// rectangle. Measured, it was six pixels with no cursor over them and no mark on the box,
// which is a gesture only its author can find -- the first teacher to try it reported that
// stretching a block did not work. The block draws the two ends now, so the thing that says
// where to press is the same thing the press is read from, and the depth cannot drift from
// what is on screen.
function edgeAt(target: Element): 'top' | 'bottom' | undefined {
  const mark = target.closest('[data-block-edge]')?.getAttribute('data-block-edge')
  return mark === 'top' || mark === 'bottom' ? mark : undefined
}

// What the week wrote on the block under the pointer. Undefined where the press was not on
// one, or where the element is not carrying its numbers -- the day view's blocks do not.
function readBlock(box: Element | null): HeldBlock | undefined {
  if (box === null) return undefined
  const id = box.getAttribute('data-block-id')
  const date = box.getAttribute('data-block-date')
  const start = Number(box.getAttribute('data-block-start'))
  const end = Number(box.getAttribute('data-block-end'))
  if (id === null || date === null || !Number.isFinite(start) || !Number.isFinite(end)) {
    return undefined
  }
  return { id, date, start, end }
}

export type HeldBlock = {
  readonly id: string
  readonly date: string
  readonly start: number
  readonly end: number
}

// Where a block being moved or stretched has got to.
//
// Up and down only. Sideways would mean changing the day, and for a row that runs Monday to
// Friday there is no honest answer to dragging Tuesday's copy onto Wednesday: it is either
// a split or a shift of the whole pattern, and a gesture that guesses between them rewrites
// a timetable. The day is changed in the editor, where the day boxes say what they do.
//
// A move keeps the block's length and slides both ends; a stretch holds one end still. Both
// are kept inside the hours on show and never let the block turn inside out.
function heldSpan(
  window: DayWindow,
  from: { held: HeldBlock | undefined; edge: 'top' | 'bottom' | undefined; minutes: number },
  at: number,
): { from: number; to: number } {
  const held = from.held
  if (held === undefined) return { from: at, to: at }
  const clip = window.clip
  if (from.edge === undefined) {
    const length = held.end - held.start
    const wanted = held.start + (at - from.minutes)
    const start = Math.max(clip.from, Math.min(wanted, clip.to - length))
    return { from: start, to: start + length }
  }
  if (from.edge === 'top') {
    const start = Math.max(clip.from, Math.min(at, held.end - SNAP_MINUTES))
    return { from: start, to: held.end }
  }
  const end = Math.min(clip.to, Math.max(at, held.start + SNAP_MINUTES))
  return { from: held.start, to: end }
}

export type Drawing = {
  readonly kind: DragKind
  // The block being moved or resized, and where it started out. Absent for the two gestures
  // that are not about a block that already exists.
  readonly held?: HeldBlock
  // How far a whole selection is being slid, in minutes, when the block taken hold of was
  // one of several picked out. Absent for a drag that carries only the block under it.
  //
  // One number for all of them rather than a span each: the blocks keep their lengths and
  // the gaps between them, which is the only reading of "move these five" that does not
  // rearrange the morning on the way. See groupSpan for how far it is allowed to go.
  readonly shift?: number
  readonly slots: readonly number[]
  readonly from: number
  readonly to: number
  // Which of the day's two tracks the drag began in, which is where the block is going
  // to be. A drag in the away track draws a block the class is away for -- otherwise it
  // would be drawn in one half of the column and saved into the other.
  //
  // Meaningless for a sweep, which takes both tracks of every column it crosses: a sweep
  // down the lessons has to take the pull-outs beside them or clearing a day leaves
  // children marked out of a room nobody was in. See sweptBy.
  readonly place: 'here' | 'away'
  // The column the pointer is in, so one readout is drawn rather than one per column.
  readonly pointerSlot: number
  // Where the pointer was, for a question that has to be asked at the place the answer is
  // about: a menu parked at the drop point rather than adrift at the top of the screen.
  readonly pointerX: number
  readonly pointerY: number
}

type Started = {
  kind: DragKind
  held: HeldBlock | undefined
  // The outermost ends of the selection this block belongs to, where it belongs to one of
  // several. Undefined for a drag that is about the held block alone.
  group: { from: number; to: number } | undefined
  edge: 'top' | 'bottom' | undefined
  slot: number
  minutes: number
  place: 'here' | 'away'
  track: HTMLElement
  slots: number[]
  // Whether the press landed on a block. See A_DRAG.
  onBlock: boolean
  fromX: number
  fromY: number
  x: number
  y: number
  moved: boolean
}

export function useDragBlock(
  // The scrolling pane the week is drawn in, so a drag that reaches its edge can move it.
  pane: React.RefObject<HTMLElement | null>,
  window: DayWindow,
  // The slots on screen, left to right, so a drag across columns knows which it crossed.
  slots: readonly number[],
  onDone: (drawing: Drawing) => void,
  // A press on empty grid that never became a drag. The week puts the selection down.
  onClick: () => void,
  // The earliest start and latest end of the selection this occurrence belongs to, or
  // undefined where it is not in one or is the only thing in it.
  //
  // Asked of the view rather than worked out here, because the selection and the hours of
  // everything in it are the view's to know. What comes back is only used to stop the set at
  // the edge of the hours on show: clamped block by block, the ones that reach the edge
  // first would pile up against it and the morning would come out compressed.
  groupSpan?: (blockId: string, date: string) => { from: number; to: number } | undefined,
  // Whether Alt draws a new block here. The day view says no: it has one column and no way
  // to say which weekdays a drawn block repeats on, so the Add block button is the honest
  // way to make one there and always has been. Everything else -- sweeping, moving,
  // stretching -- means the same thing in both views and is wired in both.
  draws = true,
) {
  const [drawing, setDrawing] = useState<Drawing | undefined>(undefined)
  const started = useRef<Started | undefined>(undefined)

  const onDrawStart = useCallback(
    (slot: number, offsetY: number, event: React.PointerEvent, place: 'here' | 'away' = 'here') => {
      // Only the primary button, and never a pointer already dragging something else.
      if (event.button !== 0) return
      const track = event.currentTarget as HTMLElement
      // Whether the press landed on a block that is already there.
      //
      // A block used to stop the event, so the column underneath never heard it and a block
      // was the one part of the week a new one could not be drawn over -- which is exactly
      // where a teacher rearranging a day starts. Now the press goes through and what it
      // meant is settled by whether it moved: still, it opens the block under it; moved, it
      // draws. See the swallowed click below for how the two are kept apart.
      const onBlock = (event.target as HTMLElement).closest('button') !== null
      // The block the press landed on, if it landed on one, read off the element itself --
      // the press is handled here on the track, so there is nothing else to ask.
      const box = (event.target as HTMLElement).closest('[data-block-id]')
      const held = readBlock(box)
      // Which end of it the pointer took hold of, if it took hold of one. The ends are a
      // band at the top and the bottom of the box, never more than a third of it between
      // them: on a fifteen-minute block two full-depth bands would leave no middle to take
      // hold of, so a short block is all middle and is moved rather than stretched.
      const heldEdge = held === undefined ? undefined : edgeAt(event.target as Element)
      // What this drag is going to be, settled here and never read again.
      //
      // Latched at the press rather than checked as it goes, so letting Alt go part way
      // through does not change the gesture under the teacher's hand.
      const kind: DragKind =
        held !== undefined
          ? heldEdge === undefined
            ? 'move'
            : 'resize'
          : draws && event.altKey
            ? 'draw'
            : 'sweep'
      // Whether this drag carries the whole selection. Only a move: stretching one end of
      // five blocks at once has no honest reading -- they are different lengths, and the
      // same number of minutes added to each is not what "make these longer" means to
      // anyone. A stretch is about the block under the pointer, however many are picked.
      const group =
        held === undefined || heldEdge !== undefined ? undefined : groupSpan?.(held.id, held.date)
      const minutes = minutesAt(window, offsetY)
      started.current = {
        kind,
        held,
        group,
        edge: heldEdge,
        slot,
        minutes,
        place,
        track,
        slots: [...slots],
        onBlock,
        fromX: event.clientX,
        fromY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
      }

      // Where the pointer is now, in the week's own terms.
      //
      // The boxes are measured on every move rather than once at the press. They move: the
      // pane scrolls, under the wheel or under this drag's own edge scrolling, and a rect
      // taken when the press landed is wrong the moment it does -- which is what made a
      // drag jump the instant a teacher scrolled during one.
      const reading = (from: Started) => {
        const box = from.track.getBoundingClientRect()
        const column = (
          from.track.closest(`[${COLUMN_MARK}]`) ?? from.track
        ).getBoundingClientRect()
        const at = minutesAt(window, from.y - box.top)
        // Grown to a minimum only when a block is being drawn. A sweep keeps the true
        // height of the drag, because a sweep of no height has to select nothing: growing
        // it to five minutes is exactly what used to turn a bare click into a block, and
        // would now turn one into a selection of whatever it happened to land on.
        // How far a whole selection has been slid, clamped against its own outermost ends
        // so the set stops at the edge of the hours together.
        const group = from.group
        const shift =
          group === undefined
            ? undefined
            : Math.max(
                window.clip.from - group.from,
                Math.min(at - from.minutes, window.clip.to - group.to),
              )
        const span =
          from.kind === 'draw'
            ? spanFromDrag(window, from.minutes, at)
            : from.held === undefined
              ? { from: Math.min(from.minutes, at), to: Math.max(from.minutes, at) }
              : shift === undefined
                ? heldSpan(window, from, at)
                : // The held block moves by the same shift as the rest of them, rather than
                  // by its own clamp: it is one of the set now, not the thing the set
                  // follows.
                  { from: from.held.start + shift, to: from.held.end + shift }
        // Sideways only where sideways means something. A move and a stretch stay in the
        // column they began in -- see heldSpan -- so the pointer wandering into Wednesday
        // while dragging Tuesday's Math must not take the block with it.
        const crossed =
          from.held !== undefined
            ? [from.slot]
            : columnsBetween(from.slots, from.slot, column.left, column.width, from.x)
        return {
          ...span,
          kind: from.kind,
          ...(from.held === undefined ? {} : { held: from.held }),
          ...(shift === undefined ? {} : { shift }),
          slots: crossed,
          pointerSlot: crossed[crossed.length - 1] ?? from.slot,
          pointerX: from.x,
          pointerY: from.y,
          place: from.place,
        }
      }

      // Nothing is drawn until the pointer has actually travelled, whatever it started on.
      //
      // The threshold used to apply only to a press that began on a block, so a press on
      // empty grid drew a ghost on contact and made a block on release -- there was no way
      // to click anywhere on the week without creating something. A canvas that punishes a
      // stray click is a canvas nobody explores, which is half of why a teacher building a
      // week reached for the Add block button instead.
      const show = () => {
        const from = started.current
        if (from?.moved !== true) return
        setDrawing(reading(from))
      }

      // The week scrolls itself while the pointer is held near an edge, which a pointermove
      // alone cannot do: held still, no more events arrive, and the scrolling has to carry
      // on without them. Stopped when the drag ends.
      let frame = 0
      const edge = () => {
        const from = started.current
        const el = pane.current
        if (from === undefined || el === null) return
        // Only once the drag is real. An unmoved press used to scroll the pane under the
        // pointer, which is motion with nothing being dragged.
        if (from.moved) {
          const box = el.getBoundingClientRect()
          const near = (before: number, after: number) =>
            before < EDGE ? -EDGE_SPEED : after < EDGE ? EDGE_SPEED : 0
          const down = near(from.y - box.top, box.bottom - from.y)
          const across = near(from.x - box.left, box.right - from.x)
          const was = { top: el.scrollTop, left: el.scrollLeft }
          el.scrollTop = was.top + down
          el.scrollLeft = was.left + across
          // Only where something actually moved. Both ends of the week are a wall most of
          // the time, and redrawing the block on every frame of a drag held against one
          // would be work with nothing to show for it.
          if (el.scrollTop !== was.top || el.scrollLeft !== was.left) show()
        }
        frame = requestAnimationFrame(edge)
      }
      frame = requestAnimationFrame(edge)

      // Captured on the window rather than the column, because a drag that leaves the
      // column it began in is the whole point of drawing across days.
      const move = (e: PointerEvent) => {
        const from = started.current
        if (from === undefined) return
        from.x = e.clientX
        from.y = e.clientY
        if (
          Math.abs(e.clientX - from.fromX) > A_DRAG ||
          Math.abs(e.clientY - from.fromY) > A_DRAG
        ) {
          from.moved = true
        }
        show()
      }
      const up = () => {
        globalThis.removeEventListener('pointermove', move)
        globalThis.removeEventListener('pointerup', up)
        cancelAnimationFrame(frame)
        const from = started.current
        started.current = undefined
        setDrawing(undefined)
        if (from === undefined) return
        // A press that never travelled is a click, and the caller is told which kind so it
        // can put the selection down. A press on a block is the block's own click and is
        // left alone -- that is what opens it.
        if (!from.moved) {
          if (!from.onBlock) onClick()
          return
        }
        // A press that did move must not also count as a click on whatever it began on,
        // which is what a browser would make of a press and a release inside one block. The
        // next click is swallowed before it reaches anything.
        //
        // It matters more for a sweep than it ever did for a draw: a sweep released over a
        // block would otherwise open that block's panel on top of the selection it had just
        // made.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        globalThis.addEventListener('click', swallow, { capture: true, once: true })
        // In case no click follows at all -- a release outside the element pressed -- the
        // listener would otherwise sit there and eat the teacher's next press.
        setTimeout(() => {
          globalThis.removeEventListener('click', swallow, { capture: true })
        }, 0)
        onDone(reading(from))
      }
      globalThis.addEventListener('pointermove', move)
      globalThis.addEventListener('pointerup', up)
    },
    [pane, window, slots, onDone, onClick, groupSpan, draws],
  )

  return { drawing, onDrawStart }
}
