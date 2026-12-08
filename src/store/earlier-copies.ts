import { type Result, err, ok } from 'neverthrow'
import { type StoreApi, createStore } from 'zustand/vanilla'

import { storage } from '@/copy'
import { type Instant, now } from '@/domain/dates'
import type { Gradebook } from '@/domain/schema'
import {
  type CopyHistory,
  type EarlierCopy,
  type FileAccess,
  PersistenceError,
  backupFileName,
  backupFolderAtHandle,
  backupFolderAtPath,
  backupFolderPickerAvailable,
  backupTakenAt,
  defaultBackupFolderPath,
  earlierCopiesToDrop,
  forgetRememberedBackupFolderHandle,
  historyInFolder,
  historyInThisBrowser,
  localMinuteOf,
  pickBackupFolderHandle,
  pickBackupFolderPath,
  readRememberedBackupFolder,
  readRememberedBackupFolderHandle,
  rememberBackupFolderHandle,
  rememberBackupFolderPath,
  runningInDesktopApp,
  serializeGradebook,
  unreadableBackupFileName,
} from '@/persistence'

import { noteBackupTaken, restoreFromBackup } from './backup'
import type { GradebookStore } from './gradebook-store'

// Passed on, because the interface shows the list and is not allowed to reach past the
// store into persistence for the shape of a row in it.
export type { CopyHistory, EarlierCopy }

// Keeping the gradebook as it was earlier, so a wrecked afternoon can be undone and a
// lost laptop does not take the year with it.
//
// This is one mechanism where there were two. Backups wrote a single file on disk, over
// and over; snapshots kept an hourly history in the browser's own storage. So the
// detailed history sat in the place a cleared browser wipes, and the durable place held
// one copy with no past at all. Merged, there is one naming scheme, one writer, one rule
// about what to keep, and four things that ask for a copy: opening, the hour going by,
// closing, and the teacher clicking.
//
// Where the copies go follows the app's one rule for anything durable: a folder on disk
// whenever the platform will give one, and this browser's storage only when it will not.
// The Windows and macOS app answers for itself, so there is nothing to set up there.
// Chrome and Edge can be given a folder with one click. Firefox, Safari and iPad have no
// folder to offer at all, so there the copies stay in the browser and the app says so
// rather than implying a safety it does not have.

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

export type CopyTakenBecause =
  // The app has just been opened on the teacher's gradebook.
  | 'opened'
  // It has stayed open for an hour.
  | 'hourly'
  // The teacher is leaving, or has switched away.
  | 'closing'
  // They asked for one.
  | 'asked'
  // Something is about to replace the gradebook wholesale: a difference between two copies
  // being settled one way or the other, or two copies being brought together into a
  // document that is in neither of them yet.
  //
  // The banner that offers those choices has always told the teacher a copy is kept first,
  // and until now nothing kept one -- the sentence was resting on the hourly copy and the
  // one taken when they go away. These are the moments where it matters most: every one of
  // them ends with a document on screen that is not the one that was there a second ago,
  // and one of them is the only operation in the app that does that with no undo behind it.
  | 'settling'

export const EARLIER_COPY_CADENCE = {
  everyMs: HOUR_MS,
  // The least time between the last copy and one taken because the teacher went away.
  // Leaving is the right moment to keep the afternoon's work, but a browser cannot tell
  // leaving from switching tabs, and a teacher who switches tabs a dozen times an hour
  // should not find a dozen copies for it.
  quietMs: 5 * MINUTE_MS,
  checkEveryMs: HOUR_MS,
} as const

