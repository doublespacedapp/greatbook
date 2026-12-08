import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { StoreApi } from 'zustand/vanilla'

import { common, tour } from '@/copy'
import type { UiPrefs, View } from '@/store'

import { Button } from '../components/ui/button'
import { anchorRoot, findAnchors } from './anchors'
import { type Rect, placeCard, unionOf } from './place-card'
import type { Stop, StopId } from './steps'
import { type WayOfLooking, layoutViews, readLayout, writeLayout } from './view-layout'

// How long to wait for the element a stop points at.
//
// Every view but Grades arrives lazily, so an anchor is never there on the frame the tab
// changes. About two seconds at sixty frames a second, after which the stop gives up
// looking and is read as a card in the middle of the screen instead. Each stop was already
// checked against the gradebook before the tour started, so reaching this is a fault -- an
// anchor renamed out from under a stop -- and the teacher should not pay for it with a step
// that vanishes from a tour that has already counted it.
const FRAMES_TO_WAIT = 120

// How long the ring stays on the last thing pointed at while the next is looked for.
//
// A stop on the tab already showing is found on the first look, so it never reaches this
// and the ring goes straight from one control to the next. A stop on a tab that has yet to
// arrive would otherwise sit ringing the control before it and claiming, in words, to be
// ringing something else; after a fifth of a second it lets go and waits in the middle.
const FRAMES_TO_HOLD = 12

type Props = {
  // The stops to walk, already settled: which of a tour's stops have something to point
  // at is decided before the tour starts, so this walks a list and decides nothing. That
  // is also what keeps "Step 4 of 12" from moving under the teacher.
  stops: readonly Stop[]
  // The preferences driving the tabs: the teacher's own for a tour of their gradebook,
  // the sandbox's for a tour of the sample class. The runner does not know which.
  prefs: StoreApi<UiPrefs>
  // Called as each stop is shown, so a tour left halfway is not replayed from the top.
  onSeen: (id: StopId) => void
  onEnd: () => void
}

export function TourHost({ stops, prefs, onSeen, onEnd }: Props) {
  // Always the start of the list it was handed. Which stops that list holds is settled
  // before the tour runs -- one tab's worth for the question mark on a tab, the new ones
  // for the offer -- so there is nothing to seek to here, and "Step 1 of 6" is right by
  // construction rather than by counting around a starting point.
  const [index, setIndex] = useState(0)

  const view = useStore(prefs, (p) => p.view)
  const setView = useStore(prefs, (p) => p.setView)
  // Taken off the store when it is called rather than subscribed to, because which of
  // the four setters a stop needs depends on the tab it names.
  const setLayout = useCallback(
    (v: View, layout: WayOfLooking) => {
      writeLayout(prefs.getState(), v, layout)
    },
    [prefs],
  )

  // Where the teacher was before the tour, put back however it ends: the tab, and the
  // layout each of the four two-layout tabs was left in, because a stop can change those
  // too. Only matters for a tour of their own gradebook, where these are their real
  // preferences; in the sandbox the store is dropped with the tour and this costs
  // nothing.
  const cameFrom = useRef(view)
  const layoutsWere = useRef(layoutViews.map((v) => [v, readLayout(prefs.getState(), v)] as const))

  const stop = stops[index]
  const last = index === stops.length - 1

  const end = useCallback(() => {
    // Their own tab and their own layouts, put back before anything else happens.
    // Whoever started the tour decides what leaving means for the stops that were not
    // reached.
    for (const [v, layout] of layoutsWere.current) {
      if (layout !== undefined) writeLayout(prefs.getState(), v, layout)
    }
    setView(cameFrom.current)
    onEnd()
  }, [onEnd, prefs, setView])

  const back = useCallback(() => {
    setIndex((i) => Math.max(0, i - 1))
  }, [])

  // Going on from the last stop is the end of the tour, so there is one way out of it
  // however it is reached: the Done button or the arrow keys.
  const advanceOrEnd = useCallback(() => {
    if (last) end()
    else setIndex((i) => i + 1)
  }, [end, last])

  // Recorded as it is shown rather than when the tour finishes, so leaving halfway keeps
  // what was read and picks up from there.
  useEffect(() => {
    if (stop !== undefined) onSeen(stop.id)
  }, [onSeen, stop])

  // A tour whose stops all turned out to be unsatisfiable has nothing to show. Nothing
  // offers one, so this is the belt to that brace.
  useEffect(() => {
    if (stops.length === 0) onEnd()
  }, [onEnd, stops.length])

  if (stop === undefined) return null

  return (
    <Running
      stop={stop}
      step={index + 1}
      of={stops.length}
      first={index === 0}
      last={last}
      view={view}
      setView={setView}
      setLayout={setLayout}
      onBack={back}
      onNext={advanceOrEnd}
      onSkip={end}
    />
  )
}

type RunningProps = {
  stop: Stop
  step: number
  of: number
  first: boolean
  last: boolean
  view: UiPrefs['view']
  setView: UiPrefs['setView']
  setLayout: (view: View, way: WayOfLooking) => void
  onBack: () => void
  onNext: () => void
  onSkip: () => void
}

