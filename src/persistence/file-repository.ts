import { type Result, ResultAsync, err, ok } from 'neverthrow'

import { storage } from '@/copy'
import type { Gradebook } from '@/domain/schema'

import type { BaseDocumentStore } from './base-document'
import { type Side, bringTogether } from '@/domain/bring-together'
import { canonicalJson } from '@/domain/canonical'
import { deserializeGradebook, serializeGradebook } from './file'
import {
  type GradebookRepository,
  PersistenceError,
  type SinceLastSeen,
  type WhatIsThere,
  type WhatTheFileHolds,
  toPersistenceError,
} from './port'

// A gradebook kept in a file the teacher owns.
//
// Nothing here knows what kind of file it is. The desktop shell satisfies WritableFile
// with a path on disk, a browser satisfies it with a file the teacher picked, and a
// test satisfies it with a string in memory, so the rules below are tested without a
// browser or a filesystem.

// What a file dialog is being opened for. The two want different folders: a
// gradebook belongs next to the one already open, and a backup belongs wherever
// the last one went. Each platform reads this its own way -- the desktop app
// resolves it to a folder, a browser to one of the ids it remembers folders under.
export type FilePurpose = 'gradebook' | 'backup'

export type WritableFile = {
  readonly name: string
  // undefined when the file holds nothing yet, which is what a file the teacher has
  // just created looks like.
  read(): Promise<string | undefined>
  write(text: string): Promise<void>
}

// A file that can say whether anything has been written to it since this computer last
// looked, without being read.
//
// Asked as a question about the file rather than by casting at the call site, so that the
// one place that knows how a kind of file answers is the one that answers it. The same
// idiom canBeMarkedAsSeen follows, for the same reason.
export type CheckableFile = WritableFile & {
  changedSinceLastSeen: () => Promise<SinceLastSeen>
}

export function canSayIfItChanged(file: WritableFile): file is CheckableFile {
  return typeof (file as CheckableFile).changedSinceLastSeen === 'function'
}

// A file that keeps a note of what this computer has seen in it, so that a write can refuse
// when somebody else has written since.
//
// The note means what has been *resolved*, not what has been downloaded, and the difference
// is the whole of it. Reading used to write the note, so every path that read a file and
// then declined to use what it read -- the copy on this computer would not load, the file
// turned out to be damaged, it was written by a newer version of the app, the two copies
// both moved on and the teacher was asked -- left the note saying this computer had seen
// Drive's latest revision when it had done nothing of the kind. The next write then passed
// its check and replaced the other computer's afternoon, with no notice and nothing on any
// screen. The damaged-file case was the plainest: the repository refuses to write over a
// file it cannot read, and after one pull the identical write went through.
export type SeenableFile = WritableFile & {
  markAsSeen: () => Promise<void>
  // The same, for exactly the revision the last read downloaded rather than whatever is
  // there by the time this is said. Every call below follows a read, so this is the one
  // they want where the file can give it: see DriveWritableFile.markReadAsSeen.
  markReadAsSeen?: () => Promise<void>
}

export function canBeToldItWasSeen(file: WritableFile): file is SeenableFile {
  return typeof (file as SeenableFile).markAsSeen === 'function'
}

export type FileRepositoryDeps = {
  file: WritableFile
  // The copy on this device, written before the file on every save.
  //
  // This ordering is the whole safety story. A gradebook is a year of work, and a
  // file can be locked by another program, on a drive that was unplugged, in a synced
  // folder that is briefly busy, or on a disk that is full. Writing here first means
  // every one of those is "the file is a moment behind" rather than "the work is
  // gone", and it is why a browser that cannot use files at all still works: it never
  // gets past this.
  shadow: GradebookRepository
  // What the file and this computer last agreed on, when there is somewhere to keep it.
  //
  // Left out, a file that differs from the copy here is always a conflict, which is
  // what this did before there was anywhere to record an agreement. Supplied, the two
  // cases where only one side moved open without asking the teacher anything.
  base?: BaseDocumentStore
  onWrote?: () => void
}

