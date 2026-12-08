import { useRef } from 'react'

// What lets Cmd+C, Cmd+X and Cmd+V reach a grid in Safari and in the Mac app.
//
// The grids take copy, cut and paste as clipboard events on their scroller, which has the
// keyboard but no text selected -- a block of cells is not a text selection. Chromium
// sends those events to whatever has the focus, so that is enough there. WebKit does not:
// it decides whether Copy, Cut and Paste can happen at all from the page's text selection,
// and with none, Copy and Cut are switched off and Paste is only on inside something
// editable. The shortcut then does nothing, with no event for the grid to hear.
//
// So on one of those chords the keyboard moves, for the length of one event, into a box
// that is editable and has its text selected. WebKit lets the command through, the
// clipboard event fires on the box and bubbles up to the scroller, and the grid's own
// handlers run exactly as they do in Chromium: they write or read the clipboard and cancel
// the default, so the box's text never goes anywhere. The keyboard comes back as soon as
// the event has passed.
//
// The key is not cancelled here. Cancelling it is what would stop the browser treating it
// as the shortcut.

export type ClipboardBridge = {
  // First thing in the grid's key handler, once an open editor has been ruled out. Ready
  // is whether the grid has a block to copy or paste into: without one its handlers would
  // do nothing, and the keyboard is better left where it is.
  onKeyDown: (e: React.KeyboardEvent, ready: boolean) => void
  // The box. The frame draws it inside the scroller, so the events it fires reach the
  // scroller's handlers.
  element: React.ReactNode
}

const MODIFIERS = new Set(['Meta', 'Control', 'Shift', 'Alt'])

function isClipboardChord(e: React.KeyboardEvent): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return false
  const key = e.key.toLowerCase()
  return key === 'c' || key === 'x' || key === 'v'
}

export function useClipboardBridge(
  scrollerRef: React.RefObject<HTMLDivElement | null>,
): ClipboardBridge {
  const boxRef = useRef<HTMLTextAreaElement>(null)

  const giveBack = () => {
    if (document.activeElement === boxRef.current)
      scrollerRef.current?.focus({ preventScroll: true })
  }

  return {
    onKeyDown: (e, ready) => {
      const box = boxRef.current
      if (box === null) return
      if (!isClipboardChord(e)) {
        // A chord that was let go of without a clipboard event, say Cmd+V with nothing on
        // the clipboard WebKit would paste, leaves the keyboard in the box. The next real
        // key takes it back. The key itself still bubbles on to the grid, so nothing is
        // lost.
        if (e.target === box && !MODIFIERS.has(e.key)) giveBack()
        return
      }
      if (!ready) return
      // Something to select: WebKit will not copy or cut an empty selection.
      box.value = ' '
      box.focus({ preventScroll: true })
      box.select()
    },
    element: (
      // Stuck to the scroller's corner with no size of its own, so it takes no room in
      // the layout and focusing it never scrolls the grid.
      <div aria-hidden className="pointer-events-none sticky top-0 left-0 h-0 w-0 overflow-visible">
        <textarea
          ref={boxRef}
          data-clipboard-bridge=""
          tabIndex={-1}
          // An iPad would otherwise raise its keyboard every time the box took the focus.
          inputMode="none"
          autoComplete="off"
          spellCheck={false}
          className="absolute top-0 left-0 size-px resize-none overflow-hidden border-0 p-0 opacity-0"
          onCopy={giveBack}
          onCut={giveBack}
          onPaste={giveBack}
        />
      </div>
    ),
  }
}
