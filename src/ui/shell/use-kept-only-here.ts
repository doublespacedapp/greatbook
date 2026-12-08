import { useEffect, useState } from 'react'

import { settings, shell } from '@/copy'
import { type PlaceKind, type Safety, readStorageState, safetyOf, worthSaying } from '@/store'

import { useDestinations, useEarlierCopies, usePrefs } from '../app-context'

// Whether the gradebook is kept anywhere but this browser, and what to say when it is
// not. Apart from the banner that shows it because only one banner is ever shown, and
// banners.tsx has to know whether this has anything to say before it renders anything.

export type KeptOnlyHereNotice = {
  text: string
  // Whether this will still be true tomorrow if nobody does anything, which decides
  // whether waving it away is remembered.
  forGood: boolean
  // The place to ask permission from, when that is what is wanted. Absent when what is
  // wanted is a file the teacher has not chosen yet.
  allowAgainFor: PlaceKind | undefined
}

export function useKeptOnlyHere(): KeptOnlyHereNotice | undefined {
  const kept = useDestinations((s) => s.kept)
  const needsPermission = useDestinations((s) => s.needsPermission)
  const backupsSurviveTheBrowser = useEarlierCopies((s) => s.survivesTheBrowser)
  const noticeDismissed = usePrefs((p) => p.keptOnlyHereNoticeDismissed)

  // Whether the browser promised not to throw its storage away, which decides only how
  // bad the worst case is. Asked once: it does not change while the app is open, and
  // asking costs nothing and needs no click.
  const [storagePersisted, setStoragePersisted] = useState(false)
  useEffect(() => {
    void readStorageState().then((state) => {
      setStoragePersisted(state.persisted)
    })
  }, [])

  const safety = safetyOf({
    kept: kept.map((one) => one.where),
    needsPermission: needsPermission.map((one) => one.where),
    backupsSurviveTheBrowser,
    storagePersisted,
  })

  if (!worthSaying(safety)) return undefined

  const notice = whatToSay(safety)
  // Waving away something that will not change on its own should not bring it back
  // tomorrow. Waving away a lapsed permission is only for today, because it is the one
  // here a teacher may put right at any moment. The same rule the backup reminder follows.
  if (notice.forGood && noticeDismissed) return undefined
  return notice
}

// Which of the four things is true, and so which sentence is said. The sentences and the
// argument for how they are worded are in shell.keptOnlyHere.
function whatToSay(safety: Safety): KeptOnlyHereNotice {
  switch (safety.kind) {
    case 'needsPermission':
      return {
        // Google Drive is not "your file", and a teacher told their file needs permission
        // goes looking for a file.
        text:
          safety.where === 'drive'
            ? shell.notCurrent.signIn(settings.copies.placeName('drive'))
            : shell.keptOnlyHere.needsPermission,
        forGood: false,
        allowAgainFor: safety.where,
      }
    case 'onlyBackups':
      return {
        text: shell.keptOnlyHere.onlyBackups,
        forGood: true,
        allowAgainFor: undefined,
      }
    case 'onlyThisBrowser':
      return {
        text: safety.persisted
          ? shell.keptOnlyHere.onlyThisBrowser
          : shell.keptOnlyHere.onlyThisBrowserUnpromised,
        forGood: true,
        allowAgainFor: undefined,
      }
    case 'keptOutside':
      // worthSaying has already returned before this. Here so the switch is exhaustive.
      return { text: '', forGood: false, allowAgainFor: undefined }
    default: {
      const never: never = safety
      throw new Error(`Unhandled safety ${String(never)}`)
    }
  }
}
