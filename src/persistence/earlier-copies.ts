import { createStore, del, entries, set } from 'idb-keyval'

import { type BackupFolder, type BackupInFolder, backupTakenAt } from './backup-folder'
import { localMinuteOf } from './file'
import type { FileAccess } from './browser-file'

// The gradebook as it was earlier today, and on the days before.
//
// One idea, one naming scheme, one writer. It answers "I have just wrecked something,
// give me this morning back", and because every copy is a dated file in a folder the
// teacher can see, it answers "the laptop is gone" at the same time. Those used to be two
// mechanisms -- an hourly history in the browser's own storage, and a single file on disk
// written over each time -- which put the detailed history in the least durable place and
// one lonely copy in the durable one. Nobody would choose that arrangement.
//
// Where the copies go follows the same rule as the gradebook itself: a folder on disk
// whenever the platform will give one, and this browser's own storage only when it will
// not. Never Google Drive. A copy there would need an account and a network, which the
// plainest safeguard in the app must not, and Drive already keeps its own revisions of
// the gradebook it holds, so the history there is Google's to keep rather than ours to
// duplicate.

// One copy, wherever it is kept.
//
// The name is the identity in both places, because there is one naming scheme and the
// name already carries the time: reading when a copy was taken out of what it is called
// is the one thing a folder on Windows, a folder in Chrome and an IndexedDB store can all
// agree on.
export type EarlierCopy = BackupInFolder

// Where earlier copies are kept. Two implementations below, chosen by what the platform
// can do rather than by anything a teacher has to decide.
export type CopyHistory = {
  // A folder to show the teacher, or nothing when the copies are in this browser's own
  // storage and there is no folder to name.
  readonly shownAs: string | undefined
  // Whether these copies would survive this computer. Said plainly on screen, because a
  // history that a cleared browser takes with it is worth less and the app should not
  // imply otherwise.
  readonly survivesTheBrowser: boolean
  accessTo: () => Promise<FileAccess>
  requestAccess: () => Promise<FileAccess>
  write: (fileName: string, text: string) => Promise<void>
  list: () => Promise<readonly EarlierCopy[]>
  read: (fileName: string) => Promise<string | undefined>
  remove: (fileName: string) => Promise<void>
}

// What to keep. Recent hours are the ones a mistake is noticed in; older days matter less
// often but for longer. The ceiling wins over both, because a gradebook the size of a
// school's year should not fill a Chromebook, or a teacher's own folder, with its past.
export const EARLIER_COPIES_POLICY = {
  keepRecent: 12,
  keepDailyForDays: 30,
  maxTotalBytes: 40 * 1024 * 1024,
} as const

const dayOf = (takenAt: string) => takenAt.slice(0, 10)

// Which copies the policy keeps, newest first. Pure, and generic over anything carrying a
// time and a size, so that one rule governs a folder on disk and this browser's storage
// alike rather than two rules drifting apart.
export function earlierCopiesToKeep<T extends { takenAt: string; bytes: number }>(
  all: readonly T[],
  now: string,
): T[] {
  const newestFirst = [...all].sort((a, b) => (a.takenAt < b.takenAt ? 1 : -1))
  const keep: T[] = []
  const seenDays = new Set<string>()
  // Read back in the same local time the days it is compared against are written in.
  //
  // Every time in this list is a local minute with no offset -- it comes out of a file
  // name -- and Date.parse reads one as local, which is right. Going back out through
  // toISOString converted it to UTC, so the cut-off was a UTC calendar day being compared
  // against local ones: west of Greenwich, a copy taken in the evening pruned the day that
  // the same copy taken an hour earlier would have kept, and a deletion is not undone.
  const oldestDay = dayOf(
    localMinuteOf(new Date(Date.parse(now) - EARLIER_COPIES_POLICY.keepDailyForDays * 86_400_000)),
  )

  for (const copy of newestFirst) {
    const day = dayOf(copy.takenAt)
    const isRecent = keep.length < EARLIER_COPIES_POLICY.keepRecent
    const isFirstOfItsDay = !seenDays.has(day) && day >= oldestDay
    if (!isRecent && !isFirstOfItsDay) continue
    seenDays.add(day)
    keep.push(copy)
  }

  // Then the ceiling, oldest dropped first, but never the newest one.
  let total = 0
  const withinBudget: T[] = []
  for (const copy of keep) {
    total += copy.bytes
    if (withinBudget.length > 0 && total > EARLIER_COPIES_POLICY.maxTotalBytes) break
    withinBudget.push(copy)
  }
  return withinBudget
}

// Which copies are past keeping, so that clearing out is one call rather than a rule
// written twice. Anything the policy did not keep, oldest first.
export function earlierCopiesToDrop<T extends { fileName: string; takenAt: string; bytes: number }>(
  all: readonly T[],
  now: string,
): T[] {
  const keeping = new Set(earlierCopiesToKeep(all, now).map((copy) => copy.fileName))
  return all.filter((copy) => !keeping.has(copy.fileName))
}

// --- This browser's own storage, for platforms with no folder to offer ---

// Its own database, not another store inside the gradebook's. IndexedDB only creates a
// store during a version upgrade, so adding one to a database a teacher already has would
// mean coordinating a version bump against a database holding their only copy of the
// year. A second database costs nothing and cannot disturb the first.
const DB_NAME = 'greatbook-earlier-copies'
const STORE_NAME = 'copies'

type StoredCopy = { takenAt: string; text: string }

function browserStore() {
  return createStore(DB_NAME, STORE_NAME)
}

export function historyInThisBrowser(): CopyHistory {
  return {
    // Nothing to name: a browser's own storage is not a place a teacher can go and look.
    shownAs: undefined,
    survivesTheBrowser: false,
    // Storage this app already has. There is nothing to ask for and nothing to lapse.
    accessTo: () => Promise.resolve<FileAccess>('granted'),
    requestAccess: () => Promise.resolve<FileAccess>('granted'),
    write: async (fileName, text) => {
      const row: StoredCopy = { takenAt: takenAtIn(fileName), text }
      await set(fileName, row, browserStore())
    },
    list: async () => {
      const rows = await entries<string, StoredCopy>(browserStore())
      return rows
        .filter(([, row]) => typeof row.text === 'string')
        .map(([fileName, row]) => ({
          fileName,
          takenAt: row.takenAt,
          bytes: row.text.length,
        }))
    },
    read: async (fileName) => {
      const rows = await entries<string, StoredCopy>(browserStore())
      return rows.find(([key]) => key === fileName)?.[1]?.text
    },
    remove: async (fileName) => {
      await del(fileName, browserStore())
    },
  }
}

// --- A folder, which is where these go whenever a platform will give one ---

export function historyInFolder(folder: BackupFolder): CopyHistory {
  return {
    shownAs: folder.shownAs,
    survivesTheBrowser: true,
    accessTo: folder.accessTo,
    requestAccess: folder.requestAccess,
    write: folder.write,
    list: folder.list,
    read: folder.read,
    remove: folder.remove,
  }
}

// The time out of a name, read by the one function that knows the naming scheme. A name
// this app did not write is stored under the name itself, which sorts as the oldest thing
// there and so is the first cleared out.
const takenAtIn = (fileName: string): string => backupTakenAt(fileName) ?? fileName
