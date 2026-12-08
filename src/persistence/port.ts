import type { ResultAsync } from 'neverthrow'

import type { Question, Side } from '@/domain/bring-together'
import type { Gradebook } from '@/domain/schema'

// The one door between the in-memory gradebook and anything durable. Adapters
// implement this for IndexedDB, a file, or (later) a desktop shell. Failures are
// values, never thrown.

export type PersistenceErrorKind =
  | 'unavailable' // storage cannot be opened at all
  | 'readFailed'
  | 'writeFailed'
  | 'invalid' // stored or imported data did not validate
  | 'newerVersion' // written by a newer app than this one
  | 'conflict' // the file and the copy on this device have both moved on
  // Somebody has written to the place since this computer last took up what was there, so
  // a write would go over the top of it. Not a conflict and deliberately not reported as
  // one: nothing here says the two copies disagree, only that this one has not looked yet.
  // Reading is what is wanted, and then almost always the two are brought together with
  // nothing to ask. Raising the choose-one-copy notice instead would put a question on the
  // screen and -- because a place waiting on the teacher is neither written nor asked again
  // -- leave the merge that would have settled it unable to run at all.
  | 'movedOn'
  // Two different gradebooks rather than two copies of one, which is never something to
  // settle by combining or by choosing the newer: one of them is a year of work that has
  // nothing to do with the other.
  | 'differentGradebook'
  // The place this gradebook is kept needs the network and there is none. Apart from
  // the others because it is ordinary and temporary rather than a failure: the work is
  // safe on this computer, the copy elsewhere is behind, and it catches up by itself.
  | 'offline'

export class PersistenceError extends Error {
  readonly kind: PersistenceErrorKind
  readonly details: readonly string[]

  constructor(kind: PersistenceErrorKind, message: string, details: readonly string[] = []) {
    super(message)
    this.name = 'PersistenceError'
    this.kind = kind
    this.details = details
  }
}

// Whether a problem is two copies disagreeing, which only the teacher can settle, rather
// than something that comes right on its own.
//
// Asked in three places -- whether to go on writing a place, whether to go on asking it,
// and whether to put the choice on the screen -- and all three have to agree, so the test
// is written once. A write that failed for want of room or a network is retried and must
// be; a write withheld because two copies disagree is withheld until somebody chooses.
// Confusing the two is expensive in both directions: reading the first as a disagreement
// would stop a copy being kept for ever, and reading the second as a failure settles the
// teacher's choice by overwriting one of the two answers while they are looking at it.
export function onlyTheTeacherCanSettle(problem: PersistenceError): boolean {
  return problem.kind === 'conflict' || problem.kind === 'differentGradebook'
}

// Whether what is in the place must be left exactly as it is until this is resolved.
//
// Almost the same question as the one above, and deliberately not the same answer. That
// one is about a choice a teacher has to make between two copies, and it decides what goes
// on the screen; this one is about whether the next write may go out, and the two part
// company over a copy written by a newer version of the app.
//
// That case has no choice in it. There are not two copies to weigh: there is one document
// this build cannot read and one it can, and the only thing that settles it is updating
// this computer. So it does not belong on the notice that offers a choice -- both buttons
// there would be wrong, one pushing an older document over a newer one and the other
// trying to take up a document that will not open. But it absolutely belongs here, because
// writing anyway is the one outcome no migration can undo.
//
// Left out of this, the beat went on writing to a place it had stopped being able to read.
// For a gradebook in Drive the revision check refuses that write. For a file on a disk
// there is nothing to refuse it: the adapters compare against the note taken by the last
// read, and the read that just failed is what took it, so the check passes and the newer
// document is replaced by the older one.
export function mustNotBeWrittenOver(problem: PersistenceError): boolean {
  return (
    onlyTheTeacherCanSettle(problem) ||
    problem.kind === 'newerVersion' ||
    problem.kind === 'invalid'
  )
}

// Whether the place a copy is kept has moved on since this computer last looked there.
//
// Worth asking separately from reading because asking is small and reading is not. A
// gradebook in Google Drive is megabytes; whether anything has been written to it is one
// short question about the file. So the app can afford to ask often and read only when
// the answer is yes.
export type SinceLastSeen =
  | { kind: 'unchanged' }
  // Somebody has written here since. Which of the two copies has moved on is not decided
  // here and cannot be: that is what the agreed copy is for, and finding out costs a real
  // read.
  | { kind: 'changed' }
  // Asked, and could not find out. Not the same as a place that cannot be asked at all,
  // which says so by having no answer to this question rather than by answering this way.
  // The reason comes with it because the caller has to decide whether asking again in a
  // minute is worth anything.
  | { kind: 'cannotSay'; why: PersistenceError }

