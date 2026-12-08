import { useState } from 'react'
import { createPortal } from 'react-dom'

import { usePortalHome } from '../components/portal-home'

// What a chart on the Data tab says on hover, drawn at the pointer.
//
// The app's own hover card (see HoverHint) hangs off the middle of the thing hovered, which
// is right for a button and wrong for a bar: a bar can be the width of the card, so the
// words opened a hand's width from where the teacher was pointing, and on a bar cut in
// parts it was not clear which part they were about. This one follows the pointer.
//
// One per chart. `over` gives a mark the handlers that open it with that mark's lines; a
// mark with nothing to say gets none. `hint` is the card itself, drawn once by the chart.
type At = { x: number; y: number; lines: readonly string[] }

type Handlers = {
  onPointerMove?: (e: React.PointerEvent) => void
  onPointerLeave?: () => void
}

// The card's widest, in pixels: max-w-xs. Past this far from the right edge it opens to the
// left of the pointer instead, so it is never cut off by the window.
const WIDEST = 320
const OFFSET = 14

export function usePointerHint(): {
  over: (lines: readonly string[] | undefined) => Handlers
  hint: React.ReactNode
} {
  const [at, setAt] = useState<At | null>(null)
  // Inside the tab it belongs to, so it leaves the screen with the tab. See PortalHome.
  const home = usePortalHome()
  const over = (lines: readonly string[] | undefined): Handlers =>
    lines === undefined || lines.length === 0
      ? {}
      : {
          onPointerMove: (e) => {
            // A part of a bar sits inside the bar's track, which may have words of its own.
            // The innermost mark under the pointer is the one being asked about.
            e.stopPropagation()
            setAt({ x: e.clientX, y: e.clientY, lines })
          },
          onPointerLeave: () => {
            setAt(null)
          },
        }
  const flip = at !== null && at.x + OFFSET + WIDEST > window.innerWidth
  const hint =
    at === null
      ? null
      : createPortal(
          <div
            role="tooltip"
            className="bg-popover text-popover-foreground pointer-events-none fixed z-50 flex w-max max-w-xs flex-col gap-1 rounded-md border p-2 text-xs break-words shadow-md"
            style={{
              top: at.y + OFFSET,
              ...(flip ? { right: window.innerWidth - at.x + OFFSET } : { left: at.x + OFFSET }),
            }}
          >
            {at.lines.map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>,
          home ?? document.body,
        )
  return { over, hint }
}
