import { storage } from '@/copy'
import { canonicalJson } from '@/domain/canonical'
import { type Instant, now } from '@/domain/dates'
import {
  type Differences,
  type GradebookRepository,
  PersistenceError,
  mustNotBeWrittenOver,
  onlyTheTeacherCanSettle,
} from '@/persistence'

import type { Gradebook } from '@/domain/schema'

import type { GradebookStore } from './gradebook-store'
import { adoptComparedDocument, requireSavedWorkingCopy } from './document-coordinator'
import type { PlaceKind } from './places'

// Keeping copies of the gradebook up to date, wherever the teacher asked for them.
//
// There is one gradebook. The copy in this browser's own storage is the working one and
// is written by autosave; everything here is about the other copies, which are kept
// current beside it rather than instead of it -- and about noticing when one of them has
// moved on. A teacher never picks which copy to use, because they are the same gradebook,
// and a difference between them is a fault to settle rather than a question to ask.
//
// Writing a copy and asking after one share exactly one thing, and that one thing is the
// whole of this file: whether a place is worth touching at all right now. Cadence, the
// wait after a failure, and doing one at a time per place are the same questions in both
// directions, and they are answered here because this is the only place that keeps the
// clocks to answer them with.
//
// Taking up what another computer wrote is not this file choosing between two copies. The
// file repository decides which side is the gradebook -- it is the only thing that knows
// what the two last agreed on -- and this only carries out what it said.
//
// None of this is on the autosave path, and that is structural rather than a policy.
// Autosave runs half a second after a keystroke. A gradebook is megabytes, so uploading
// on every one of those would spend a teacher's afternoon on the network; worse, with no
// network every autosave would come back a failure and the top bar would say the gradebook
// could not be saved, when it is saved perfectly well on this computer. The interface must
// not be able to say that, so the two are kept apart by the shape of the code.

export type CopyReason =
  // The gradebook changed and this copy's quiet period has passed.
  | 'edited'
  // The teacher is leaving: closing the tab, or switching away from it.
  | 'closing'
  // The network came back and something is still waiting to go.
  | 'online'
  // The teacher asked and is watching, so this one goes now.
  | 'asked'
  // The teacher has stopped typing for a moment. The end of a burst of marking is the
  // moment it is worth sending, rather than waiting out the ceiling on the next beat.
  | 'quiet'

// How often a copy is worth writing, which differs by where it is.
export type CopyCadence = {
  minGapMs: number
  retryAfterMs: number
  // The least time between two writes when the teacher is leaving.
  //
  // Leaving is the right moment to get the afternoon's work out, but a browser cannot
  // tell leaving from switching tabs: hiding the page is all that either of them looks
  // like, and it also covers minimising the window and switching to another application.
  // A teacher moving between this and their email a dozen times an hour would otherwise
  // send a dozen copies of a megabytes-large gradebook over a school's network for it.
  //
  // Shorter than the ordinary gap, because leaving really is worth acting on sooner, but
  // not nothing.
  closingGapMs: number
  // The least time since the last write before a pause in typing sends another. A floor so
  // that a teacher who pauses twice in a few seconds does not send the file twice.
  quietGapMs: number
  // The longest the wait after a failure grows to. Each failure in a row doubles the wait
  // from retryAfterMs up to this, so a copy that went wrong once is tried again in
  // seconds, and one that keeps going wrong is not tried every few seconds all afternoon.
  longestRetryMs: number
}

// A file on this computer is instant and cannot fail for a reason a teacher would not
// understand, so it is written as soon as the gradebook changes and nothing is gained by
// making it wait.
export const AS_SOON_AS_IT_CHANGES: CopyCadence = {
  minGapMs: 0,
  retryAfterMs: 30_000,
  // Nothing to hold off for. Writing a file on this computer is instant and costs a
  // teacher nothing, however often they switch away from the app.
  closingGapMs: 0,
  quietGapMs: 0,
  longestRetryMs: 30_000,
}

// Google Drive, within seconds of the teacher stopping.
//
// This used to wait three minutes between uploads and five after a failure, on the
// reasoning that a gradebook is megabytes over a school's network. What that cost was a
// teacher closing the app within three minutes of their last mark and leaving Drive
// behind, and a second computer showing the morning's marks all afternoon. The upload
// that made the wait worth having was the one of a gradebook that had not changed, and
// that one is no longer sent at all: see writeOne. What is left is an upload when there is
// something to send, a few seconds after the teacher pauses, and at least every half
// minute while they keep going.
export const WITHIN_SECONDS: CopyCadence = {
  minGapMs: 30_000,
  retryAfterMs: 30_000,
  // Nothing to hold off for any more. Switching tabs sends only what has changed, so a
  // teacher moving between this and their email sends nothing when nothing moved.
  closingGapMs: 0,
  quietGapMs: 5_000,
  longestRetryMs: 5 * 60_000,
}

// How long a pause in typing is before it counts as the end of a burst. See 'quiet'.
export const QUIET_AFTER_MS = 5_000

// Pure, so the rule can be read and tested without a network and without waiting.
export function isCopyDue(
  reason: CopyReason,
  cadence: CopyCadence,
  lastWrittenAt: Instant | undefined,
  lastFailedAt: Instant | undefined,
  at: Instant,
  // How many writes in a row have failed, which is what the wait after a failure grows
  // with. Left out, one.
  failedInARow = 1,
): boolean {
  const since = (then: Instant | undefined): number =>
    then === undefined ? Number.POSITIVE_INFINITY : Date.parse(at) - Date.parse(then)

  // The teacher asked and is watching, so nothing is worth making them wait for.
  if (reason === 'asked') return true
  const wait = Math.min(
    cadence.retryAfterMs * 2 ** Math.max(0, failedInARow - 1),
    Math.max(cadence.longestRetryMs, cadence.retryAfterMs),
  )
  if (since(lastFailedAt) < wait) return false
  if (reason === 'online') return true
  // Leaving is worth acting on sooner than an edit, but not on every switch away: see
  // closingGapMs for why the two cannot be told apart.
  if (reason === 'closing') return since(lastWrittenAt) >= cadence.closingGapMs
  if (reason === 'quiet') return since(lastWrittenAt) >= cadence.quietGapMs
  return since(lastWrittenAt) >= cadence.minGapMs
}