// When a copy is worth taking. Pure, so the rule can be read and tested without a clock.
//
// lastTakenAt comes out of a file name, so it is local and carries no offset, while the
// two instants are UTC. They are brought into the one representation first: comparing
// the two kinds directly is wrong by whatever the offset happens to be, which is nothing
// on a machine set to UTC and an hour or more on a teacher's.
export function isEarlierCopyDue(
  reason: CopyTakenBecause,
  lastTakenAt: string | undefined,
  changedAt: Instant,
  at: Instant,
): boolean {
  // Asking is asking. A teacher who clicked gets a copy, whatever the schedule says.
  if (reason === 'asked') return true
  // Tested before every rule below, including the one about nothing having changed since
  // the last copy. What is about to happen is not an edit: the document is being replaced
  // by another one, so "nothing has been entered since" is true and is exactly the wrong
  // reason to skip the one copy that would let the teacher come back from it.
  if (reason === 'settling') return true
  // A gradebook with no copy at all is the case this whole thing exists for, so it does
  // not wait for a schedule.
  if (lastTakenAt === undefined) return true
  const changedLocal = localMinuteOf(new Date(Date.parse(changedAt)))
  const nowLocal = localMinuteOf(new Date(Date.parse(at)))
  // Nothing has been entered since the last one, so another would be the same file
  // written twice under a different name.
  if (Date.parse(changedLocal) <= Date.parse(lastTakenAt)) return false
  const since = Date.parse(nowLocal) - Date.parse(lastTakenAt)
  switch (reason) {
    // Opening again the same day does not need another copy of the same morning; the
    // closing rule is what catches what was done in between.
    case 'opened':
      return lastTakenAt.slice(0, 10) !== nowLocal.slice(0, 10)
    case 'hourly':
      return since >= EARLIER_COPY_CADENCE.everyMs
    case 'closing':
      return since >= EARLIER_COPY_CADENCE.quietMs
    default: {
      const never: never = reason
      throw new Error(`Unhandled reason ${String(never)}`)
    }
  }
}

// Where the copies are kept, as the interface needs to say it.
export type HistoryPlace =
  // Still working it out. Nothing is said on screen yet.
  | { kind: 'deciding' }
  // A folder, which is where these belong whenever there is one.
  | { kind: 'inFolder'; shownAs: string }
  // A folder was chosen once, but this browser wants asking again before it will write
  // there. Asking needs a click, so the app waits to be given one.
  | { kind: 'needsPermission'; shownAs: string }
  // No folder to be had, or none chosen yet, so the copies are in this browser.
  | { kind: 'inThisBrowser' }

// Finding and choosing a folder, per platform. The last place a path and a browser's
// directory handle are told apart; above this there is only a history.
export type HistorySupport = {
  // Whether a folder can be offered here at all.
  canChooseFolder: () => boolean
  // The folder already settled, without asking anyone anything. Nothing when there is
  // none, which is what puts the copies in this browser instead.
  remembered: () => Promise<CopyHistory | undefined>
  // Has to be called from something the teacher clicked.
  choose: () => Promise<CopyHistory | undefined>
  forget: () => Promise<void>
}

export function historySupportHere(): HistorySupport {
  if (runningInDesktopApp()) {
    return {
      // A folder can always be chosen here, and one is already in use whether or not the
      // teacher ever chooses: see remembered below.
      canChooseFolder: () => true,
      remembered: async () => {
        // The app's own folder when the teacher has not said otherwise, which is what
        // makes the history need no setting up at all on Windows and macOS.
        const folder = (await readRememberedBackupFolder()) ?? (await defaultBackupFolderPath())
        return folder === undefined ? undefined : historyInFolder(backupFolderAtPath(folder))
      },
      choose: async () => {
        const chosen = await pickBackupFolderPath()
        if (chosen === undefined) return undefined
        await rememberBackupFolderPath(chosen)
        return historyInFolder(backupFolderAtPath(chosen))
      },
      forget: () => Promise.resolve(),
    }
  }

  return {
    canChooseFolder: backupFolderPickerAvailable,
    remembered: async () => {
      const handle = await readRememberedBackupFolderHandle()
      return handle === undefined ? undefined : historyInFolder(backupFolderAtHandle(handle))
    },
    choose: async () => {
      const handle = await pickBackupFolderHandle()
      if (handle === undefined) return undefined
      await rememberBackupFolderHandle(handle)
      return historyInFolder(backupFolderAtHandle(handle))
    },
    forget: forgetRememberedBackupFolderHandle,
  }
}

