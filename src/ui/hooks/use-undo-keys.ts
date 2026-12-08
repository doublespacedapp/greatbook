import { useEffect } from 'react'

import { useStores } from '../app-context'
import { sandboxRoot } from '../tour/anchors'

// Ctrl+Z and Ctrl+Y, everywhere in the app.
//
// On the document rather than on the grid, because undo is about the gradebook and not
// about one screen of it: a teacher who has just renamed a class in Setup or deleted a
// behavior on the Behaviors tab means the same thing by Ctrl+Z as one standing in the
// spreadsheet. The store is read through getState rather than subscribed to, so this
// listener is registered once and never re-registered as history grows.
//
// Both Windows spellings of redo are taken, since teachers arrive with either: Ctrl+Y,
// which is what Excel and Word use, and Ctrl+Shift+Z, which is what the browser and most
// of the web use.
//
// Two shells can be mounted at once: the teacher's own, and the tour's sample class over
// the top of it. Both call this, so exactly one of them has to answer, and the one that
// answers is the one on screen. The sample class covers the window while it is open, so it
// takes the keyboard and the shell underneath stands down until it closes. Deciding that
// by looking for the sandbox, rather than by having the sample refuse to listen at all, is
// what lets a teacher poking at the sample undo their own poking.
export function useUndoKeys(embedded: boolean): void {
  const { gradebook } = useStores()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (gradebook.getState().replacementPending) return
      if (!e.ctrlKey && !e.metaKey) return
      if (!embedded && sandboxRoot() !== null) return
      if (e.altKey) return
      // A caret in a text box has its own undo, and it is the one a teacher means while
      // they are still typing. That covers the grid's cell editor, which is an input, so
      // a half-typed score is taken back a character at a time rather than the last saved
      // score being rolled off the document underneath it.
      if (isTyping(e.target)) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) gradebook.getState().undo()
      else if (key === 'y' || (key === 'z' && e.shiftKey)) gradebook.getState().redo()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [embedded, gradebook])
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}
