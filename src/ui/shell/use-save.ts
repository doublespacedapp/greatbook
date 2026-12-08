import { useCallback } from 'react'
import { toast } from 'sonner'

import { shell } from '@/copy'
import { now } from '@/domain/dates'

import { useStores } from '../app-context'
import { needingTheTeacher } from './top-bar'
import { useBackUp } from './use-backup'

// Saving on purpose, which the app does not need and a teacher does.
//
// Everything here is already written without being asked: the working copy half a second
// after a keystroke, the file as soon as the gradebook changes, Google Drive every few
// minutes. So none of this makes a gradebook safer than it was a moment ago.
//
// It exists because that is not the question a teacher is asking. Ctrl+S is a decades-old
// habit and pressing it is how they check that the afternoon is safe; being told nothing
// happened, or worse being handed the browser's own "save this page" dialog, answers a
// question they did not ask. What this does is the honest version of what they meant:
// everything still waiting to be written goes now, and they are told so.

// Writes the working copy and every other copy at once, rather than when each was next
// due, and says what happened.
// Stable across renders, so whoever binds it to the keyboard can register one listener and
// leave it there rather than taking it down and putting it back on every keystroke.
export function useSaveNow(): () => Promise<void> {
  const stores = useStores()

  return useCallback(async () => {
    // The working copy first and always, which is the same order everything else in the
    // app writes in: it is the teacher's actual work, and the copies are behind it.
    const saved = await stores.gradebook.getState().flush()

    // Say so again, even when there was nothing to write.
    //
    // flush() returns at once for a gradebook that is already saved, so pressing Ctrl+S on
    // a resting gradebook changed nothing, the top bar had no reason to redraw, and the
    // teacher got no answer at all -- which is exactly the reassurance they pressed it for.
    // Recording the moment is honest: it was saved, and now it has been checked.
    //
    // Only where it really is saved. A write that failed says so, and must not be painted
    // over by the act of having asked.
    const after = stores.gradebook.getState()
    if (after.saveStatus.kind === 'saved') after.markSaved(now())

    // The working copy is answered for first, because it is the teacher's actual work and
    // every other copy is behind it.
    //
    // Saying "Saved" after a write that failed is the worst answer this can give. The top
    // bar already says "Could not save", so the app would be contradicting itself, and the
    // toast is the thing the teacher pressed the key to get.
    //
    // A bounded flush that still has pending work is also an explicit failure to drain.
    if (saved.isErr()) {
      toast.error(shell.topBar.couldNotSaveHere)
      return
    }

    // "Saved" on its own would be a lie while a copy is stuck. The banner and Settings
    // both already say which and why, so this points rather than explains.
    const stuck = needingTheTeacher(stores.destinations.getState().kept)
    const said = toast(stuck === undefined ? shell.topBar.savedNow : shell.topBar.savedHereOnly)

    // The other copies go now rather than when each was next due, which for Google Drive
    // means a few minutes sooner than it would have gone by itself.
    //
    // Not waited on before the word appears, and that is the point of it being last. A
    // copy in Drive is a network round trip, and holding "Saved" behind one made a teacher
    // press Ctrl+S and watch nothing happen for a second -- while their actual work had
    // been safe on this computer since the line above.
    //
    // Waited on afterwards, though, and the same toast is rewritten when it lands. What
    // the teacher reads into "Saved" is that the afternoon is safe, and a copy in Drive is
    // most of what makes that true; leaving the word where it was meant it said less than
    // it was taken to mean, every time. Rewritten rather than added to, by the id the
    // first one was given, so pressing Ctrl+S twice is never two lines saying the same
    // thing.
    void stores.destinations
      .getState()
      .writeNow()
      .then(() => {
        const kept = stores.destinations.getState().kept
        // Nowhere else a copy is kept, so there is nothing for the second word to report
        // and "Other copies are up to date" would be about copies that do not exist.
        // A teacher carrying on in a browser with no file is exactly this case.
        if (kept.length === 0) return
        const after = needingTheTeacher(kept)
        toast(after === undefined ? shell.topBar.savedEverywhere : shell.topBar.savedHereOnly, {
          id: said,
        })
      })
  }, [stores])
}

// The button in the top bar: the same save, and a dated backup beside it.
//
// Two things under one symbol because a teacher reaching for a floppy disk means both --
// put my work away safely -- and the app has no reason to make them ask twice. The save
// goes first so that the backup is taken of a gradebook that has just been written rather
// than one that was about to be.
export function useSaveAndBackUp(): () => void {
  const saveNow = useSaveNow()
  const backUp = useBackUp()

  return useCallback(() => {
    void saveNow().then(backUp)
  }, [backUp, saveNow])
}