export type EarlierCopiesState = {
  place: HistoryPlace
  // Whether to offer choosing a folder. False where the platform has no such dialog.
  canChooseFolder: boolean
  // Whether the copies would survive this computer, said plainly rather than implied.
  survivesTheBrowser: boolean
  copies: readonly EarlierCopy[]
  // The last thing that went wrong. A success clears it. Kept so the app can say plainly
  // that copies are not being taken, rather than staying quiet and letting a teacher
  // believe that they are.
  problem: PersistenceError | undefined

  // Called once when the app starts. Needs no click.
  start: () => Promise<void>
  // These two open a dialog, or ask a browser for permission again, so both have to come
  // from something the teacher clicked.
  chooseFolder: () => Promise<void>
  allowAgain: () => Promise<void>
  // Takes one now, whatever the schedule says. The button in Settings, the top bar and
  // the reminder all come through here, so every copy in the app is written by one
  // writer under one name.
  takeOneNow: () => Promise<Result<string, PersistenceError>>
  // Takes one if the schedule says so. What the timer and the closing hooks call.
  takeOneIfDue: (reason: CopyTakenBecause) => Promise<void>
  // A copy of what is about to be replaced wholesale -- a restore, or work taken up from
  // another computer -- and it does not resolve until there is one or the teacher has
  // said to go on without it. Everything that replaces the gradebook awaits this.
  //
  // Waiting rather than failing, so a caller has nothing to decide: the question goes to
  // the teacher, on a screen, and every replacement waiting behind it waits for the one
  // answer. It used to report nothing, and a restore went ahead having kept no copy
  // whenever the folder was full, missing, or needed permission again.
  keepBeforeReplacing: () => Promise<void>
  // Why that copy could not be kept, while the teacher is being asked. Undefined
  // otherwise.
  noCopy: PersistenceError | undefined
  // The teacher's two answers. Trying again asks a browser for permission again first
  // where that is what was missing, which is why it has to come from a click.
  tryAgain: () => Promise<void>
  goAheadAnyway: () => void
  restore: (fileName: string) => Promise<Gradebook | undefined>
  // One backup's text, read and handed back without touching the gradebook on screen.
  //
  // What restore does to look at a backup, minus the part that replaces a teacher's year
  // with it. The list could say when a copy was taken and how big it was and nothing else,
  // so the only way to find out what was actually in one was to restore it and look --
  // which is the one action that cannot be undone by looking again.
  readOne: (fileName: string) => Promise<string | undefined>
  remove: (fileName: string) => Promise<void>
  refresh: () => Promise<void>
}

export type EarlierCopiesStore = StoreApi<EarlierCopiesState>

export type EarlierCopiesDeps = {
  gradebook: GradebookStore
  support?: HistorySupport
  // Where the copies go when no folder can be had. Injected so a test needs no database.
  inThisBrowser?: CopyHistory
  clock?: () => Instant
  // The saved record as text when it would not open as a gradebook, so a restore over it
  // can keep it first. See readUnreadableRecord.
  unreadable?: () => Promise<string | undefined>
}

// Failures worth telling a teacher apart, by the name the platform gives them. The same
// distinctions the gradebook's own file makes, said about a copy instead.
function describeFailure(cause: unknown, where: string): PersistenceError {
  if (cause instanceof PersistenceError) return cause
  const name = cause instanceof Error ? cause.name : ''
  switch (name) {
    case 'NotFoundError':
      return new PersistenceError('writeFailed', storage.copies.notWhereItWas(where))
    case 'NotAllowedError':
    case 'SecurityError':
      return new PersistenceError('writeFailed', storage.copies.needsAskingFor(where))
    case 'QuotaExceededError':
      return new PersistenceError('writeFailed', storage.copies.noRoomIn(where))
    default:
      return new PersistenceError('writeFailed', storage.copies.couldNotWriteTo(where))
  }
}

// A browser can take back permission to a folder between one write and the next, and a
// write that failed for that reason is not a broken history but one waiting for a click.
function needsAsking(cause: unknown): boolean {
  const name = cause instanceof Error ? cause.name : ''
  return name === 'NotAllowedError' || name === 'SecurityError'
}