// What a platform failure means, for the names this app has a sentence for.
//
// Nothing for a name it does not know, so a caller can supply its own last resort. Renaming
// needs exactly that: a file held open or a disk that is full mean the same thing whether
// the app was writing or renaming, but "your gradebook could not be written" is about
// writing and would be the wrong end of a rename that failed.
//
// Exported so that the reading of these names lives in one place. It was written out again
// in browser-file.ts, so a platform adding a name meant finding every switch.
export function knownWriteFailure(cause: unknown): string | undefined {
  const name = cause instanceof Error ? cause.name : ''
  switch (name) {
    case 'NotFoundError':
      return storage.file.notWhereItWas
    case 'NotAllowedError':
    case 'SecurityError':
      return storage.file.notAllowed
    case 'NoModificationAllowedError':
    case 'InvalidStateError':
      return storage.file.heldOpen
    case 'QuotaExceededError':
      return storage.device.noRoom
    default:
      return undefined
  }
}

// Failures worth telling a teacher apart, by the name the platform gives them.
function describeWriteFailure(cause: unknown): PersistenceError {
  if (cause instanceof PersistenceError) return cause
  const known = knownWriteFailure(cause)
  if (known !== undefined) return new PersistenceError('writeFailed', known)
  const message = cause instanceof Error ? cause.message : ''
  return new PersistenceError('writeFailed', message === '' ? storage.file.writeFailed : message)
}