// Why the app is asking a place whether it has moved on.
export type PullReason =
  // Coming round on the beat while the app is open.
  | 'beat'
  // The teacher has come back to the app after looking at something else.
  | 'returned'
  // The network came back.
  | 'online'

export type PullCadence = {
  minGapMs: number
  retryAfterMs: number
  // The least time between two of these when something has just happened that makes
  // asking worth it: the teacher coming back, or the network returning.
  //
  // A floor rather than nothing, for the reason closingGapMs gives about the other
  // direction. A browser cannot tell a teacher returning from their afternoon from one
  // glancing at their email and back, so a dozen switches an hour must not be a dozen
  // questions. Shorter than the ordinary gap, because both of these really are news.
  newsGapMs: number
}

// Asking Google whether anything has changed is one short question about the file, not
// the megabytes in it, so it can be asked on every beat. A teacher on a second computer
// sees the first one's marks within half a minute of them reaching Drive.
export const ASK_EVERY_HALF_MINUTE: PullCadence = {
  minGapMs: 30_000,
  // What Google says when it wants to be asked less often arrives as being offline (see
  // describeDriveFailure), so holding off is the right answer to it -- but for as long as
  // the write side holds off after a first failure, not for minutes.
  retryAfterMs: 30_000,
  newsGapMs: 10_000,
}

// Asking a disk costs nothing a teacher would notice, so there is nothing to hold off for
// and the beat is the only thing pacing it.
export const ASK_WHENEVER_WE_LOOK: PullCadence = {
  minGapMs: 0,
  retryAfterMs: 30_000,
  newsGapMs: 0,
}

// Pure, for the same reason isCopyDue is: the rule can be read and tested without a
// network and without waiting.
export function isCheckDue(
  reason: PullReason,
  cadence: PullCadence,
  // The last time this place was asked, whether or not it answered. Attempts rather than
  // answers, because what has to be bounded is requests.
  lastCheckedAt: Instant | undefined,
  lastCheckFailedAt: Instant | undefined,
  at: Instant,
): boolean {
  const since = (then: Instant | undefined): number =>
    then === undefined ? Number.POSITIVE_INFINITY : Date.parse(at) - Date.parse(then)

  // Both pieces of news are tested before the failure gate, which is the one place this
  // rule differs from isCopyDue -- and the difference is the point. Going offline makes
  // every beat's check fail, so a failure gate in front would still be up when the
  // network came back, and the reconnect check would be held off for five minutes at
  // exactly the moment there is finally something to find out. The floor above is what
  // keeps that from becoming a request per flap.
  if (reason === 'returned' || reason === 'online') {
    return since(lastCheckedAt) >= cadence.newsGapMs
  }
  if (since(lastCheckFailedAt) < cadence.retryAfterMs) return false
  return since(lastCheckedAt) >= cadence.minGapMs
}

// How work from elsewhere reached the screen, because the two are not the same thing to
// say to a teacher. One is the other computer's newer work being taken up; the other is a
// document that is in neither copy yet, being what the two add up to -- and calling that
// "newer work from your other computer" tells a teacher their own afternoon was replaced,
// which is the fear the sentence exists to settle.
export type HowItArrived = 'fromTheOtherComputer' | 'broughtTogether'

// What one place's turn came to, which pullAll reads to decide whether anything has to be
// written straight away. A boolean was enough while every arrival was the other computer's
// newer work: that document is already in the place it came from, so there was nothing to
// carry anywhere. A document the two copies were brought together into is in neither of
// them, and telling the two apart is the whole reason this is three words rather than two.
//
// And a fourth: the place turned out to hold less than this computer does. Nothing arrived,
// but the place was marked as seen, and the write that carries the rest over is owed now
// rather than at the next due time.
type WhatThePullDid = 'nothing' | 'tookUp' | 'broughtTogether' | 'behindThere'

export type CopyState =
  | { kind: 'upToDate'; at: Instant }
  // Behind, and catching up by itself. Worth one gray line and nothing more.
  | { kind: 'behind'; why: 'waiting' | 'offline' }
  // Behind, and it will stay that way until the teacher does something: signs in again,
  // makes room in their Drive, or settles a difference between two copies.
  //
  // The differences come with it where there are any, which is only ever the last of those.
  // Absent is not "none left": a copy that needs a teacher for any other reason has none to
  // begin with, and the interface tells the two apart by whether there is anything here.
  | { kind: 'needsYou'; problem: PersistenceError; differences?: Differences }

export type CopyStatus = CopyState & {
  where: PlaceKind
  // When this place stopped holding everything on this computer. Absent while it holds
  // it. What a teacher needs to hear about a copy that is behind is how much of their
  // work is not in it, and this is that, as a time.
  behindSince?: Instant
  // Behind and not catching up by itself: writes refused or checks unanswered several
  // times in a row, or behind for longer than any ordinary catching up takes. This is
  // what puts a banner on screen for a copy that would otherwise say "Saving shortly"
  // for ever.
  stalled?: true
}

// How many refusals or unanswered checks in a row make a copy stalled rather than behind.
export const STALLS_BEFORE_SAYING = 3

// How long a copy may be behind before it counts as stalled whatever it is being told.
// Ten minutes is several full rounds of trying at the longest wait after a failure.
export const BEHIND_FOR_TOO_LONG_MS = 10 * 60_000