export function createEarlierCopiesStore(deps: EarlierCopiesDeps): EarlierCopiesStore {
  const { gradebook } = deps
  const support = deps.support ?? historySupportHere()
  const inThisBrowser = deps.inThisBrowser ?? historyInThisBrowser()
  const clock = deps.clock ?? now

  return createStore<EarlierCopiesState>()((set, get) => {
    // Held here rather than in the state, because the state is read by the interface and
    // the interface is not allowed to hold a folder.
    let history: CopyHistory = inThisBrowser
    // The copy being written now, if one is. Held as the write itself rather than a flag,
    // so a copy that has to be taken -- the one before a replacement -- can wait for it
    // instead of being skipped because another was already under way. That skip once let
    // a restore go ahead with no copy of its own, behind an hourly one of an earlier
    // document.
    let writing: Promise<unknown> | undefined
    // What is waiting on the teacher's answer while noCopy is up.
    let waiting: (() => void)[] = []

    const oneAtATime = async <T>(write: () => Promise<T>): Promise<T> => {
      while (writing !== undefined) await writing.catch(() => undefined)
      const now = write()
      writing = now
      try {
        return await now
      } finally {
        writing = undefined
      }
    }

    // Writes one copy under a name nothing already there is using.
    const writeCopy = async (
      wanted: string,
      text: string,
    ): Promise<Result<string, PersistenceError>> => {
      if (get().place.kind === 'needsPermission')
        return err(new PersistenceError('unavailable', storage.copies.needsAsking))
      // The name carries the time to the minute and a write truncates, so two copies
      // asked for inside one minute were one file, the second standing on the first --
      // and the first is the one worth having. Every restore keeps a copy of what it is
      // about to replace and 'settling' is always due on purpose, so a teacher trying
      // one backup, not liking it and trying the next wrote the second copy over the
      // first. That first copy was this morning's work, and by then it was nowhere
      // else: the restore had already gone out to the working copy and the file.
      //
      // Counted up rather than given seconds, so every name a teacher has ever seen
      // still reads the same way and backupTakenAt still finds the minute in it.
      let fileName = wanted
      const where = history.shownAs ?? storage.copies.thisBrowser
      try {
        const taken = new Set((await history.list()).map((one) => one.fileName))
        for (let n = 2; taken.has(fileName); n += 1)
          fileName = wanted.replace(/(\.greatbook\.json)$/, `-${String(n)}$1`)
        await history.write(fileName, text)
        if ((await history.read(fileName)) !== text)
          throw new PersistenceError('writeFailed', storage.copies.couldNotVerify(where))
      } catch (cause) {
        const problem = describeFailure(cause, where)
        set({
          problem,
          ...(needsAsking(cause) && history.shownAs !== undefined
            ? { place: { kind: 'needsPermission' as const, shownAs: history.shownAs } }
            : {}),
        })
        return err(problem)
      }
      if (get().problem !== undefined) set({ problem: undefined })
      await clearOut(fileName)
      await get().refresh()
      return ok(fileName)
    }

    const snapshot = (gb: Gradebook): Promise<Result<string, PersistenceError>> =>
      writeCopy(backupFileName(gb, new Date(Date.parse(clock()))), serializeGradebook(gb))

    // One copy of what is about to be replaced, answered as whether it was kept.
    //
    // Nothing to keep is a success: a gradebook with no class in it has nothing to lose.
    // A saved record that would not open is not nothing, though it is no gradebook. It is
    // kept as it stands, because restoring over it is what makes autosave write over it.
    const keepOnce = (): Promise<Result<unknown, PersistenceError>> =>
      oneAtATime(async () => {
        const gb = gradebook.getState().gradebook
        if (gb === null) {
          let record: string | undefined
          try {
            record = await deps.unreadable?.()
          } catch (cause) {
            return err(describeFailure(cause, storage.copies.thisBrowser))
          }
          if (record === undefined) return ok(undefined)
          return writeCopy(unreadableBackupFileName(new Date(Date.parse(clock()))), record)
        }
        if (Object.keys(gb.sections).length === 0) return ok(undefined)
        // Recovery must not edit the revision it protects. Updating lastBackupAt here
        // made sync treat its own checkpoint as a concurrent edit and abandon adoption.
        return snapshot(gb)
      })

    const waitForTheTeacher = () =>
      new Promise<void>((resolve) => {
        waiting.push(resolve)
      })

    const letTheReplacingGoOn = () => {
      const all = waiting
      waiting = []
      set({ noCopy: undefined })
      for (const go of all) go()
    }

    const describeWhere = (found: CopyHistory, access: FileAccess): HistoryPlace => {
      if (found.shownAs === undefined) return { kind: 'inThisBrowser' }
      return access === 'granted'
        ? { kind: 'inFolder', shownAs: found.shownAs }
        : { kind: 'needsPermission', shownAs: found.shownAs }
    }

    const switchTo = async (found: CopyHistory): Promise<void> => {
      history = found
      // Asking whether access is still there costs nothing and needs no click. Asking
      // for it back does need one, so that waits until a teacher offers one.
      const access = await found.accessTo()
      set({
        place: describeWhere(found, access),
        survivesTheBrowser: found.survivesTheBrowser,
      })
      await get().refresh()
    }

    // The newest copy there is, which is what the schedule is measured from. Read from
    // the history rather than remembered in a variable, so that closing the app and
    // opening it again does not look like a gradebook with no history at all.
    const lastTakenAt = (): string | undefined => get().copies[0]?.takenAt

    // Clears out what the policy no longer keeps. The copy just written is never among
    // them: it is the newest, and the rule keeps the newest whatever the ceiling says.
    const clearOut = async (justWritten: string): Promise<void> => {
      const all = await history.list().catch((): readonly EarlierCopy[] => [])
      // Local, like every time in this list, so the day the rule counts back from is the
      // teacher's day rather than one an offset away from it.
      const asAt = backupTakenAt(justWritten) ?? localMinuteOf(new Date(Date.parse(clock())))
      for (const gone of earlierCopiesToDrop(all, asAt)) {
        await history.remove(gone.fileName).catch(() => undefined)
      }
    }

    return {
      place: { kind: 'deciding' },
      canChooseFolder: false,
      survivesTheBrowser: false,
      copies: [],
      problem: undefined,
      noCopy: undefined,

      async start() {
        set({ canChooseFolder: support.canChooseFolder() })
        const remembered = await support.remembered().catch(() => undefined)
        await switchTo(remembered ?? inThisBrowser)
      },

      async chooseFolder() {
        const chosen = await support.choose()
        // The dialog was closed without choosing, which is not a failure and changes
        // nothing about where copies were already going.
        if (chosen === undefined) return
        set({ problem: undefined })
        await switchTo(chosen)
        // One straight away, so a teacher who has just said where these belong finds a
        // file there rather than an empty folder and a promise about later.
        await get().takeOneIfDue('asked')
      },

      async allowAgain() {
        const current = get().place
        if (current.kind !== 'needsPermission') return
        const access = await history.requestAccess()
        // Declining leaves the offer where it was, so it can be taken up later.
        if (access !== 'granted') return
        set({ place: { kind: 'inFolder', shownAs: current.shownAs }, problem: undefined })
        await get().refresh()
      },

      async takeOneNow() {
        const gb = gradebook.getState().gradebook
        if (gb === null) return err(new PersistenceError('unavailable', storage.copies.nothingYet))
        const written = await snapshot(gb)
        // Recorded only where the copies would outlive this browser, because that is
        // exactly what the reminder asks about. A history in browser storage is real
        // history and no answer at all to a lost laptop.
        if (written.isOk() && history.survivesTheBrowser) noteBackupTaken(gradebook)
        return written
      },

      async takeOneIfDue(reason) {
        if (writing !== undefined) return
        const gb = gradebook.getState().gradebook
        if (gb === null) return
        // A gradebook with no class in it has nothing to lose yet.
        if (Object.keys(gb.sections).length === 0) return
        if (!isEarlierCopyDue(reason, lastTakenAt(), gb.meta.updatedAt, clock())) return
        const written = await oneAtATime(() => get().takeOneNow())
        if (written.isErr()) {
          // Not worth interrupting anyone over: the gradebook itself is saved by another
          // path entirely, and the store is holding the reason where Settings shows it.
          // A copy before a replacement is the exception, and goes through
          // keepBeforeReplacing instead.
          console.warn(storage.copies.keepFailed, written.error.message)
        }
      },

      async keepBeforeReplacing() {
        // Already asking. Whatever else wants to replace the gradebook waits on the same
        // answer rather than asking the same question a second time on top of it.
        if (get().noCopy !== undefined) return waitForTheTeacher()
        // Twice before asking, so a folder that was busy for a moment does not put a
        // screen in front of anyone. A screen that appears and goes again by itself is
        // worse than none.
        const first = await keepOnce()
        if (first.isOk()) return
        const second = await keepOnce()
        if (second.isOk()) return
        set({ noCopy: second.error })
        return waitForTheTeacher()
      },

      async tryAgain() {
        // A browser that took permission back gives it again only from a click, and this
        // is one. Asked first, so the copy below has somewhere to go.
        if (get().place.kind === 'needsPermission') await get().allowAgain()
        const written = await keepOnce()
        if (written.isErr()) {
          set({ noCopy: written.error })
          return
        }
        letTheReplacingGoOn()
      },

      goAheadAnyway() {
        letTheReplacingGoOn()
      },

      async restore(fileName) {
        const text = await history.read(fileName).catch(() => undefined)
        if (text === undefined) return undefined
        // This morning kept before yesterday goes over it. Restoring an earlier copy is
        // the one press in the app whose whole purpose is to throw the current document
        // away, so it is also the one that most needs the current document kept.
        const copy = await restoreFromBackup(gradebook, text, () => get().keepBeforeReplacing())
        set({ problem: copy.isErr() ? copy.error : undefined })
        return copy.unwrapOr(undefined)
      },

      // Deliberately not parsed and not migrated on the way out. What a teacher exporting
      // a backup wants is the backup, byte for byte, including one this build would refuse
      // to open -- that is exactly the copy worth handing to somebody who can look at it.
      async readOne(fileName) {
        return await history.read(fileName).catch(() => undefined)
      },

      async remove(fileName) {
        await history.remove(fileName).catch(() => undefined)
        await get().refresh()
      },

      async refresh() {
        const found = await history.list().catch((): readonly EarlierCopy[] => [])
        set({ copies: [...found].sort((a, b) => (a.takenAt < b.takenAt ? 1 : -1)) })
      },
    }
  })
}

