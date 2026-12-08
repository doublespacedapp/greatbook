import { useEffect, useRef, useState } from 'react'

import { fittedScale } from './calendar-geometry'

// How much room a scrollbar takes in this browser, measured once from a box that has one.
//
// A constant of the browser rather than of the app: fifteen pixels or so where scrollbars sit
// in the layout, and nothing at all where they are drawn over the content, as they are on a
// Mac and on a touchscreen. Measured rather than assumed, because assuming either answer is
// wrong on half the machines the app runs on.
let thickness: number | undefined
function scrollbarThickness(): number {
  if (thickness !== undefined) return thickness
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden'
  document.body.append(probe)
  thickness = probe.offsetHeight - probe.clientHeight
  probe.remove()
  return thickness
}

// How tall a minute should be in the pane the schedule has been given.
//
// The scale used to be one number, chosen so that a six-and-a-half hour day fits 1366 by
// 768 -- the smallest display the app targets -- and it stayed that number on every other
// display. On a 2560 by 1440 screen the week drew the same 651 pixels it drew on a laptop
// and left half the pane empty underneath, with every block as short as it had been: a
// teacher with a big monitor got a small schedule and a lot of nothing.
//
// Measured rather than worked out from the window size, because what matters is the pane the
// grid is in and not the screen it is on: the toolbar, the tab strip and the panel all take
// their share first, and the sample's strip takes another. Watched, so that a window dragged
// wider, a panel opening and a day whose hours change all settle without the teacher doing
// anything.
// Returns the scale and the height it was measured against. The height is the other thing
// the grid wants it for: a window narrower than the pane is padded with empty hours to fill
// it, and how much padding that is can only be worked out from the room there is. See
// padToPane.
export function useFittedScale(
  pane: React.RefObject<HTMLElement | null>,
  window: { from: number; to: number },
  bounds: { min: number; max: number },
): { px: number; paneHeight: number } {
  const [height, setHeight] = useState(0)
  const watched = useRef<HTMLElement | null>(null)
  const watching = useRef<ResizeObserver | null>(null)

  // Deliberately no dependency list.
  //
  // What this measures is mounted and unmounted underneath a component that stays: switching
  // the span to Day takes the week's pane out of the document and switching back puts a new
  // one in, while the view holding this hook renders throughout. Keyed on the ref -- which is
  // one stable object -- the effect ran once, against the first week's pane, and never again:
  // coming back from a day, the observer was still watching a node that was no longer in the
  // document, so nothing re-measured and the week drew at the floor scale in a pane half as
  // tall again. Asking every render whether the node on screen is still the node being
  // watched is one identity check, and it is the only thing that catches a remount.
  useEffect(() => {
    const el = pane.current
    if (el === watched.current) return
    watching.current?.disconnect()
    watched.current = el
    if (el === null) return

    // The scrollport, which is the height a day has to fill. Not the content: the content's
    // height is what this decides, so reading it back would chase itself.
    //
    // The whole box less the room a sideways scrollbar takes, whether or not there is one at
    // this moment. That is the one number here that does not move, and it has to be: the
    // scrollport's own height is smaller while a sideways scrollbar is showing, and one shows
    // the moment the editor opens -- the week widens by the panel's width so that the covered
    // column can be scrolled out from under it. Measured against the scrollport, opening the
    // editor therefore made the day fifteen pixels shorter, which drops the scale, which can
    // drop a step of the type ladder: pressing a block shrank the words on the whole week and
    // brought up a scrollbar that had not been there. Reserving the space always costs those
    // fifteen pixels once and nothing ever changes.
    const measure = () => {
      const box = el.offsetHeight - scrollbarThickness()
      // A pane on its way out of the document reports nothing, and a nothing that reached the
      // scale would be the last thing this hook was told before the span changed -- so the
      // week came back at its floor. Nothing is not a measurement; the last real one stands.
      if (box > 0) setHeight(box)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    watching.current = observer
    measure()
  })

  // The observer outlives each element it watches, so it is stopped when the view goes rather
  // than when the element does.
  useEffect(
    () => () => {
      watching.current?.disconnect()
    },
    [],
  )

  // Nothing measured yet on the first render, which is every first render: the floor is the
  // scale the app used before any of this, so the day drawn before the observer reports is
  // the day a laptop has always drawn rather than a flash of something else.
  return { px: fittedScale(height, window, bounds.min, bounds.max), paneHeight: height }
}