export type Copies = {
  // Starts keeping a copy in a place, or stops. The repository is the one that writes
  // that place, already built over whatever kind of file it is.
  //
  // holds is the document the place is already known to hold, where the caller has just
  // settled it: without it the first write sends that document straight back, which is a
  // wasted upload and a new revision in Drive for the other computer to go and read.
  keep: (
    where: PlaceKind,
    repository: GradebookRepository | undefined,
    holds?: Gradebook,
    blocked?: Extract<CopyState, { kind: 'needsYou' }>,
  ) => void
  // Writes every copy that is due. One at a time per place, and a place that is not due
  // is simply left alone.
  writeAll: (reason: CopyReason) => Promise<readonly CopyStatus[]>
  // Asks every place that can be asked whether it has moved on, and takes up the work if
  // it has. A place that cannot be asked keeps the behavior it has always had: read once
  // on the way in and not again.
  pullAll: (reason: PullReason) => Promise<readonly CopyStatus[]>
  statuses: () => readonly CopyStatus[]
  subscribe: (listen: (statuses: readonly CopyStatus[]) => void) => () => void
  // Told when newer work from somewhere else has just been taken up.
  //
  // Apart from the statuses above, which say where each copy stands and are read every few
  // seconds to redraw a screen. This is a thing that happened once, and the interface says
  // so once. Kept here rather than the interface watching the gradebook for it, because
  // only this can tell work that arrived from another computer from a teacher typing.
  subscribeTookUpWork: (listen: (how: HowItArrived) => void) => () => void
  // Says it, for the one other thing that can make work arrive.
  //
  // Settling the last difference between two copies puts a document on screen that is in
  // neither of them, exactly as a pull does -- and it happens in the destinations store,
  // which owns the notice the teacher answered. Without this the panel closed, the numbers
  // changed, and nothing anywhere said what had happened.
  //
  // Not a way for anything to announce anything: the one caller is named above, and what
  // the interface needs is that this sentence is said once however the work arrived.
  sayWorkArrived: (how: HowItArrived) => void
}

type Kept = {
  repository: GradebookRepository
  cadence: CopyCadence
  pullCadence: PullCadence
  state: CopyState
  lastWrittenAt: Instant | undefined
  lastFailedAt: Instant | undefined
  // Asking and writing are held apart from each other in both directions. A write landing
  // in the middle of a check would be measured against a revision that is already gone,
  // and a check landing in the middle of a write would ask about a file that is being
  // rewritten as it answers.
  idle?: Promise<void>
  lastCheckedAt: Instant | undefined
  lastCheckFailedAt: Instant | undefined
  // Reads that failed in a row for a reason that was not a disagreement and not a network.
  //
  // Counted because a single failed read is nothing to tell a teacher about -- a truncated
  // download or a moment of bad signal comes right on the next beat -- while the same read
  // failing over and over does not, and that case had no way out at all. A place whose
  // write is refused as movedOn waits for a read to bring the two together; if the read
  // cannot be done, the write is refused again, and the copy says "Saving shortly" for
  // ever while Drive holds nothing the teacher has entered since. Reset by any read that
  // gets an answer.
  readsThatFailed: number
  // Writes that failed in a row, which the wait after a failure grows with.
  failedInARow: number
  // Writes refused and checks unanswered in a row. See CopyStatus.stalled.
  stalls: number
  // See CopyStatus.behindSince.
  behindSince: Instant | undefined
  // The last document this place is known to hold: the one it accepted from a write, or
  // the one a pull found it already held. Compared by identity first, because the store
  // replaces the document on every commit, and by content only when that says no.
  accepted: Gradebook | undefined
  acceptedJson: string | undefined
  // The last write was refused because the place had moved on. Behind for that reason is
  // not something a document identical to what was accepted settles: the place holds
  // something else now, and only a read says what.
  refused: boolean
}

// How many reads in a row have to fail before the teacher is told.
//
// Three rather than one because the common causes are transient and self-healing, and
// three rather than ten because every one of them is a beat on which nothing is being
// written to the copy: the point is to stop a silent stall, so it has to be reached while
// the teacher is still in the same afternoon's work.
const READS_THAT_FAILED_BEFORE_SAYING = 3

function cadenceFor(where: PlaceKind): CopyCadence {
  return where === 'drive' ? WITHIN_SECONDS : AS_SOON_AS_IT_CHANGES
}

function pullCadenceFor(where: PlaceKind): PullCadence {
  return where === 'drive' ? ASK_EVERY_HALF_MINUTE : ASK_WHENEVER_WE_LOOK
}

// The promise is both the busy state and the barrier; no separate flags can drift.
function beginOperation(one: Kept): () => void {
  let finish: () => void = () => undefined
  const active = new Promise<void>((resolve) => {
    finish = resolve
  })
  one.idle = active
  return () => {
    if (one.idle === active) delete one.idle
    finish()
  }
}

