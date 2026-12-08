import { storage } from '@/copy'

import type { DriveApi, DriveFileInfo } from './drive-api'
import type { DriveMark, DriveMarkStore } from './drive-mark'
import type { CheckableFile, WritableFile } from './file-repository'
import { PersistenceError, type SinceLastSeen } from './port'

// A gradebook kept in a file in the teacher's own Google Drive.
//
// This is a WritableFile like any other, so everything the file repository does sits on
// top of it unchanged: the copy on this computer is still written before the copy in
// Drive, an empty file is still seeded from this computer, a damaged one is still never
// written over. That repository needs no changes to accept this, because a failure
// thrown from here as a PersistenceError is passed through untouched rather than being
// reworded as a write failure.
//
// What Drive can do that a file on a disk cannot is say whether the copy there is still
// the one this computer put there. That check happens before every write, and it is what
// stops one computer from quietly replacing an afternoon's work done on another. The same
// question, asked without writing anything, is what lets the app go and look every minute
// for the opposite case: work done on another computer that this one has not seen yet.

export type DriveWritableFile = CheckableFile & {
  // The teacher has looked at both copies and said which one wins, so the next write is
  // allowed to replace what is in Drive. Settling a disagreement is re-marking rather
  // than forcing, which is why write needs no options and cannot be told to skip its
  // check by accident.
  markAsSeen: () => Promise<void>
  // The revision the last read downloaded has been taken up, and nothing newer.
  //
  // Not markAsSeen, which asks Drive again and records whatever is there now. After a
  // read that is the wrong answer: another computer can write in the seconds between the
  // download and this, and marking its revision would let the next write here replace
  // work nobody on this computer has seen. Marking what was read leaves that write to be
  // refused, which is what sends the app back to read again.
  markReadAsSeen: () => Promise<void>
}

export type DriveFileDeps = {
  fileId: string
  // Asked for rather than given, because a gradebook in Drive can be renamed while the
  // app is open -- by the teacher, in this app or in Drive itself. A name taken once and
  // kept would go stale, and the place it would surface is a message about a write that
  // failed, which is the worst moment to name the wrong file.
  name: () => string
  // The other direction of the name above.
  //
  // Every read, every write and every check asks Drive about the file first, and Drive's
  // answer carries the name the file has right now. Handed back rather than dropped,
  // because on a second computer it is the only way the app ever hears that the file was
  // renamed on the first one: the name the teacher chose travels inside the gradebook,
  // and what the file in Drive is called does not.
  //
  // Told, not asked. This may not throw and may not be waited on: it is a note taken
  // during a read, and a read must not fail because of what somebody did with the note.
  noticed?: (info: DriveFileInfo) => void
  api: DriveApi
  mark: DriveMarkStore
  // The time now, in milliseconds. Given in tests; Date.now otherwise.
  now?: () => number
}

// Writes to one Drive file, one at a time.
//
// Across the tabs of this browser where it offers Web Locks, which every browser and
// webview the app runs in does, and within this page where it does not. Only the check and
// the upload are held, never a read, so a tab waiting here is waiting for seconds.
const inThisPage = new Map<string, Promise<unknown>>()

async function oneWriterAtATime<T>(fileId: string, work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (locks !== undefined) return await locks.request(`greatbook-drive-${fileId}`, work)
  const before = inThisPage.get(fileId) ?? Promise.resolve()
  const now = before.catch(() => undefined).then(work)
  inThisPage.set(fileId, now)
  try {
    return await now
  } finally {
    if (inThisPage.get(fileId) === now) inThisPage.delete(fileId)
  }
}

// How long a revision missing from Drive's history is waited for before the answer is
// taken to be that it is gone. The list catches up with an upload in seconds; this is
// generous against that, and short against a teacher whose sync has stopped.
const HISTORY_CATCHES_UP_MS = 10 * 60 * 1000

function friendly(instant: string): string {
  const at = new Date(instant)
  return Number.isNaN(at.getTime())
    ? instant
    : at.toLocaleString(undefined, {
        weekday: 'long',
        hour: 'numeric',
        minute: '2-digit',
      })
}

