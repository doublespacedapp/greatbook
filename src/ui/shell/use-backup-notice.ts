import { shell } from '@/copy'
import { hasAny } from '@/domain/query'
import { type HistoryPlace, daysSinceBackup } from '@/store'

import { useEarlierCopies, useGradebook, usePrefs } from '../app-context'

// Whether there is anything a teacher has to do about the copies being kept for them.
//
// The copies happen on their own now, so a line about their age would be nagging a
// teacher about something the app is already handling. What is left worth saying is what
// the app cannot handle by itself: the copies are only in this browser and a folder could
// be had, this platform has no folder to offer, permission has lapsed, or the writing is
// failing. Each of those needs a click only a teacher can give. A teacher who has turned
// the copies off keeps the old reminder, because then age is all anyone is watching.
//
// Apart from the banner that shows it because only one banner is ever shown, and
// banners.tsx has to know whether this has anything to say before it renders anything.

// The reminder is judged against the time the app was opened. Day granularity is
// plenty, and it keeps the render pure.
const openedAt = new Date()

export type BackupNotice = {
  text: string
  forGood: boolean
  // Whether the button should offer a folder rather than a backup taken now.
  offerFolder: boolean
}

export function useBackupNotice(): BackupNotice | undefined {
  const gb = useGradebook()
  const reminderDays = usePrefs((p) => p.backupReminderDays)
  const keeping = usePrefs((p) => p.autoBackup)
  const noticeDismissed = usePrefs((p) => p.autoBackupNoticeDismissed)
  const place = useEarlierCopies((s) => s.place)
  const canChooseFolder = useEarlierCopies((s) => s.canChooseFolder)
  const problem = useEarlierCopies((s) => s.problem)

  const days = daysSinceBackup(gb, openedAt)
  const ageDays = Math.floor((openedAt.getTime() - Date.parse(gb.meta.createdAt)) / 86_400_000)
  const hasWork = hasAny(gb.scores)
  const old = days === undefined ? ageDays >= reminderDays : days >= reminderDays

  // Nothing is said about a gradebook with no work in it yet, or while the app is still
  // working out where the copies go.
  if (!hasWork || place.kind === 'deciding') return undefined

  const notice = copiesCannotSurvive(keeping, place.kind, canChooseFolder, problem !== undefined)
  const due = notice === undefined ? !keeping && old : !(notice.forGood && noticeDismissed)
  if (!due) return undefined

  return {
    text:
      notice?.text ??
      (days === undefined ? shell.backups.neverBackedUp : shell.backups.lastBackupDaysAgo(days)),
    forGood: notice?.forGood ?? false,
    offerFolder: place.kind === 'inThisBrowser' && canChooseFolder && notice !== undefined,
  }
}

// What to say when the copies being kept would not survive this computer, or undefined
// when there is nothing of that kind to say. The words are in shell.backups.
//
// forGood marks the ones that will stay true until a teacher does something about them,
// which are the ones a "Later" should silence for good rather than until tomorrow.
type Notice = { text: string; forGood: boolean }

function copiesCannotSurvive(
  on: boolean,
  where: HistoryPlace['kind'],
  canChooseFolder: boolean,
  failing: boolean,
): Notice | undefined {
  if (!on) return undefined
  switch (where) {
    case 'inThisBrowser':
      return canChooseFolder
        ? { text: shell.backups.onlyInThisBrowser, forGood: true }
        : { text: shell.backups.browserCannotLeaveItself, forGood: true }
    case 'needsPermission':
      return { text: shell.backups.needsPermission, forGood: false }
    case 'inFolder':
      return failing ? { text: shell.backups.lastOneFailed, forGood: false } : undefined
    case 'deciding':
      return undefined
    default: {
      const never: never = where
      throw new Error(`Unhandled place ${String(never)}`)
    }
  }
}