export function createCopies(deps: {
  gradebook: GradebookStore
  clock?: () => Instant
  // Whether the teacher is in the middle of something. Left out, they never are, which is
  // what every test that is about writing rather than asking wants.
  busy?: () => boolean
  // Keeps a copy of the gradebook as it is now, before a document two copies were brought
  // together into replaces it. A function rather than the store that does it, so this knows
  // only that something is kept.
  keepACopyFirst?: () => Promise<void>
}): Copies {
  const clock = deps.clock ?? (() => now())
  // A copy that could not be kept must not stop the work arriving: the merged document is
  // the thing that carries both afternoons, and holding it back would leave the two copies
  // apart for the sake of a convenience.
  const keepACopyFirst = async (): Promise<void> => {
    try {
      await deps.keepACopyFirst?.()
    } catch {
      // Nothing to say, and nothing a teacher asked for.
    }
  }
  const kept = new Map<PlaceKind, Kept>()
  const listeners = new Set<(statuses: readonly CopyStatus[]) => void>()
  const tookUpWorkListeners = new Set<(how: HowItArrived) => void>()

  const sayWorkArrived = (how: HowItArrived): void => {
    for (const listen of tookUpWorkListeners) listen(how)
  }

  // Every change of state goes through here, so that when a place fell behind is kept by
  // the one thing that can see it happen.
  const setState = (one: Kept, next: CopyState): void => {
    if (next.kind === 'upToDate') {
      one.behindSince = undefined
      one.stalls = 0
    } else one.behindSince ??= clock()
    one.state = next
  }

  // Not for a copy that needs the teacher, which already says so louder than this can.
  // Up to date counts, because the checks that bring the other computer's work here can
  // go unanswered while there is nothing on this one to send.
  const isStalled = (one: Kept): boolean => {
    if (one.state.kind === 'needsYou') return false
    if (one.stalls >= STALLS_BEFORE_SAYING) return true
    if (one.state.kind !== 'behind') return false
    const since = one.behindSince
    return since !== undefined && Date.parse(clock()) - Date.parse(since) >= BEHIND_FOR_TOO_LONG_MS
  }

  // Whether this place already holds the document, as far as this computer knows.
  const holdsAlready = (one: Kept, document: Gradebook): boolean => {
    const accepted = one.accepted
    if (accepted === undefined) return false
    if (accepted === document) return true
    one.acceptedJson ??= canonicalJson(accepted)
    return canonicalJson(document) === one.acceptedJson
  }

  const accept = (one: Kept, document: Gradebook): void => {
    if (one.accepted === document) return
    one.accepted = document
    one.acceptedJson = undefined
  }

  const statuses = (): readonly CopyStatus[] =>
    [...kept.entries()].map(([where, one]) => ({
      ...one.state,
      where,
      ...(one.state.kind !== 'upToDate' && one.behindSince !== undefined
        ? { behindSince: one.behindSince }
        : {}),
      ...(isStalled(one) ? { stalled: true as const } : {}),
    }))

  const announce = (): readonly CopyStatus[] => {
    const now = statuses()
    for (const listen of listeners) listen(now)
    return now
  }

  // Stopping a copy while it is being written is safe without any guarding here: what a
  // status is read from is the map, so an entry taken out of it stops being reported the
  // moment it is removed, whatever the write it left behind goes on to set.
  const writeOne = async (one: Kept, reason: CopyReason): Promise<void> => {
    if (deps.gradebook.getState().replacementPending) {
      if (reason !== 'asked' && reason !== 'closing') return
      await requireSavedWorkingCopy(deps.gradebook)
    }
    // One at a time per place. A second write of a document that is about to change again
    // is work thrown away, and the next due time catches whatever this one missed.
    // Not sent yet, and said so at once, before anything below decides not to send it now.
    //
    // A copy stayed "up to date" from its last write until the next one was due, and also
    // whenever the change landed while the place was being read or written, so for all of
    // that time nothing knew the teacher's latest marks were only here. That is what let
    // the page close without the browser's "Leave site?" -- which asks only while a copy
    // is behind -- and what hid a copy that never caught up at all. Identity only, because
    // this runs on every commit and the store replaces the document on each one; a
    // document that turns out to be the same is found out when the write is due, below.
    const current = deps.gradebook.getState().gradebook
    if (current !== null && one.state.kind === 'upToDate' && one.accepted !== current) {
      setState(one, { kind: 'behind', why: 'waiting' })
    }

    if (reason === 'asked' || reason === 'closing') {
      while (one.idle !== undefined) await one.idle
    }
    if (one.idle !== undefined) return
    // A place whose copy the teacher is still deciding about is not written to, whatever
    // the schedule says.
    //
    // This is not politeness; it is the difference between a choice and a loss. Asking a
    // place what it holds reads it, and reading a file in Drive marks its revision as seen
    // -- so by the time a disagreement is on the screen, the check that would have refused
    // the next write has already been satisfied. Without this the beat came round three
    // minutes later, wrote, and replaced the other computer's afternoon with this one's,
    // while the notice offering the teacher the choice was still up. keepWhatIsHere is the
    // one thing meant to settle it that way, and it says so where it marks the copy as
    // seen on purpose.
    //
    // Only a disagreement or a copy this build cannot read, never a failure: a write
    // refused for want of room or a network leaves the same needsYou behind and has to
    // keep trying, or one bad afternoon would stop a copy being kept for the rest of the
    // year. mustNotBeWrittenOver is where the line between those is drawn, and it is not
    // the same line the notice on screen uses -- see it for why the two differ.
    //
    // It cannot hold up a settlement either, because both buttons go through nowKeeping,
    // which builds a fresh Kept with a state of waiting, before asking for the write.
    if (one.state.kind === 'needsYou' && mustNotBeWrittenOver(one.state.problem)) return

    const document = deps.gradebook.getState().gradebook
    if (document === null) return

    if (
      !isCopyDue(
        reason,
        one.cadence,
        one.lastWrittenAt,
        one.lastFailedAt,
        clock(),
        one.failedInARow,
      )
    ) {
      return
    }

    // Nothing to send: the place already holds this. The upload is what cost a teacher's
    // network every few minutes of an afternoon when nothing had changed -- and worse, it
    // gave the file in Drive a new revision each time, which a second computer reads as
    // work arriving and, finding none, was left unable to write at all.
    //
    // Only from a state the place can be trusted in. A copy that was refused has had
    // something else written to it since, and one that needs the teacher has to be written
    // to find out whether whatever went wrong has gone away.
    if (one.state.kind !== 'needsYou' && !one.refused) {
      if (holdsAlready(one, document)) {
        accept(one, document)
        if (one.state.kind !== 'upToDate') {
          setState(one, { kind: 'upToDate', at: one.lastWrittenAt ?? clock() })
        }
        return
      }
    }

    // Behind while it is on its way, and said so. An upload is seconds over a school's
    // network, and a page closed during them is a page closed with the work not in the
    // place yet -- which is exactly what the browser's "Leave site?" is asked about.
    if (one.state.kind === 'upToDate') setState(one, { kind: 'behind', why: 'waiting' })

    const release = beginOperation(one)
    try {
      const written = await one.repository.save(document)
      if (written.isErr()) {
        one.lastFailedAt = clock()
        one.failedInARow += 1
        one.refused = written.error.kind === 'movedOn'
        if (one.refused) one.stalls += 1
        // Being offline is not a failure to report. The work is on this computer and the
        // copy catches up by itself, so the teacher is told nothing to act on.
        // Neither of these is a failure to report.
        //
        // Offline: the work is on this computer and the copy catches up by itself, so the
        // teacher is told nothing to act on.
        //
        // Moved on: somebody wrote to the place since this computer last took up what was
        // there, so the write was refused rather than going over the top of it. That is the
        // check doing its job, and what it wants is a read -- which the next beat does,
        // bringing the two together with nothing to ask in the ordinary case. Reporting it
        // as a disagreement would be worse than noise: a place waiting on the teacher is
        // neither written nor asked again, so the notice would sit there with the merge
        // that would have settled it unable to run.
        setState(
          one,
          written.error.kind === 'offline'
            ? { kind: 'behind', why: 'offline' }
            : written.error.kind === 'movedOn'
              ? { kind: 'behind', why: 'waiting' }
              : { kind: 'needsYou', problem: written.error },
        )
        return
      }
      one.lastWrittenAt = clock()
      one.lastFailedAt = undefined
      one.failedInARow = 0
      one.refused = false
      accept(one, document)
      // Asked and written run on their own clocks, and this is where the two meet.
      //
      // A write that went through establishes what the place holds more completely than
      // any question could: this computer just put it there. Without this the beat that
      // follows an upload goes and asks Drive whether the revision this computer created a
      // second ago has changed -- a request over a school's network spent on an answer
      // already known, and the reason the two directions felt like separate machines.
      //
      // Only on a write that went through. A refused or failed one has established
      // nothing, and claiming otherwise would hold off the read that is exactly what a
      // write refused as movedOn is asking for.
      one.lastCheckedAt = one.lastWrittenAt
      // Up to date with what was sent, which is not always what is here now: the teacher
      // may have gone on typing while the upload was on its way.
      setState(
        one,
        deps.gradebook.getState().gradebook === document
          ? { kind: 'upToDate', at: one.lastWrittenAt }
          : { kind: 'behind', why: 'waiting' },
      )
    } catch (cause) {
      // A repository is meant to answer with a Result rather than throw, so reaching
      // here means one of them broke that promise. Caught all the same, because the
      // alternative is what it used to do: the copy stayed at the state it was created
      // in, said "Saving shortly" for ever, and told nobody anything. It also stopped
      // every other copy, since one throw ended the loop that writes them.
      one.lastFailedAt = clock()
      one.failedInARow += 1
      setState(one, {
        kind: 'needsYou',
        problem:
          cause instanceof PersistenceError
            ? cause
            : new PersistenceError(
                'writeFailed',
                cause instanceof Error ? cause.message : storage.copies.writeFailed,
              ),
      })
    } finally {
      release()
    }
  }

  // Asks one place whether it has moved on, and takes up what is there if it has.
  //
  // The order matters and is the whole of the cheapness. Asking is one short question;
  // reading a gradebook is megabytes. So nothing is read unless the answer to the
  // question was yes, and a teacher whose other computer has been shut all day costs one
  // small request a minute and nothing else.
  const pullOne = async (one: Kept, reason: PullReason): Promise<WhatThePullDid> => {
    if (deps.gradebook.getState().replacementPending) return 'nothing'
    const ask = one.repository.changedSinceLastSeen
    const look = one.repository.whatIsThere
    // A place that cannot be asked keeps exactly the behavior it has always had. Reading
    // it on a guess would be spending a teacher's network on finding out nothing.
    if (ask === undefined || look === undefined) return 'nothing'
    if (one.idle !== undefined) return 'nothing'

    // A disagreement may disappear while another device finishes syncing. Recheck it
    // without authorizing writes or choosing either side of an unresolved difference.
    const recheckingConflict =
      one.state.kind === 'needsYou' && one.state.problem.kind === 'conflict'
    if (one.state.kind === 'needsYou' && !recheckingConflict) return 'nothing'

    if (!isCheckDue(reason, one.pullCadence, one.lastCheckedAt, one.lastCheckFailedAt, clock()))
      return 'nothing'

    const release = beginOperation(one)
    try {
      one.lastCheckedAt = clock()
      const since = await ask()
      if (since.kind === 'cannotSay') {
        // Nothing a teacher can act on the first time. The copy is where it was and the
        // work is on this computer. Counted all the same, because the same question going
        // unanswered all afternoon is a second computer's work never arriving here, and
        // that is worth a banner: see stalls.
        one.lastCheckFailedAt = clock()
        one.stalls += 1
        return 'nothing'
      }
      one.lastCheckFailedAt = undefined
      if (!one.refused) one.stalls = 0
      if (since.kind === 'unchanged' && !recheckingConflict) return 'nothing'

      // Written out before the copy there is read, and this one line is the difference
      // between a silent catch-up and a lost mark. What the comparison below measures is
      // the copy on this computer, and autosave is half a second behind the keystroke --
      // so without this, a mark typed a moment ago is not in the copy being compared, the
      // file looks like the only side that moved, and the mark is quietly replaced.
      await requireSavedWorkingCopy(deps.gradebook)

      // What the comparison below is about to be computed from.
      //
      // The flush above closes the first half of this race and was written for it: without
      // it a mark typed a moment ago is not in the copy being compared. It cannot close the
      // second half. whatIsThere reads the file and the copy on this computer, works out
      // what the two add up to, and hands back something to carry out later -- and between
      // the read and the carrying out there is a network round trip, a parse of both
      // documents and a copy written to disk, which on Drive is seconds. Anything the
      // teacher commits in that window is not in the document that was judged, is written
      // over in storage by take(), and is then wiped from the store by adopt(), which marks
      // the result saved so autosave never carries it out and empties the history so undo
      // cannot reach it. The row is gone from memory, from storage and from every copy.
      //
      // Compared by identity rather than by value: the store replaces the document object
      // on every commit, so this is the cheap question, and canonicalJson on two megabyte
      // documents is the expensive one the beat must not pay on every pass.
      const decidedFrom = deps.gradebook.getState().gradebook
      const movedOnSince = (): boolean =>
        deps.gradebook.getState().replacementPending ||
        !deps.gradebook.getState().unchangedSince(decidedFrom)

      const found = await look()
      // Errors and questions also describe the revision that was compared. Never
      // publish them as current after edits have invalidated that comparison.
      if (movedOnSince()) return 'nothing'
      if (found.isErr()) {
        one.lastCheckFailedAt = clock()
        // A disagreement is worth raising early rather than waiting for the next write to
        // find the same thing.
        if (onlyTheTeacherCanSettle(found.error)) {
          setState(one, { kind: 'needsYou', problem: found.error })
          return 'tookUp'
        }

        // A copy this build cannot read, said at once rather than counted.
        //
        // Written by a newer version of the app: the teacher's other computer updated
        // ahead of this one. Nothing here will ever read it, no number of further
        // attempts will change that, and waiting three beats to say so only delays the
        // one thing that fixes it.
        //
        // It is also the case that must never be written over, and this line is what sees
        // to that as well as to the message. It used to say the refusal saw to it, which
        // was not true: the adapters compare against the note taken by the last read, the
        // read that just failed is what took it, and so the check passed and the newer
        // document was replaced by the older one. What actually stops the write is this
        // state being one mustNotBeWrittenOver names.
        if (mustNotBeWrittenOver(found.error)) {
          setState(one, { kind: 'needsYou', problem: found.error })
          return 'nothing'
        }

        // Everything else gets a few goes before it is raised. Most of these do come
        // right on their own; the ones that do not used to sit behind "Saving shortly"
        // with nothing on screen ever changing.
        one.readsThatFailed += 1
        if (one.readsThatFailed >= READS_THAT_FAILED_BEFORE_SAYING) {
          setState(one, { kind: 'needsYou', problem: found.error })
        }
        return 'nothing'
      }
      one.readsThatFailed = 0

      const holds = found.value.holds
      if (recheckingConflict && holds.kind !== 'theSame') return 'nothing'
      // Both copies moved and what is left is for the teacher. Nothing is taken up and
      // nothing is written: the place says so for itself and stays there until it is
      // answered, which is what the check at the top and writeOne both read.
      //
      // Its own branch because this used to arrive as a refusal from look() above, and the
      // branch that catches a refusal is the one that raises the notice. Arriving as an
      // answer instead, it fell through the test below and the teacher was never told.
      if (holds.kind === 'needsTheTeacher') {
        setState(one, { kind: 'needsYou', problem: holds.problem, differences: holds.differences })
        return 'nothing'
      }

      // The place changed and holds nothing this computer lacks: the same gradebook, or an
      // older one. Nothing comes onto the screen -- but the revision is marked as seen,
      // and that is the whole of this branch.
      //
      // It used to return having done nothing, on the reading that two copies that agree
      // have nothing to do and a place that is merely behind is left to the next write.
      // The next write could not happen. Drive had a revision this computer had never
      // marked, so every write was refused as the place having moved on; every refusal sent
      // the app back to read; every read found the same thing and marked nothing. A
      // teacher whose other computer was open -- and so re-sending an unchanged gradebook
      // every few minutes -- found this one's marks never reached Drive at all, with
      // "Saving shortly" on screen the whole afternoon.
      const here = deps.gradebook.getState().gradebook
      const sameHere =
        (holds.kind === 'newerThere' || holds.kind === 'broughtTogether') &&
        here !== null &&
        canonicalJson(here) === canonicalJson(holds.gradebook)
      if (holds.kind === 'theSame' || holds.kind === 'newerHere' || sameHere) {
        if (movedOnSince()) return 'nothing'
        // Carried out as the repository decided, which records what the two agreed on
        // where they agree and marks what was read as seen in every case. Nothing it
        // hands back is put on screen: in every one of these cases it is what is here.
        // Matching incoming content is already committed locally. Only acknowledge
        // it; writing the shadow again could race with an edit or replacement.
        const acknowledge = found.value.acknowledgeAfterLocalCommit
        const taken =
          sameHere && acknowledge !== undefined
            ? (await acknowledge()).map(() => here)
            : await found.value.take()
        if (taken.isErr()) {
          one.lastCheckFailedAt = clock()
          return 'nothing'
        }
        one.refused = false
        one.stalls = 0
        one.lastFailedAt = undefined
        one.failedInARow = 0
        // The place holds less than this computer does: marked, so the write that carries
        // the rest over is let through. A merge that came out as exactly what is here is
        // that too, since the file is only one side of it.
        if (holds.kind === 'newerHere' || holds.kind === 'broughtTogether') return 'behindThere'
        if (here !== null) accept(one, here)
        if (!movedOnSince()) setState(one, { kind: 'upToDate', at: clock() })
        return 'nothing'
      }

      // What is left is the case where the other computer is the one that moved.
      if (holds.kind !== 'newerThere' && holds.kind !== 'broughtTogether') return 'nothing'

      // The teacher typed while this was being worked out, so what was worked out is about
      // a document that no longer exists. Abandoned rather than applied: nothing has been
      // written yet, the place still holds what it held, and the next beat asks it again
      // against what is on screen now. Nobody asked for this pull, so there is nothing to
      // report and nothing is lost by it happening a minute later.
      if (movedOnSince()) return 'nothing'

      // Taken up only now, after the copy on this computer holds it. That ordering is
      // what lets the store be told this is saved rather than dirty, which is what stops
      // the app sending back the megabytes it has just fetched.
      const at = clock()
      const how: HowItArrived =
        holds.kind === 'broughtTogether' ? 'broughtTogether' : 'fromTheOtherComputer'
      // A copy of what is on screen, kept before anything replaces it.
      //
      // For a merge, insurance against one that is wrong: nothing is lost by a merge that
      // is right, since both afternoons are in what follows, but this is the one area of
      // the app where being wrong costs a year of work and there is no undo behind it.
      //
      // For a document taken up from the other computer, more than insurance. That branch
      // does not contain both sides the way a merge does: what was on screen is gone and
      // what the other computer had is what is left. It used to keep nothing at all, and
      // it is the branch a teacher reached the evening a three-day-old copy arrived from
      // her other computer over Drive -- the hourly copy that happened to exist was the
      // only reason her afternoon could be got back.
      //
      // After the early return above, where the document that came back is the one already
      // here, so that a teacher syncing back and forth all afternoon does not end up with a
      // folder of identical copies.
      //
      // And before take() rather than after it, which is where it always belonged: take()
      // writes what came back over the copy on this computer, so a copy kept after it is a
      // copy of the thing it was meant to be insurance against.
      await keepACopyFirst()

      // Recheck after the checkpoint, then acquire the shared local commit boundary.
      if (movedOnSince()) return 'nothing'

      const taken = await adoptComparedDocument(deps.gradebook, found.value, decidedFrom)
      if (taken.isErr()) {
        one.lastCheckFailedAt = clock()
        return 'nothing'
      }

      if (taken.value.acknowledgmentError !== undefined) {
        setState(one, { kind: 'needsYou', problem: taken.value.acknowledgmentError })
        sayWorkArrived(how)
        return 'tookUp'
      }

      if (holds.kind === 'broughtTogether') {
        // A document the two copies were brought together into is in neither of them yet,
        // so this place is behind rather than up to date, and the write pullAll makes
        // straight after this is what settles it. Saying up to date here would leave the
        // other computer holding only its own half of the afternoon, with the screen on
        // this one reporting every copy current.
        setState(one, { kind: 'behind', why: 'waiting' })
      } else {
        one.lastWrittenAt = at
        accept(one, taken.value.document)
        setState(
          one,
          deps.gradebook.getState().gradebook === taken.value.document
            ? { kind: 'upToDate', at }
            : { kind: 'behind', why: 'waiting' },
        )
      }
      one.lastFailedAt = undefined
      one.failedInARow = 0
      one.refused = false
      sayWorkArrived(how)
      if (deps.gradebook.getState().gradebook !== taken.value.document) return 'behindThere'
      return how === 'broughtTogether' ? 'broughtTogether' : 'tookUp'
    } catch {
      // A repository that threw where it promised a Result, same as the write side. What
      // it threw is not read, because unlike a write there is nothing to tell the teacher:
      // nobody asked for this, and the copy is exactly where it was.
      one.lastCheckFailedAt = clock()
      return 'nothing'
    } finally {
      release()
    }
  }

  const writeEvery = async (reason: CopyReason): Promise<readonly CopyStatus[]> => {
    // Every place, one after another rather than all at once: two uploads of the same
    // megabytes competing for a school's network make both of them slower.
    for (const one of [...kept.values()]) await writeOne(one, reason)
    return announce()
  }

  return {
    keep(where, repository, holds, blocked) {
      if (repository === undefined) {
        kept.delete(where)
      } else {
        kept.set(where, {
          repository,
          cadence: cadenceFor(where),
          pullCadence: pullCadenceFor(where),
          state:
            blocked ??
            (holds === undefined
              ? { kind: 'behind', why: 'waiting' }
              : { kind: 'upToDate', at: clock() }),
          lastWrittenAt: undefined,
          lastFailedAt: undefined,
          lastCheckedAt: undefined,
          lastCheckFailedAt: undefined,
          readsThatFailed: 0,
          failedInARow: 0,
          stalls: 0,
          behindSince: holds === undefined ? clock() : undefined,
          accepted: holds,
          acceptedJson: undefined,
          refused: false,
        })
      }
      announce()
    },

    writeAll: writeEvery,

    async pullAll(reason) {
      // Nothing at all while the teacher is in the middle of something. Asked once here
      // rather than per place, and before anything is asked of the network, because the
      // answer cannot differ between two copies of one gradebook.
      //
      // Skipping is safe to repeat: nothing was read, so nothing was recorded, and the
      // place still has whatever it had to say when the next trigger comes round. A panel
      // left open all afternoon means the app behaves exactly as it did before any of this
      // existed, which is the right way round for a thing that must never interrupt.
      if (deps.busy?.() === true) return announce()
      // One after another for the same reason, and stopping at the first place that
      // brought something back: they are copies of one gradebook, so once one of them has
      // been taken up the others are being measured against a document that has just
      // changed, and the next beat asks them about the one that is now here.
      for (const one of [...kept.values()]) {
        const did = await pullOne(one, reason)
        if (did === 'nothing') continue
        // Nothing arrived, so the others are still measured against what is here, and the
        // walk goes on. What this place is owed goes now.
        if (did === 'behindThere') {
          await writeOne(one, 'asked')
          continue
        }
        // A document the two copies were brought together into is in neither of them, so
        // every place a copy is kept is now behind -- the one it came from included, since
        // what it holds is only one side of it.
        //
        // Written from here rather than left to the edit subscription in startCopies, which
        // would ordinarily carry out a document that changed and here cannot: taking this
        // one up happens while this place is being read, and a place being read is not
        // written, so the subscription's write is refused and nothing leaves this computer
        // until the next beat comes round. Asked rather than scheduled, because a merged
        // document sitting out Drive's few minutes is the other computer holding half an
        // afternoon for no reason.
        if (did === 'broughtTogether') await writeEvery('asked')
        break
      }
      return announce()
    },

    statuses,

    sayWorkArrived,

    subscribe(listen) {
      listeners.add(listen)
      return () => {
        listeners.delete(listen)
      }
    },

    subscribeTookUpWork(listen) {
      tookUpWorkListeners.add(listen)
      return () => {
        tookUpWorkListeners.delete(listen)
      }
    },
  }
}