export function createFileRepository(deps: FileRepositoryDeps): GradebookRepository {
  const { file, shadow, base, onWrote } = deps

  // An unreadable agreement supplies no ancestry: compare conservatively. Failed
  // agreement writes are reported so a destination cannot claim a verified agreement.
  const agreedOn = async (): Promise<string | undefined> =>
    base === undefined ? undefined : (await base.read()).unwrapOr(undefined)

  const nowAgreed = async (gradebook: Gradebook): Promise<void> => {
    if (base === undefined) return
    const written = await base.write(gradebook)
    if (written.isErr()) throw written.error
  }

  // Says this computer has seen what the place holds, which it has only once the answer
  // has been carried out. Every call is below, in carryOut, and there is none anywhere a
  // read can reach: see SeenableFile for what that cost when there was.
  const nowSeen = async (): Promise<void> => {
    if (!canBeToldItWasSeen(file)) return
    if (file.markReadAsSeen !== undefined) await file.markReadAsSeen()
    else await file.markAsSeen()
  }

  const writeFile = async (text: string): Promise<Result<void, PersistenceError>> => {
    try {
      await file.write(text)
      return ok(undefined)
    } catch (cause) {
      return err(describeWriteFailure(cause))
    }
  }

  const acknowledgeIncoming = async (holds: WhatTheFileHolds): Promise<void> => {
    if (holds.kind === 'newerThere') await nowAgreed(holds.gradebook)
    await nowSeen()
  }

  // Carries out what the comparison below decided.
  //
  // Every write an open does is here and nowhere else, which is the point of the split:
  // working out what a place holds now touches nothing, so an answer that arrives at a
  // bad moment can be dropped without having claimed anything. It could not be before --
  // the copy here and the record of what the two agreed on were written while the
  // comparison was still running, so a caller that changed its mind had already moved
  // the agreement and would have had the next open adopt the wrong side.
  const carryOut = async (
    holds: WhatTheFileHolds,
  ): Promise<Result<Gradebook | null, PersistenceError>> => {
    switch (holds.kind) {
      case 'nothing':
        return ok(null)

      // Seed the file from this computer, which is what a file the teacher just made
      // wants: it holds nothing, so there is nothing to compare and nothing to lose.
      case 'onlyHere': {
        await nowSeen()
        const seeded = await writeFile(serializeGradebook(holds.gradebook))
        if (seeded.isErr()) return err(seeded.error)
        await nowAgreed(holds.gradebook)
        return ok(holds.gradebook)
      }

      // Recording that the two agree matters most the very first time, for a teacher
      // whose gradebook predates there being anywhere to write it down: from here on a
      // difference can be explained instead of guessed at.
      case 'theSame':
        await nowAgreed(holds.gradebook)
        await nowSeen()
        return ok(holds.gradebook)

      case 'newerThere': {
        const shadowed = await shadow.save(holds.gradebook)
        if (shadowed.isErr()) return err(shadowed.error)
        await acknowledgeIncoming(holds)
        return ok(holds.gradebook)
      }

      // A file that is simply behind. Keep this copy and let the next save carry it into
      // the file; the two are not agreed until that has worked, so nothing is recorded.
      case 'newerHere':
        await nowSeen()
        return ok(holds.gradebook)

      // The two copies added up to a document neither of them holds yet.
      //
      // The copy on this computer is written, and what the two last agreed on is
      // deliberately left where it was -- the same rule newerHere follows above and save()
      // follows below. Recording an agreement now would be a claim that the place holds
      // this document, and the next open would then read the place as merely behind and
      // carry the other computer's afternoon away with it.
      // What is left needs the teacher, so nothing is carried out at all.
      //
      // The same refusal the comparison used to answer with, and it matters that this
      // writes nothing rather than writing what it could: applying the part that was
      // settled would move this computer's copy to a document neither place holds, with
      // the differences still unanswered and no record anywhere of what was applied.
      // Nothing is half-done, which is what lets an answer be a fresh comparison.
      case 'needsTheTeacher':
        return err(holds.problem)

      case 'broughtTogether': {
        const shadowed = await shadow.save(holds.gradebook)
        if (shadowed.isErr()) return err(shadowed.error)
        // Seen, because the other computer's work is in what was just written here. The
        // write that follows has to be allowed through, or the merged document would sit
        // on this computer for ever and the other copy would keep only its own half.
        await acknowledgeIncoming(holds)
        return ok(holds.gradebook)
      }
    }
  }

  const found = (holds: WhatTheFileHolds): WhatIsThere => ({
    holds,
    ...(holds.kind === 'newerThere' || holds.kind === 'broughtTogether'
      ? {
          acknowledgeAfterLocalCommit: () =>
            ResultAsync.fromPromise(
              acknowledgeIncoming(holds),
              toPersistenceError('writeFailed', storage.file.writeFailed),
            ),
        }
      : {}),
    take: () =>
      ResultAsync.fromPromise(
        carryOut(holds),
        toPersistenceError('writeFailed', storage.file.writeFailed),
      ).andThen((inner) => inner),
  })

  const decideInner = async (
    answers?: ReadonlyMap<string, Side>,
  ): Promise<Result<WhatIsThere, PersistenceError>> => {
    const text = await file.read()
    const onDevice = await shadow.load()
    if (onDevice.isErr()) return err(onDevice.error)

    // An empty file is one the teacher just made, so whatever is on this device is
    // the gradebook.
    if (text === undefined || text.trim() === '') {
      if (onDevice.value === null) return ok(found({ kind: 'nothing' }))
      return ok(found({ kind: 'onlyHere', gradebook: onDevice.value }))
    }

    const fromFile = deserializeGradebook(text)
    if (fromFile.isErr()) {
      // The file is damaged. Say so and stop; never write over it, and never fall
      // through to the copy here, because that copy would then be saved on top.
      return err(fromFile.error)
    }

    // Nothing on this computer yet, so the file is the gradebook and there is nothing
    // for it to have moved on from.
    if (onDevice.value === null) {
      return ok(found({ kind: 'newerThere', gradebook: fromFile.value }))
    }

    // Two different gradebooks, which is not a difference to settle at all. Checked
    // before anything else compares them, because everything below is about bringing two
    // copies of one gradebook back together and doing that to two unrelated years of work
    // would destroy one of them. A teacher gets here by pointing the app at last year's
    // gradebook, or at a colleague's.
    if (onDevice.value.meta.documentId !== fromFile.value.meta.documentId) {
      return err(
        new PersistenceError('differentGradebook', storage.file.differentGradebook(file.name), [
          storage.file.differentGradebookFix,
        ]),
      )
    }

    // Each copy is written out once here and the answers reused below. Comparing two
    // gradebooks this way is the most expensive thing an open does, and asking again
    // for something already worked out would double it on the path that is slowest.
    const deviceText = canonicalJson(onDevice.value)
    const fileText = canonicalJson(fromFile.value)

    if (deviceText === fileText) return ok(found({ kind: 'theSame', gradebook: fromFile.value }))

    // They differ, so at least one of them has changed since they last agreed. The
    // side that still matches the agreed copy is the one that has not, which makes the
    // other one the gradebook. Both cannot match, because then they would match each
    // other and the comparison above would have returned.
    //
    // The agreed copy is read the same way the two copies it is compared against were.
    // It was written by whichever build was running when those two last met, so it holds
    // that build's schema version, while both of these have just come through the
    // migrations holding this one's -- and the version is part of what is written out
    // here. Compared as stored, the record matched neither side on the first open after
    // every update, and a teacher who had changed nothing was told both copies had moved
    // on. The merge below still worked out the right answer, at the cost of running at
    // all; where it could not, it handed them a choice that should never have been raised.
    const stored = await agreedOn()
    // Deserialized at most once, and only when the stored text has already failed to
    // settle it. Reading a gradebook is the most expensive thing an open does, and the
    // ordinary case -- no update since the two last met -- must not pay for it. What comes
    // back is kept for the merge further down, which wants the same document.
    let wasAgreed: Gradebook | undefined
    let agreed = stored
    if (stored !== undefined && stored !== deviceText && stored !== fileText) {
      const read = deserializeGradebook(stored)
      // One that will not read at all is treated as one that is not there, which leaves
      // exactly the question below.
      if (read.isOk()) {
        wasAgreed = read.value
        agreed = canonicalJson(read.value)
      }
    }
    if (agreed !== undefined) {
      // Changed somewhere else and not here, which is the case a teacher hits by working
      // on two computers in turn, and which used to stop them for no reason.
      if (deviceText === agreed) {
        return ok(found({ kind: 'newerThere', gradebook: fromFile.value }))
      }
      if (fileText === agreed) {
        return ok(found({ kind: 'newerHere', gradebook: onDevice.value }))
      }
    }

    // Backup reminders and document timestamps are bookkeeping, not competing work.
    // Even without an ancestor, these can be reconciled when EVERYTHING else agrees.
    // Keep names, identity, creation time, rows and removal records in the comparison:
    // without ancestry a missing row could be either an addition or a deletion.
    const here = onDevice.value
    const there = fromFile.value
    const withTheirBookkeeping = {
      ...here,
      meta: {
        ...here.meta,
        updatedAt: there.meta.updatedAt,
        lastBackupAt: there.meta.lastBackupAt,
      },
    }
    if (canonicalJson(withTheirBookkeeping) === fileText) {
      // Use the existing merge's timestamp rules only after proving there is no
      // content difference. This does not invent ancestry for a content merge.
      const brought = bringTogether(here, here, there)
      if (brought.kind === 'together')
        return ok(found({ kind: 'broughtTogether', gradebook: brought.gradebook }))
    }

    // Said by both of the answers below: the two copies have both changed, and this one
    // computer cannot be asked to guess which afternoon matters.
    //
    // When each side was last changed is worth saying only when the two disagree. The same
    // instant printed twice reads as a fault in the app rather than as a difference between
    // two copies, and the stamp is not what decided this anyway: undo moves it backwards
    // and marking a backup changes bytes without moving it, so it orders nothing. The
    // comparison is what found the difference.
    // Both stamps read here rather than inside the function below, because narrowing a
    // Result to its value does not survive into a closure.
    const fileAt = fromFile.value.meta.updatedAt
    const deviceAt = onDevice.value.meta.updatedAt
    const bothChanged = (): PersistenceError => {
      return new PersistenceError(
        'conflict',
        storage.file.bothChanged,
        fileAt === deviceAt
          ? []
          : [
              storage.file.yourFileLastChanged(file.name, fileAt),
              storage.file.lastChangedHere(deviceAt),
            ],
      )
    }

    // Both have changed. Before this becomes a question, work out what the two add up to:
    // an afternoon of marking on each computer is almost always two sets of different
    // cells, and a teacher should not be asked to choose between two years of work over
    // something the app can see is not in dispute.
    //
    // Only ever attempted with a record of what the two agreed on, because the whole thing
    // rests on it: without an ancestor there is no telling an addition from a removal, and
    // guessing between those is how an afternoon goes missing.
    //
    // That record was read above rather than here, because settling which side moved wants
    // the same document this does and reading a gradebook is the most expensive thing an
    // open can be made to do twice. Undefined covers both the case where nothing was ever
    // recorded and the case where what was recorded will not read.
    if (wasAgreed !== undefined) {
      const brought = bringTogether(wasAgreed, onDevice.value, fromFile.value, answers)
      if (brought.kind === 'together')
        return ok(found({ kind: 'broughtTogether', gradebook: brought.gradebook }))
      // Most of it added up and a few differences are left. Reported as what it is
      // rather than as a failure, so that the teacher can be asked about those few
      // instead of being handed the choice between two whole years of work -- which is
      // what happened here, with everything the merge had worked out thrown away.
      //
      // The words are the same ones the choice below is offered with, because they are
      // still true: the two copies both changed, and until this is answered the place is
      // stuck. What differs is that there is now something better to offer than a choice
      // between the two of them.
      if (brought.kind === 'needsTheTeacher')
        return ok(
          found({
            kind: 'needsTheTeacher',
            differences: { questions: brought.questions, asItIsThere: fromFile.value },
            problem: bothChanged(),
          }),
        )
    }

    // So either the two could not be brought together, or what is left genuinely needs the
    // teacher. Either way this is not the app's choice to make.
    //
    // When each side was last changed is worth saying only when the two disagree.
    // The same instant printed twice reads as a fault in the app rather than as a
    // difference between two copies, and the stamp is not what decided this anyway:
    // undo moves it backwards and marking a backup changes bytes without moving it,
    // so it orders nothing. The comparison above is what found the difference.
    return err(bothChanged())
  }

  const loadInner = async (): Promise<Result<Gradebook | null, PersistenceError>> => {
    const decided = await decideInner()
    if (decided.isErr()) return err(decided.error)
    return carryOut(decided.value.holds)
  }

  return {
    load() {
      return ResultAsync.fromPromise(
        loadInner(),
        toPersistenceError('readFailed', storage.file.unreadable),
      ).andThen((inner) => inner)
    },

    whatIsThere(answers) {
      return ResultAsync.fromPromise(
        decideInner(answers),
        toPersistenceError('readFailed', storage.file.unreadable),
      ).andThen((inner) => inner)
    },

    // Passed through and never answered here, for the reason this file's header gives:
    // nothing here knows what kind of file it is, and whether a place can be asked this
    // is a fact about the platform holding it.
    ...(canSayIfItChanged(file) ? { changedSinceLastSeen: () => file.changedSinceLastSeen() } : {}),

    save(gradebook) {
      const text = serializeGradebook(gradebook)
      return (
        shadow
          .save(gradebook)
          .andThen(() => ResultAsync.fromPromise(writeFile(text), describeWriteFailure))
          .andThen((written) => written)
          // Only now do the two hold the same thing. Recorded after the file write and
          // never before it, because a write that failed leaves the file behind, and
          // calling that an agreement would make the next open adopt the older copy.
          .andThen(() =>
            ResultAsync.fromPromise(
              nowAgreed(gradebook),
              toPersistenceError('writeFailed', storage.base.unwritable),
            ),
          )
          .map(() => {
            onWrote?.()
          })
      )
    },

    // Forgets the copy on this device. It does not delete or empty the teacher's
    // file: nothing about opening a gradebook should be able to destroy the document
    // it was opened from.
    //
    // What the two last agreed on goes with it. It describes a pairing that is being
    // taken apart, and keeping it would let it be read against a different file.
    clear() {
      return shadow.clear().andThen(() => {
        if (base === undefined) return ResultAsync.fromSafePromise(Promise.resolve(undefined))
        return base.clear()
      })
    },
  }
}
