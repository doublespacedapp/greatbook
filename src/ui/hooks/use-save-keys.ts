import { useEffect } from 'react'

import { sandboxRoot } from '../tour/anchors'
import { useSaveNow } from '../shell/use-save'

// Ctrl+S, everywhere in the app.
//
// Taken for two reasons. The first is that a browser answers it with its own "save this
// page" dialog, which offers a teacher an HTML file of the screen they are looking at and
// has nothing to do with their gradebook -- so leaving it alone is worse than answering.
// The second is that pressing it is how a teacher checks their afternoon is safe, and
// being told nothing at all answers a question they did not ask.
//
// Cmd+S on a Mac, the same as everything else here.
//
// Unlike Ctrl+Z, a caret in a text box changes nothing: no text box has its own meaning
// for this, and a teacher half way through typing a score means it exactly as much as one
// who has just finished. So it is answered wherever the keyboard happens to be.
//
// Two shells can be mounted at once -- the teacher's own, and the tour's sample class over
// the top of it -- so exactly one has to answer, and it is the one on screen. The same
// rule useUndoKeys follows, for the same reason.
export function useSaveKeys(embedded: boolean): void {
  // Stable across renders, so this listener is registered once rather than taken down and
  // put back up on every keystroke a teacher makes.
  const saveNow = useSaveNow()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      if (e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() !== 's') return
      if (!embedded && sandboxRoot() !== null) return
      // Before anything else: this is what stops the browser's own dialog, and it has to
      // happen whether or not the save that follows succeeds.
      e.preventDefault()
      void saveNow()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [embedded, saveNow])
}