// Watches the gradebook and the network and writes copies when they are due. Returns a
// function that stops watching and writes one last time, the way stopping autosave
// flushes.
export function startCopies(
  store: GradebookStore,
  copies: Copies,
  options: {
    setTimer?: (fn: () => void, ms: number) => unknown
    clearTimer?: (handle: unknown) => void
    // How often to come round and see what is due. One timer for every place rather than
    // one each, because what is due is decided per place anyway and a single beat is far
    // easier to reason about than several interleaved ones.
    everyMs?: number
    // How long a pause in typing has to be before what was typed is sent.
    quietMs?: number
  } = {},
): () => Promise<void> {
  const setTimer = options.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms))
  const clearTimer =
    options.clearTimer ??
    ((handle) => {
      globalThis.clearTimeout(handle as number)
    })
  const everyMs = options.everyMs ?? 30_000

  let timer: unknown
  let stopped = false

  // Repeating rather than armed by each edit. A copy that has been left behind by a
  // failure has to be tried again on its own, and re-arming on edits alone meant a
  // teacher who stopped typing left it behind for good.
  const beat = (): void => {
    if (stopped) return
    timer = setTimer(() => {
      // Written first, then asked. A place that is owed bytes should send them before
      // being asked whether it has moved on, and in the ordinary case where nothing has,
      // this leaves the beat doing exactly what it did before.
      void copies
        .writeAll('edited')
        .then(() => copies.pullAll('beat'))
        .finally(beat)
    }, everyMs)
  }

  // Armed by every edit and pushed back by the next, so it fires once the teacher pauses.
  // Separate from the beat, which is what catches a copy up when nobody is typing at all.
  let quietTimer: unknown
  const quietMs = options.quietMs ?? QUIET_AFTER_MS
  const armQuiet = (): void => {
    if (stopped) return
    if (quietTimer !== undefined) clearTimer(quietTimer)
    quietTimer = setTimer(() => {
      quietTimer = undefined
      // Armed again while anything is still waiting to go. A pause that lands while an
      // upload is on its way finds the place busy and sends nothing, and the edit made
      // during it would otherwise wait for the beat, up to half a minute, for no reason.
      void copies.writeAll('quiet').then((statuses) => {
        if (statuses.some((one) => one.kind === 'behind' && one.why === 'waiting')) armQuiet()
      })
    }, quietMs)
  }

  const unsubscribe = store.subscribe((state, previous) => {
    // A local file is written as soon as the gradebook changes, so an edit is worth
    // acting on immediately rather than at the next beat. A place that is not due yet is
    // left alone by writeAll, and is sent when the teacher pauses.
    if (state.gradebook !== previous.gradebook) {
      void copies.writeAll('edited')
      armQuiet()
    }
  })

  // The same two hooks the copy on this computer uses. Closing the lid on one computer is
  // what leaves the others current for the next one.
  // Both directions on both halves of the event, in the order that matters for each.
  //
  // Leaving is what leaves the other computers current, so the write goes first there;
  // coming back is the moment a teacher's eyes land on numbers that may have been changed
  // elsewhere, so the read goes first here. But each half wanted the other one too, and
  // doing only one was how the two directions came apart: a teacher who switched away for
  // a moment and came back had asked Drive for news and never sent a thing, and one who
  // left within a minute of the last upload sent nothing either way.
  //
  // Both are still paced by their own floors, so a dozen switches an hour is not a dozen
  // of anything: see closingGapMs and newsGapMs, which exist because a browser cannot tell
  // a teacher leaving for the afternoon from one glancing at their email.
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      void copies.writeAll('closing').then(() => copies.pullAll('returned'))
    } else void copies.pullAll('returned').then(() => copies.writeAll('closing'))
  }
  const onOnline = (): void => {
    void copies.writeAll('online').then(() => copies.pullAll('online'))
  }

  // The last event a discarded tab is given.
  //
  // visibilitychange above is what a teacher switching away raises, and on a desktop
  // browser the tab is still there afterwards to raise it again. On iOS a backgrounded tab
  // is often not: it is discarded, and pagehide is the only thing that fires. Without this
  // the working copy was written -- flushWhenThePageGoesAway listens for both -- and the
  // copies elsewhere were told nothing at all, so a teacher who marked on an iPad and
  // switched away left the other computers a day behind with no way to know it.
  //
  // Both listeners and not one, for the reason the two flush sites already register both:
  // which of them fires is the browser's business, writeAll is idempotent, and the floor
  // in closingGapMs is what stops a pair of events becoming a pair of uploads.
  const onPageHide = (): void => {
    // 'asked' rather than 'closing', which is the same reason the desktop close gives for
    // saying 'asked': this is the last event the page will ever get.
    //
    // 'closing' is held off by closingGapMs, a minute for Drive, so marking entered
    // within a minute of the last upload raised this handler, found the place not due,
    // and sent nothing -- and there is no next beat to catch it, because the page is
    // going. That is the gap the two copies then diverge across, and the notice a teacher
    // meets the next morning is the one that settles a divergence by whole documents.
    //
    // The floor is there so a dozen switches an hour are not a dozen uploads, and
    // visibilitychange above still carries that cost and still uses 'closing'. pagehide
    // does not: a page gets one.
    void copies.writeAll('asked')
  }

  document.addEventListener('visibilitychange', onVisibility)
  globalThis.addEventListener('pagehide', onPageHide)
  globalThis.addEventListener('online', onOnline)
  beat()

  return async () => {
    stopped = true
    unsubscribe()
    document.removeEventListener('visibilitychange', onVisibility)
    globalThis.removeEventListener('pagehide', onPageHide)
    globalThis.removeEventListener('online', onOnline)
    if (timer !== undefined) clearTimer(timer)
    if (quietTimer !== undefined) clearTimer(quietTimer)
    await copies.writeAll('closing')
  }
}