export function driveWritableFile(deps: DriveFileDeps): DriveWritableFile {
  const { fileId, api, mark } = deps

  // One funnel, so that nothing Drive says about the file can be learned in one place and
  // missed in another. Every answer passes through here on its way to being used.
  const noticing = (info: DriveFileInfo): DriveFileInfo => {
    deps.noticed?.(info)
    return info
  }

  const currentInfo = async (): Promise<DriveFileInfo> => {
    const info = await api.info(fileId)
    if (info.isErr()) throw info.error
    // Noticed before the bin is considered, so that a file the teacher has thrown away is
    // still a file whose name the app knows. What stops the write is the next line.
    noticing(info.value)
    if (info.value.trashed) {
      throw new PersistenceError('writeFailed', storage.drive.inBin, [storage.drive.inBinFix])
    }
    return info.value
  }

  // What the last read downloaded, kept in memory only. It says what this computer has
  // looked at, which is not the same as what it has taken up: see read below.
  let lastRead: DriveFileInfo | undefined

  // What this page has taken up, as well as what the device has.
  //
  // The mark on the device is shared by every tab of this browser, and so are the
  // revisions it names. A tab that wrote moved the mark on for the others too, and a
  // second tab still holding the gradebook from before then passed the check and wrote
  // its older copy over the first tab's work. What this page has seen is its own
  // question, so it is answered from here once it has an answer, and from the device only
  // before this page has read or written anything.
  let seenHere: DriveMark | undefined
  const seen = async (): Promise<DriveMark | undefined> => seenHere ?? (await mark.read(fileId))

  const record = async (next: DriveMark): Promise<void> => {
    seenHere = next
    await mark.write(next)
  }

  const remember = (info: DriveFileInfo): Promise<void> =>
    record({ fileId, headRevisionId: info.headRevisionId, seenAt: info.modifiedTime })

  // Whether a write landed on top of another computer's, answered after it has gone up.
  //
  // Drive gives no way to make an upload conditional on the revision being the one that
  // was checked, so another computer writing in the moment between the check and the
  // upload is replaced by it. What can be done is to notice: in Drive's history of the
  // file, the revision before this one is then theirs rather than the one checked. The
  // revision is handed back so its work can be read and brought in; Drive still has it.
  //
  // Undefined means verified adjacency, or history that has not held the answer for longer
  // than it can take to catch up. See HISTORY_CATCHES_UP_MS.
  const writtenOver = async (
    checked: string,
    ours: string,
    uploadedAt: string,
  ): Promise<string | undefined> => {
    const ids = await api.revisionIds(fileId)
    if (ids.isErr()) throw ids.error
    const at = ids.value.indexOf(ours)
    const baseline = checked === '' ? -1 : ids.value.indexOf(checked)
    if (at >= 0 && (checked === '' || baseline >= 0) && baseline < at) {
      // More than one computer wrote in between. The newest of them is the one to take up:
      // each wrote on top of the one before it, so it carries theirs too.
      return at - baseline === 1 ? undefined : ids.value[at - 1]
    }
    // Drive's list can lag an upload by a moment, so a revision missing from it is asked
    // about again. For a while and no longer: Drive also drops revisions that are no longer
    // the newest, and one it has dropped never comes back, which left sync stopped for good
    // until Drive was removed and added again. Settled as 0.9.8 settled every write. Any
    // other computer whose upload was written over still holds that work itself, and its
    // next read brings the two together.
    const age = (deps.now ?? Date.now)() - Date.parse(uploadedAt)
    if (age < HISTORY_CATCHES_UP_MS) {
      throw new PersistenceError('movedOn', storage.drive.historyUnverified)
    }
    return undefined
  }

  // Whether Drive has dropped a revision from its history, answered only when the history
  // itself can be read. A list that cannot be had says nothing either way.
  const droppedFromHistory = async (revisionId: string | undefined): Promise<boolean> => {
    if (revisionId === undefined) return false
    const ids = await api.revisionIds(fileId)
    return ids.isOk() && !ids.value.includes(revisionId)
  }

  // Resume the same verification after a network failure or reopening. Until this
  // succeeds, neither reading our own upload nor retrying a write can clear uncertainty.
  const verifiedSeen = async (): Promise<DriveMark | undefined> => {
    const was = await seen()
    const pending = was?.pendingVerification
    if (was === undefined || pending === undefined) return was
    const missed = await writtenOver(
      pending.checkedRevisionId,
      pending.uploadedRevisionId,
      pending.uploadedAt,
    )
    const next: DriveMark =
      missed === undefined
        ? { fileId, headRevisionId: pending.uploadedRevisionId, seenAt: pending.uploadedAt }
        : {
            fileId,
            headRevisionId: was.headRevisionId,
            seenAt: was.seenAt,
            missedRevisionId: missed,
            ownRevisionId: pending.uploadedRevisionId,
            ownAt: pending.uploadedAt,
          }
    await record(next)
    return next
  }

  return {
    get name() {
      return deps.name()
    },

    async read() {
      lastRead = undefined
      const info = await currentInfo()
      const was = await verifiedSeen()
      const missed = was?.missedRevisionId
      // Nothing in it yet, which is what a gradebook looks like between being made and
      // being written to. Reported as nothing so the repository seeds it from this
      // computer, exactly as it does for a file just named in a save dialog.
      if (info.size === 0 && missed === undefined) {
        lastRead = info
        return undefined
      }
      // Another computer's work that a write from here landed on top of is what there is
      // to take up, rather than the newest revision, which is this computer's own.
      // A download that failed is tried again rather than given up on, unless Drive's
      // history no longer lists that revision at all. Then it is gone for good, and waiting
      // for it stopped sync until Drive was removed and added again. The newest revision is
      // taken up instead, as 0.9.8 did: the computer whose work it was still holds that work
      // itself, and its next read brings the two together.
      const fromHistory =
        missed === undefined ? undefined : await api.downloadRevision(fileId, missed)
      if (fromHistory?.isErr() === true && !(await droppedFromHistory(missed))) {
        throw fromHistory.error
      }
      const tookMissed = fromHistory?.isOk() === true
      const text = tookMissed ? fromHistory : await api.download(fileId)
      if (text.isErr()) throw text.error
      // A latest-content download is not tied to the metadata request. If another
      // device writes between them, retry later rather than accepting mismatched bytes
      // and revision identity. Historical downloads already name an exact revision.
      if (!tookMissed) {
        const after = await currentInfo()
        if (after.headRevisionId !== info.headRevisionId || after.size !== info.size)
          throw new PersistenceError('movedOn', storage.drive.changedElsewhere)
      }
      // What was taken up from history is the missed revision on top of this computer's
      // own upload, so that upload is what has been seen -- not the newest revision, which
      // another computer may have written since. Marking that one would let the next write
      // replace it unread; marking this computer's own leaves that write to be refused, and
      // the read after it brings the newer one in.
      lastRead =
        tookMissed && was?.ownRevisionId !== undefined
          ? {
              ...info,
              headRevisionId: was.ownRevisionId,
              modifiedTime: was.ownAt ?? info.modifiedTime,
            }
          : info
      // Nothing is remembered here, and that is the point.
      //
      // It used to be, so that a session which started by opening from Drive had something
      // to compare against before its first write. But downloading a file is not the same
      // as having taken up what is in it, and every path that read this one and then did
      // not use what it read -- a damaged file, a copy on this computer that would not
      // load, two copies that both moved on and a teacher who had not answered yet -- was
      // left claiming to have seen Drive's latest revision. The next write then passed the
      // check below and replaced another computer's afternoon in silence.
      //
      // The repository says when it has resolved what is here, in carryOut, which is the
      // only place that knows. See SeenableFile.
      return text.value === '' ? undefined : text.value
    },

    // One at a time for this file across every tab of this browser, so that two tabs
    // cannot both pass the check before either has sent anything.
    write: (text) =>
      oneWriterAtATime(fileId, async () => {
        const info = await currentInfo()
        const was = await verifiedSeen()

        // Nothing recorded and something already there: this computer has never seen
        // what is in Drive, so it cannot claim to be newer. Reading first is what the
        // teacher wants here, not writing.
        if (was === undefined && info.size > 0) {
          throw new PersistenceError('movedOn', storage.drive.notOurs, [
            storage.drive.lastChangedThere(friendly(info.modifiedTime)),
          ])
        }

        if (
          was !== undefined &&
          (was.headRevisionId !== info.headRevisionId || was.missedRevisionId !== undefined)
        ) {
          throw new PersistenceError('movedOn', storage.drive.changedElsewhere, [
            storage.drive.lastChangedThere(friendly(info.modifiedTime)),
            storage.drive.lastPutThere(friendly(was.seenAt)),
          ])
        }

        // Between the check above and this upload another computer can write too, and
        // this replaces what it wrote: Drive has no way to refuse an upload for that. The
        // upload can take a minute or two for a large gradebook, so it is not a moment
        // too small to matter.
        const written = await api.upload(fileId, text)
        if (written.isErr()) throw written.error
        lastRead = undefined
        noticing(written.value)

        // So it is looked for afterwards. Where it happened, what this computer sent is
        // not marked as seen: the mark stays at the revision checked and names the one
        // written over, so the next read takes that one up and brings the two together,
        // and the write after that carries both.
        await record({
          fileId,
          headRevisionId: was?.headRevisionId ?? info.headRevisionId,
          seenAt: was?.seenAt ?? info.modifiedTime,
          pendingVerification: {
            checkedRevisionId: info.headRevisionId,
            uploadedRevisionId: written.value.headRevisionId,
            uploadedAt: written.value.modifiedTime,
          },
        })
        const verified = await verifiedSeen()
        if (verified?.missedRevisionId !== undefined) {
          throw new PersistenceError('movedOn', storage.drive.sentOverAnother)
        }
      }),

    async markAsSeen() {
      await remember(await currentInfo())
    },

    async markReadAsSeen() {
      if (lastRead === undefined) throw new PersistenceError('readFailed', storage.file.unreadable)
      await remember(lastRead)
    },

    // Whether anybody has written to the file since this computer last looked.
    //
    // One short question about the file, never a download. A gradebook in Drive is
    // megabytes over a school's network, so the app could not afford to keep reading it
    // to find out whether it had changed -- and so, until this, it never found out at
    // all: it read once on the way in and a teacher's second computer went on showing
    // the morning's marks all afternoon.
    //
    // Deliberately not built on currentInfo. That one throws, because the things it
    // guards are about to write; this answers, because nobody asked for it and nothing
    // here is worth a message on a teacher's screen.
    async changedSinceLastSeen(): Promise<SinceLastSeen> {
      const was = await seen()
      const info = await api.info(fileId)
      if (info.isErr()) return { kind: 'cannotSay', why: info.error }
      noticing(info.value)

      // In the bin is real and is not this question. The next write says so, where a
      // teacher can be told what to do about it; raising it from a check nobody asked
      // for would put a message on screen about a file they are not touching.
      if (info.value.trashed) {
        return {
          kind: 'cannotSay',
          why: new PersistenceError('writeFailed', storage.drive.inBin, [storage.drive.inBinFix]),
        }
      }

      // Nothing recorded, so this computer has never seen what is in Drive. Reading is
      // exactly what is wanted, which is the same thing write says by refusing in this
      // state rather than claiming to be newer.
      if (was === undefined) return { kind: 'changed' }
      // Another computer's work that an upload from here landed on top of, still to be
      // taken up out of Drive's history.
      if (was.missedRevisionId !== undefined || was.pendingVerification !== undefined)
        return { kind: 'changed' }

      // Nothing is written to the mark here, and that is the whole of why this is safe.
      // Marking a copy as seen without having read it would make the app believe it holds
      // what is in Drive, and the very next write would then replace another computer's
      // afternoon without asking anybody. Asking a question must not change the answer to
      // the next one.
      return was.headRevisionId === info.value.headRevisionId
        ? { kind: 'unchanged' }
        : { kind: 'changed' }
    },
  }
}

// Whether a copy can be told that the teacher has looked at both and chosen.
//
// Only a place that can tell one computer's copy from another's has anything to be told,
// which means Google Drive and not a file on a disk. Asked as a question about the file
// rather than by casting at the call site, so that the one place that knows what a Drive
// file is is the one that answers it.
export function canBeMarkedAsSeen(file: WritableFile): file is DriveWritableFile {
  return typeof (file as DriveWritableFile).markAsSeen === 'function'
}
