import { toast } from 'sonner'

import { shell } from '@/copy'

import { useEarlierCopies, usePrefs, useStores } from '../app-context'

// Keeping a copy, from the three places that offer it: the top bar, the reminder, and
// Settings. One copy of this because it is one decision.
//
// One path, and that is the whole point of it. There used to be two -- a settled place
// written over under a fixed name, and a save dialog under a dated one -- so the same
// button produced a different file depending on state, which is why a dated copy did not
// appear when one was expected. Now every copy in the app, however it was asked for, is
// written by the store's one writer under the one dated name and into the one place the
// history is kept.

export function useBackUp(): () => void {
  const stores = useStores()

  return () => {
    void stores.earlierCopies
      .getState()
      .takeOneNow()
      .then((written) => {
        written.match(
          (fileName) => {
            toast(shell.backups.saved(fileName))
          },
          (problem) => {
            toast(shell.backups.failed(problem.message))
          },
        )
      })
  }
}

// Choosing the folder the copies go into, offered during first run and in Settings and
// nowhere else. It has to be called from a click, because it opens a folder dialog.
//
// One copy is taken straight away. A teacher who has just said where these belong should
// find a file there, not an empty folder and a promise about later.
export function useChooseCopiesFolder(): () => Promise<void> {
  const stores = useStores()
  const noticeDismissed = usePrefs((p) => p.setAutoBackupNoticeDismissed)

  return async () => {
    await stores.earlierCopies.getState().chooseFolder()
    const settled = stores.earlierCopies.getState().place
    if (settled.kind !== 'inFolder') return
    noticeDismissed(false)
    toast(shell.backups.willGoTo(settled.shownAs))
  }
}

// Whether the offer of a folder is worth showing at all. False on Firefox, Safari and
// iPad, where there is no folder dialog to open.
export function useCanChooseCopiesFolder(): boolean {
  return useEarlierCopies((s) => s.canChooseFolder)
}