// What is left after two copies were brought together as far as they go.
//
// The copy from the place comes with the questions, and it is what makes them answerable:
// a question about a mark that cannot say what the two marks are is not a question a
// teacher can settle. What is on this computer the interface already has; what is in the
// place it has no other way to see, and reading it again to find out would be a second
// download of a gradebook that has just been read.
//
// One object rather than two fields beside each other, so that "there is nothing to ask"
// is one absence rather than two that have to agree.
export type Differences = {
  readonly questions: readonly Question[]
  readonly asItIsThere: Gradebook
}

// How the copy in a place compares with the copy on this computer.
//
// Named by which side is the gradebook rather than by what to do about it, because the
// deciding and the doing are deliberately separate: see WhatIsThere.
export type WhatTheFileHolds =
  | { kind: 'nothing' }
  // Only this computer has one, so the place is waiting to be seeded from it.
  | { kind: 'onlyHere'; gradebook: Gradebook }
  | { kind: 'theSame'; gradebook: Gradebook }
  // Somebody wrote there and not here, so the copy there is the gradebook.
  | { kind: 'newerThere'; gradebook: Gradebook }
  // Both moved on, and the two added up to one document with nothing left to ask about.
  //
  // Its own case rather than newerThere, because this document is in neither place yet. It
  // is newer than the copy there and newer than the copy here, so the place is behind by
  // definition and the next save is what catches it up -- and until that write lands the
  // two have not agreed on anything.
  | { kind: 'broughtTogether'; gradebook: Gradebook }
  // Both moved on, most of it added up, and what is left genuinely needs the teacher.
  //
  // An answer rather than a failure, which is the whole of why it is here: every
  // difference the app could settle has been settled, and these are the ones it will not
  // decide on somebody's behalf. Reported as an error, the teacher got the choice between
  // two whole years of work and everything the merge had worked out was thrown away.
  //
  // The problem comes with it because that is what a place still says for itself -- the
  // copy is stuck until this is answered, which is exactly what a needsYou status means --
  // and carrying it here saves every caller from having to invent the words for it.
  | { kind: 'needsTheTeacher'; differences: Differences; problem: PersistenceError }
  // Written here and not there, so the place is behind and the next save catches it up.
  | { kind: 'newerHere'; gradebook: Gradebook }

export type WhatIsThere = {
  readonly holds: WhatTheFileHolds
  // Carries it out -- writing the copy here, recording what the two now agree on, seeding
  // the place -- whichever the comparison called for.
  //
  // Separate from the comparison so that not calling it leaves no trace. An app that
  // reads a place every minute has to be able to change its mind about a badly timed
  // answer, and it can only do that if finding out was free.
  take: () => ResultAsync<Gradebook | null, PersistenceError>
  // For incoming documents committed by the coordinator: record agreement/acceptance
  // without writing the local document a second time. Only available for replacements.
  acknowledgeAfterLocalCommit?: () => ResultAsync<void, PersistenceError>
}

export type GradebookRepository = {
  // null when nothing has been saved yet.
  load(): ResultAsync<Gradebook | null, PersistenceError>
  save(gradebook: Gradebook): ResultAsync<void, PersistenceError>
  clear(): ResultAsync<void, PersistenceError>
  // What this place holds and how it compares with the copy here, worked out without
  // writing anything. Optional for the same reason the check below is: the copy on this
  // computer has no second copy to be compared with.
  //
  // The answers are how a difference the teacher has settled is carried back in. Asking
  // again is the whole mechanism: nothing is kept half-applied anywhere, so each answer
  // re-runs the comparison against the two copies as they are now -- which is what lets a
  // teacher go on marking while they decide, and what makes a question they settled by
  // hand in the meantime simply disappear rather than be applied twice.
  whatIsThere?: (answers?: ReadonlyMap<string, Side>) => ResultAsync<WhatIsThere, PersistenceError>
  // Optional because only some places can answer. Google Drive can, from one small
  // request about the file and the revision this computer wrote down; a file on a disk
  // can, from the time it was last changed. This browser's own storage has nothing to be
  // asked about, and a caller with nothing to ask simply does not ask -- which is the
  // honest answer and not a reason to guess.
  changedSinceLastSeen?: () => Promise<SinceLastSeen>
}

export function toPersistenceError(kind: PersistenceErrorKind, fallback: string) {
  return (cause: unknown): PersistenceError => {
    if (cause instanceof PersistenceError) return cause
    const message = cause instanceof Error ? cause.message : fallback
    return new PersistenceError(kind, message)
  }
}