export type EarlierCopiesTimers = {
  // Whether the teacher has asked for these to be kept on their own. Read on every
  // attempt, so turning it off takes effect without restarting anything.
  enabled?: () => boolean
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

// Keeps copies coming for as long as the app is open. Returns a function that stops,
// taking a last one on the way out.
//
// It never opens a dialog and never interrupts. The timer repeats rather than being armed
// after each edit: a copy is wanted once an hour whether or not anyone is typing, and
// re-arming on every keystroke would push it back all afternoon.
export function startEarlierCopies(
  store: EarlierCopiesStore,
  gradebook: GradebookStore,
  timers: EarlierCopiesTimers = {},
): () => Promise<void> {
  const enabled = timers.enabled ?? (() => true)
  const setTimer = timers.setTimer ?? ((fn, ms) => setInterval(fn, ms))
  const clearTimer =
    timers.clearTimer ??
    ((handle) => {
      clearInterval(handle as ReturnType<typeof setInterval>)
    })

  const take = (reason: CopyTakenBecause): void => {
    if (enabled()) void store.getState().takeOneIfDue(reason)
  }

  // The first one waits for a gradebook to be loaded.
  const unsubscribe = gradebook.subscribe((state, previous) => {
    if (state.gradebook !== null && previous.gradebook === null) take('opened')
  })
  if (gradebook.getState().gradebook !== null) take('opened')

  const handle = setTimer(() => {
    take('hourly')
  }, EARLIER_COPY_CADENCE.checkEveryMs)

  const onHidden = () => {
    if (document.visibilityState === 'hidden') take('closing')
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onHidden)
    globalThis.addEventListener('pagehide', onHidden)
  }

  return async () => {
    unsubscribe()
    clearTimer(handle)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onHidden)
      globalThis.removeEventListener('pagehide', onHidden)
    }
    if (enabled()) await store.getState().takeOneIfDue('closing')
  }
}