// The tour on the screen: the wall around it, the ring, and the card.
//
// One of each for the whole tour, not one per stop. This used to be keyed on the stop's
// id, which reset every measurement by remounting -- and took the dimming, the ring and
// the card off the screen with it between one stop and the next, which is a flash on
// every press of Next. Nothing here unmounts now; the ring moves, and the card moves with
// it.
function Running({
  stop,
  step,
  of,
  first,
  last,
  view,
  setView,
  setLayout,
  onBack,
  onNext,
  onSkip,
}: RunningProps) {
  // What was found, and for which stop. Kept when the stop changes rather than cleared,
  // so the ring stays where it was while the next thing is looked for.
  const [aim, setAim] = useState<{ for: StopId; targets: Element[] } | undefined>()
  // The stop that has been looking long enough that going on pointing at the one before
  // it would be a lie. A stop with no anchor at all needs no state for this: it is read in
  // the middle by the shape of the stop rather than by anything that happened.
  const [lostFor, setLostFor] = useState<StopId | undefined>()
  const [spot, setSpot] = useState<Rect | undefined>()
  const [placed, setPlaced] = useState<{ top: number; left: number } | undefined>()
  const cardRef = useRef<HTMLDivElement | null>(null)

  const wants = stop.view

  // The tab this stop is about, and the layout inside it, before anything is looked for
  // on it. Both, because for four of the tabs the tab alone does not settle whether the
  // anchor is on the screen at all.
  useEffect(() => {
    if (wants === null) return
    if (wants !== view) setView(wants)
    if (stop.layout !== undefined) setLayout(wants, stop.layout)
  }, [setLayout, setView, stop.layout, view, wants])

  // Find what the stop points at, waiting for the view to arrive.
  const anchor = stop.anchor
  const stopId = stop.id
  useEffect(() => {
    if (anchor === null) return
    if (wants !== null && wants !== view) return
    let frame = 0
    let waited = 0
    const look = () => {
      // Scoped to the shell on screen. See anchorRoot: with the sample class open, the
      // teacher's own shell is still mounted underneath carrying every one of these names.
      const found = findAnchors(anchor, anchorRoot())
      // A found element with no size is a view mid-mount, not an answer -- or it is on a
      // tab the teacher has left, which the shell keeps in the page and off the screen.
      // Those carry the same names as the tab being looked at, so only what has a size is
      // pointed at: a ring drawn round the pair would stretch to the corner of the window.
      const sized = found.filter((el) => el.getBoundingClientRect().width > 0)
      if (sized.length > 0) {
        setAim({ for: stopId, targets: sized })
        setLostFor(undefined)
        return
      }
      waited += 1
      if (waited === FRAMES_TO_HOLD) setLostFor(stopId)
      if (waited > FRAMES_TO_WAIT) {
        // A fault rather than a stop with nothing to say, so it is said out loud where a
        // developer will see it. The teacher reads the stop either way, in the middle of
        // the screen with nothing ringed.
        console.warn('Tour stop found nothing named:', stopId, anchor)
        return
      }
      frame = requestAnimationFrame(look)
    }
    look()
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [anchor, stopId, view, wants])

  // Measure, and keep measuring: the grid scrolls inside itself, the window resizes, and
  // a toolbar rewraps when it does.
  const targets = aim?.targets
  useLayoutEffect(() => {
    if (targets === undefined || targets.length === 0) return
    const measure = () => {
      const rects = targets.map((el) => {
        const r = el.getBoundingClientRect()
        return { top: r.top, left: r.left, width: r.width, height: r.height }
      })
      setSpot(unionOf(rects))
    }

    // Brought to the middle of whatever is scrolling it, rather than rescued only once
    // it has fallen off the bottom. Sideways as well: all four grids scroll horizontally
    // inside themselves, and a column half a screen to the right is as good as absent.
    // Measured again on the following frame, so the rectangle used is where it settled.
    const target = targets[0]
    if (target !== undefined) {
      // centered, unless it is too tall to center.
      //
      // A block taller than the window cannot be brought to the middle: the browser puts
      // its center on the screen, which leaves the heading -- the part being pointed at --
      // above the top edge, and the ring drawn around it starting off-screen. Settings has
      // two blocks like that. For those, the top is what a teacher needs to see.
      const tall = target.getBoundingClientRect().height > window.innerHeight * 0.75
      target.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'center' })
    }
    const settled = requestAnimationFrame(measure)
    measure()

    window.addEventListener('resize', measure)
    // Capturing, so that scrolling inside the grid's own scroller counts and not only
    // the window.
    window.addEventListener('scroll', measure, true)
    const observer = new ResizeObserver(measure)
    for (const el of targets) observer.observe(el)
    return () => {
      cancelAnimationFrame(settled)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      observer.disconnect()
    }
    // stopId as well as the elements, so moving between two stops always brings the new
    // one into view. Without it this ran only when the element list changed identity, and
    // a stop that pointed into a page already showing its anchor never scrolled at all --
    // the tour walked down Settings while the page stayed where it was.
  }, [targets, stopId])

  // Whether anything is ringed at all. A stop with nothing to point at, and a stop still
  // looking for what it points at, are read the same way: in the middle, with the screen
  // dimmed and no ring anywhere.
  const ringing = anchor !== null && lostFor !== stopId && spot !== undefined

  // Then put the card where it goes: beside what is ringed, or in the middle when
  // nothing is. Both in window coordinates rather than one of them in per cents, so that
  // moving between the two is a move rather than a jump.
  useLayoutEffect(() => {
    const card = cardRef.current
    if (card === null) return
    const box = card.getBoundingClientRect()
    const size = { width: box.width, height: box.height }
    const screen = { width: window.innerWidth, height: window.innerHeight }
    if (ringing) {
      const at = placeCard(spot, size, screen, stop.prefer ?? 'below')
      setPlaced({ top: at.top, left: at.left })
      return
    }
    setPlaced({
      top: Math.max(0, (screen.height - size.height) / 2),
      left: Math.max(0, (screen.width - size.width) / 2),
    })
    // stopId is here because the card is as tall as its own words, so a stop with more of
    // them has to be placed again even when what is ringed has not moved.
  }, [ringing, spot, stop.prefer, stopId])

  useEffect(() => {
    cardRef.current?.focus()
  }, [])

  // Escape leaves, the arrows walk, and Enter goes on. On the document rather than the
  // card, so a key still works if focus has wandered.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onSkip()
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        onNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        onBack()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [onBack, onNext, onSkip])

  // Where the ring sits when there is nothing to ring: the middle of the window, with no
  // size. The shadow around it still covers the screen, so the dimming is unbroken from
  // the first stop to the last, and the hole opens out of the middle rather than the
  // whole overlay appearing.
  const hole: Rect = ringing
    ? { top: spot.top - 3, left: spot.left - 3, width: spot.width + 6, height: spot.height + 6 }
    : { top: window.innerHeight / 2, left: window.innerWidth / 2, width: 0, height: 0 }

  return (
    <>
      {/* Everything the tour is not pointing at. Swallows every pointer event: the tour
          describes the screen rather than asking for anything to be done to it, and a
          stray click that narrowed a filter would leave the next stop pointing at
          something that had moved. It is also what makes the stop about Print safe.

          Transparent: the dimming is the ring's shadow, so that there is one thing on
          screen doing it and no moment when two of them disagree. */}
      <div
        className="fixed inset-0 z-[60]"
        // Not a button and not labeled: a screen reader is served by the card, which is
        // a modal dialog, and this is the wall around it.
        aria-hidden
        onPointerDown={(e) => {
          e.preventDefault()
        }}
        onWheel={(e) => {
          e.preventDefault()
        }}
      />

      {/* The hole in it. One element with an enormous shadow rather than four rectangles
          around the anchor: one thing to measure, one thing to move, and the cutout takes
          the corner radius of whatever it is over. */}
      <div
        aria-hidden
        className="tour-moves pointer-events-none fixed z-[65] rounded-sm"
        style={{
          top: hole.top,
          left: hole.left,
          width: hole.width,
          height: hole.height,
          boxShadow: '0 0 0 9999px rgb(0 0 0 / 45%)',
          outline: ringing ? '1px solid var(--primary)' : 'none',
        }}
      />

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className={
          'bg-card tour-moves fixed z-[70] w-80 rounded-lg border p-4 shadow-lg outline-none ' +
          // Only ever true on the very first frame of the tour, before the card has been
          // measured and so before there is anywhere to put it.
          (placed === undefined ? 'invisible' : '')
        }
        style={placed === undefined ? { top: 0, left: 0 } : { top: placed.top, left: placed.left }}
        onKeyDown={(e) => {
          // Kept inside the card, which holds three buttons. A trap rather than a
          // dependency, because there is nothing else on screen to reach.
          if (e.key !== 'Tab') return
          const buttons = e.currentTarget.querySelectorAll('button')
          const firstButton = buttons[0]
          const lastButton = buttons[buttons.length - 1]
          if (firstButton === undefined || lastButton === undefined) return
          if (e.shiftKey && document.activeElement === firstButton) {
            e.preventDefault()
            lastButton.focus()
          } else if (!e.shiftKey && document.activeElement === lastButton) {
            e.preventDefault()
            firstButton.focus()
          }
        }}
      >
        {/* Spoken when it changes, because the card itself no longer arrives and leaves
            between stops and a screen reader has nothing else to notice. */}
        <div aria-live="polite">
          <div className="text-muted-foreground text-xs">{tour.card.stepOf(step, of)}</div>
          <h2 id="tour-title" className="mt-1 text-sm font-semibold">
            {stop.title}
          </h2>
          <p id="tour-body" className="text-muted-foreground mt-1 text-sm">
            {stop.body}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            {tour.card.skip}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={first} onClick={onBack}>
              {common.back}
            </Button>
            <Button size="sm" onClick={onNext}>
              {last ? common.done : common.next}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
