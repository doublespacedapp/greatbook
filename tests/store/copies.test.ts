import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'

import type { Question } from '@/domain/bring-together'
import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import {
  type GradebookRepository,
  type SinceLastSeen,
  type WhatTheFileHolds,
  PersistenceError,
  createMemoryRepository,
} from '@/persistence'
import {
  ASK_EVERY_HALF_MINUTE,
  ASK_WHENEVER_WE_LOOK,
  AS_SOON_AS_IT_CHANGES,
  WITHIN_SECONDS,
  createCopies,
  createEarlierCopiesStore,
  createGradebookStore,
  isCheckDue,
  isCopyDue,
  startCopies,
} from '@/store'
import { memoryHistory } from './memory-history'

const at = (iso: string) => instant(iso)

// A place that records what it was asked to write, and can be told to refuse.
function fakePlace() {
  const writes: number[] = []
  const state = {
    refuseWith: undefined as PersistenceError | undefined,
    // A repository is meant to answer with a Result rather than throw. This is for
    // testing what happens when one does it anyway.
    throwWith: undefined as Error | undefined,
  }
  const repository: GradebookRepository = {
    load: () => okAsync(null),
    clear: () => okAsync(undefined),
    save: () => {
      const thrown = state.throwWith
      if (thrown !== undefined) throw thrown
      const refusal = state.refuseWith
      if (refusal !== undefined) return errAsync(refusal)
      writes.push(writes.length)
      return okAsync(undefined)
    },
  }
  return { repository, writes, state }
}

function withGradebook() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  return gradebook
}

// A place that can also be asked whether it has moved on, and can be told what it would
// say and what it holds. Separate from fakePlace above because most of these tests are
// about writing and have nothing to ask.
function fakeCheckablePlace(holds: Gradebook) {
  const counted = { asks: 0, looks: 0, takes: 0, writes: 0 }
  const state = {
    answer: { kind: 'unchanged' } as SinceLastSeen,
    holds: { kind: 'newerThere', gradebook: holds } as WhatTheFileHolds,
    // Set to make the comparison itself refuse, the way two copies that both moved do.
    lookFailsWith: undefined as PersistenceError | undefined,
    // Set to keep a read in flight, so a test can do something else while it hangs.
    holdLook: false,
    // Set to make the write refuse, the way a full disk does.
    saveFailsWith: undefined as PersistenceError | undefined,
    // Run while take() is writing, the way a teacher can type during it.
    duringTake: undefined as (() => void) | undefined,
    lastSaved: undefined as Gradebook | undefined,
  }
  let release: (() => void) | undefined
  const repository: GradebookRepository = {
    load: () => okAsync(null),
    clear: () => okAsync(undefined),
    save: (gradebook) => {
      counted.writes += 1
      const refusal = state.saveFailsWith
      if (refusal !== undefined) return errAsync(refusal)
      state.lastSaved = gradebook
      return okAsync(undefined)
    },
    changedSinceLastSeen: () => {
      counted.asks += 1
      return Promise.resolve(state.answer)
    },
    whatIsThere: () => {
      counted.looks += 1
      const refusal = state.lookFailsWith
      if (refusal !== undefined) return errAsync(refusal)
      const held = state.holds
      const wait = state.holdLook
        ? new Promise<void>((resolve) => {
            release = resolve
          })
        : Promise.resolve()
      return ResultAsync.fromSafePromise(
        wait.then(() => ({
          holds: held,
          take: () => {
            counted.takes += 1
            state.duringTake?.()
            // Nothing to take up where the place holds nothing, and nothing to take up
            // where what is left needs the teacher: neither is a document.
            return okAsync(
              held.kind === 'nothing' || held.kind === 'needsTheTeacher' ? null : held.gradebook,
            )
          },
        })),
      )
    },
  }
  return {
    repository,
    counted,
    state,
    releaseLook: () => {
      release?.()
    },
  }
}

// The same gradebook with one mark changed, which is what the other computer's afternoon
// looks like from here.
function withStudentNamed(first: string): Gradebook {
  const gb = structuredClone(buildElementaryGradebook())
  const student = Object.values(gb.students)[0]
  if (student === undefined) throw new Error('fixture changed')
  student.firstName = first
  return gb
}

describe('when a copy is due', () => {
  it('goes at once for a file on this computer, and at most every half minute to Drive', () => {
    const written = at('2026-10-16T12:00:00.000Z')
    const tenSecondsLater = at('2026-10-16T12:00:10.000Z')
    const halfAMinuteLater = at('2026-10-16T12:00:30.000Z')

    expect(isCopyDue('edited', AS_SOON_AS_IT_CHANGES, written, undefined, tenSecondsLater)).toBe(
      true,
    )
    expect(isCopyDue('edited', WITHIN_SECONDS, written, undefined, tenSecondsLater)).toBe(false)
    expect(isCopyDue('edited', WITHIN_SECONDS, written, undefined, halfAMinuteLater)).toBe(true)
  })

  it('goes to Drive a few seconds after the teacher pauses, not minutes later', () => {
    // Three minutes between uploads was how a teacher closing the app after their last
    // mark left Drive behind. A pause is when a burst of marking is over.
    const written = at('2026-10-16T12:00:00.000Z')

    expect(
      isCopyDue('quiet', WITHIN_SECONDS, written, undefined, at('2026-10-16T12:00:02.000Z')),
    ).toBe(false)
    expect(
      isCopyDue('quiet', WITHIN_SECONDS, written, undefined, at('2026-10-16T12:00:06.000Z')),
    ).toBe(true)
  })

  it('goes when the teacher asks, whatever the wait would have been', () => {
    const justNow = at('2026-10-16T12:00:00.000Z')
    const aMomentLater = at('2026-10-16T12:00:01.000Z')

    expect(isCopyDue('asked', WITHIN_SECONDS, justNow, justNow, aMomentLater)).toBe(true)
  })

  it('goes when the teacher switches away, because an unchanged gradebook sends nothing', () => {
    // The floor this used to have was there so a teacher moving between this and their
    // email did not send megabytes each time. Nothing is sent now unless something
    // changed, so there is nothing left for a floor to save.
    const justWritten = at('2026-10-16T12:00:00.000Z')
    expect(
      isCopyDue('closing', WITHIN_SECONDS, justWritten, undefined, at('2026-10-16T12:00:01.000Z')),
    ).toBe(true)
  })

  it('always writes a file on this computer when the teacher leaves, because it is free', () => {
    const justWritten = at('2026-10-16T12:00:00.000Z')
    expect(
      isCopyDue(
        'closing',
        AS_SOON_AS_IT_CHANGES,
        justWritten,
        undefined,
        at('2026-10-16T12:00:01.000Z'),
      ),
    ).toBe(true)
  })

  it('holds off for half a minute after one failure, and longer after each one in a row', () => {
    const failed = at('2026-10-16T12:00:00.000Z')
    const due = (seconds: number, inARow: number) =>
      isCopyDue(
        'edited',
        WITHIN_SECONDS,
        undefined,
        failed,
        instant(new Date(Date.parse(failed) + seconds * 1000).toISOString()),
        inARow,
      )

    expect(due(20, 1)).toBe(false)
    expect(due(31, 1)).toBe(true)
    expect(due(31, 2)).toBe(false)
    expect(due(61, 2)).toBe(true)
    // Never longer than five minutes, however many in a row.
    expect(due(299, 20)).toBe(false)
    expect(due(301, 20)).toBe(true)
  })

  it('goes when the network comes back, without waiting out the gap', () => {
    const written = at('2026-10-16T12:00:00.000Z')
    expect(
      isCopyDue('online', WITHIN_SECONDS, written, undefined, at('2026-10-16T12:00:10.000Z')),
    ).toBe(true)
  })
})

describe('keeping copies of the gradebook', () => {
  it('writes every place that is being kept', async () => {
    const gradebook = withGradebook()
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    const file = fakePlace()
    const drive = fakePlace()
    copies.keep('deviceFile', file.repository)
    copies.keep('drive', drive.repository)

    await copies.writeAll('asked')

    expect(file.writes).toHaveLength(1)
    expect(drive.writes).toHaveLength(1)
    expect(
      copies
        .statuses()
        .map((s) => s.where)
        .sort(),
    ).toEqual(['deviceFile', 'drive'])
    expect(copies.statuses().every((s) => s.kind === 'upToDate')).toBe(true)
  })

  it('stops writing a place the teacher turned off, and stops reporting it', async () => {
    const gradebook = withGradebook()
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    const drive = fakePlace()
    copies.keep('drive', drive.repository)
    await copies.writeAll('asked')

    copies.keep('drive', undefined)
    await copies.writeAll('asked')

    expect(drive.writes).toHaveLength(1)
    expect(copies.statuses()).toEqual([])
  })

  it('says a place is only behind when there is no network, not that it failed', async () => {
    // The teacher is told nothing to act on, because there is nothing: the work is on
    // this computer and the copy catches up by itself.
    const gradebook = withGradebook()
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    const drive = fakePlace()
    drive.state.refuseWith = new PersistenceError('offline', 'no network')
    copies.keep('drive', drive.repository)

    await copies.writeAll('asked')

    expect(copies.statuses()[0]).toMatchObject({ where: 'drive', kind: 'behind', why: 'offline' })
  })

  it('asks the teacher for something only when the place will not fix itself', async () => {
    const gradebook = withGradebook()
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    const drive = fakePlace()
    drive.state.refuseWith = new PersistenceError('unavailable', 'sign in again')
    copies.keep('drive', drive.repository)

    await copies.writeAll('asked')

    const status = copies.statuses()[0]
    expect(status?.kind).toBe('needsYou')
  })

  it('writes nothing when there is no gradebook yet', async () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    const file = fakePlace()
    copies.keep('deviceFile', file.repository)

    await copies.writeAll('asked')
    expect(file.writes).toHaveLength(0)
  })

  it('comes round again on its own, so a place left behind by a failure catches up', async () => {
    // Armed by each edit alone, a teacher who stopped typing after a failure left the
    // copy behind for good.
    const gradebook = withGradebook()
    let minute = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:${String(minute).padStart(2, '0')}:00.000Z`),
    })
    const drive = fakePlace()
    drive.state.refuseWith = new PersistenceError('offline', 'no network')
    copies.keep('drive', drive.repository)

    const beats: (() => void)[] = []
    const stop = startCopies(gradebook, copies, {
      setTimer: (fn) => {
        beats.push(fn)
        return beats.length
      },
      clearTimer: () => undefined,
    })

    await copies.writeAll('edited')
    expect(drive.writes).toHaveLength(0)

    // Six minutes on, past the wait after a failure, with nobody having typed anything.
    minute = 6
    drive.state.refuseWith = undefined
    beats.at(-1)?.()
    await Promise.resolve()
    await Promise.resolve()

    expect(drive.writes.length).toBeGreaterThan(0)
    await stop()
  })
})

describe('a copy whose repository breaks its promise', () => {
  it('says what went wrong rather than saying "saving shortly" for ever', async () => {
    // Every repository is meant to answer with a Result. One that throws instead used to
    // leave the copy at the state it was created in, which the interface reads as
    // "Saving shortly" -- so a copy that could not be written looked like one that was
    // about to be, indefinitely, and nothing anywhere said otherwise.
    const gradebook = withGradebook()
    const file = fakePlace()
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', file.repository)
    file.state.throwWith = new Error('the folder is not there any more')

    await copies.writeAll('edited')

    const status = copies.statuses().find((one) => one.where === 'deviceFile')
    expect(status?.kind).toBe('needsYou')
    expect(status?.kind === 'needsYou' && status.problem.message).toContain('not there any more')
  })

  it('does not let one broken copy stop the others', async () => {
    // writeAll walks the places in turn, so a throw used to end the loop: a gradebook
    // kept both in a file and in Drive could have the file silently stop being written
    // because the Drive copy threw first.
    const gradebook = withGradebook()
    const broken = fakePlace()
    const fine = fakePlace()
    const copies = createCopies({ gradebook })
    copies.keep('drive', broken.repository)
    copies.keep('deviceFile', fine.repository)
    broken.state.throwWith = new Error('no')

    await copies.writeAll('asked')

    expect(fine.writes).toHaveLength(1)
  })

  it('recovers on the next write, the way a refusal does', async () => {
    const gradebook = withGradebook()
    const file = fakePlace()
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', file.repository)
    file.state.throwWith = new Error('no')
    await copies.writeAll('asked')

    file.state.throwWith = undefined
    await copies.writeAll('asked')

    expect(copies.statuses().find((one) => one.where === 'deviceFile')?.kind).toBe('upToDate')
    expect(file.writes).toHaveLength(1)
  })
})

describe('when a check is due', () => {
  it('asks Drive every half minute, and never waits for a file on this computer', () => {
    const asked = at('2026-10-16T12:00:00.000Z')
    const tenSecondsLater = at('2026-10-16T12:00:10.000Z')

    expect(isCheckDue('beat', ASK_EVERY_HALF_MINUTE, asked, undefined, tenSecondsLater)).toBe(false)
    expect(isCheckDue('beat', ASK_WHENEVER_WE_LOOK, asked, undefined, tenSecondsLater)).toBe(true)
  })

  it('asks on the beat once the half minute has passed', () => {
    const asked = at('2026-10-16T12:00:00.000Z')
    expect(
      isCheckDue('beat', ASK_EVERY_HALF_MINUTE, asked, undefined, at('2026-10-16T12:00:30.000Z')),
    ).toBe(true)
  })

  it('holds off on the beat after a check that could not be answered', () => {
    const failed = at('2026-10-16T12:00:00.000Z')

    expect(
      isCheckDue('beat', ASK_EVERY_HALF_MINUTE, undefined, failed, at('2026-10-16T12:00:20.000Z')),
    ).toBe(false)
    expect(
      isCheckDue('beat', ASK_EVERY_HALF_MINUTE, undefined, failed, at('2026-10-16T12:00:31.000Z')),
    ).toBe(true)
  })

  it('asks when the network comes back, even though being offline is what made it fail', () => {
    // The one place this rule differs from isCopyDue, and the reason for the difference.
    // Being offline makes every beat's check fail, so a wait-after-failure tested first
    // would still be up at the moment there is finally something to find out.
    const failed = at('2026-10-16T12:00:00.000Z')
    const aMomentLater = at('2026-10-16T12:00:11.000Z')

    expect(isCheckDue('online', ASK_EVERY_HALF_MINUTE, undefined, failed, aMomentLater)).toBe(true)
    expect(isCheckDue('returned', ASK_EVERY_HALF_MINUTE, undefined, failed, aMomentLater)).toBe(
      true,
    )
  })

  it('does not ask twice for a teacher glancing at their email and back', () => {
    const asked = at('2026-10-16T12:00:00.000Z')
    const momentsLater = at('2026-10-16T12:00:05.000Z')
    const pastTheFloor = at('2026-10-16T12:00:11.000Z')

    expect(isCheckDue('returned', ASK_EVERY_HALF_MINUTE, asked, undefined, momentsLater)).toBe(
      false,
    )
    expect(isCheckDue('returned', ASK_EVERY_HALF_MINUTE, asked, undefined, pastTheFloor)).toBe(true)
  })
})

describe('finding out that another computer has written', () => {
  it('does not compare or adopt remote work when the local save fails', async () => {
    const repository = createMemoryRepository()
    repository.save = () => errAsync(new PersistenceError('writeFailed', 'Disk full'))
    const gradebook = createGradebookStore({ repository })
    const local = buildElementaryGradebook()
    gradebook.getState().replace(local)
    const drive = fakeCheckablePlace(withStudentNamed('Remote'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    await copies.pullAll('returned')
    expect(drive.counted.looks).toBe(0)
    expect(drive.counted.takes).toBe(0)
    expect(gradebook.getState().gradebook).toBe(local)
    expect(gradebook.getState().saveStatus.kind).toBe('failed')
  })
  it('asks without reading, so a copy nobody touched costs one small question', async () => {
    // The whole reason this can happen every minute. A gradebook is megabytes.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    expect(drive.counted.asks).toBe(1)
    expect(drive.counted.looks).toBe(0)
    expect(drive.counted.takes).toBe(0)
  })

  it('reads and takes up the work when the answer is yes', async () => {
    const gradebook = withGradebook()
    const theirs = withStudentNamed('Ana')
    const drive = fakeCheckablePlace(theirs)
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    expect(drive.counted.looks).toBe(1)
    expect(drive.counted.takes).toBe(1)
    expect(gradebook.getState().gradebook).toEqual(theirs)
  })

  it('never asks a place that cannot be asked', async () => {
    // A copy in this browser's own storage has no second copy to have moved on, and
    // reading one on a guess would spend a teacher's network finding out nothing.
    const gradebook = withGradebook()
    const plain = fakePlace()
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', plain.repository)

    await copies.pullAll('beat')

    expect(plain.writes).toHaveLength(0)
  })

  it('says nothing at all when the check could not be answered', async () => {
    // Offline, signed out, Google not answering. The copy is where it was and the work is
    // on this computer, so there is nothing for a teacher to act on.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = {
      kind: 'cannotSay',
      why: new PersistenceError('offline', 'no network'),
    }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const before = copies.statuses()

    await copies.pullAll('beat')

    expect(drive.counted.looks).toBe(0)
    expect(copies.statuses()).toEqual(before)
  })

  it('raises a disagreement early rather than waiting for the next write to find it', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.lookFailsWith = new PersistenceError('conflict', 'both changed')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    const said = copies.statuses().find((one) => one.where === 'drive')
    expect(said?.kind).toBe('needsYou')
    expect(said?.kind === 'needsYou' && said.problem.kind).toBe('conflict')
  })

  it('does not write over the copy the teacher is still deciding about', async () => {
    // The disagreement is on screen, so the next beat must not settle it by itself. Asking
    // the place what it held read it, and reading a file in Drive marks its revision as
    // seen, so nothing down in the repository would refuse this write any more: this is
    // the only thing standing between a teacher's choice and the other computer's
    // afternoon being replaced by this one's three minutes later.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.lookFailsWith = new PersistenceError('conflict', 'both changed')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')
    await copies.writeAll('edited')

    expect(drive.counted.writes).toBe(0)
    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).toBe('needsYou')
  })

  it('keeps quiet about a read that failed for any other reason', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.lookFailsWith = new PersistenceError('offline', 'no network')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).not.toBe('needsYou')
  })

  it('stops asking a place that is waiting on the teacher', async () => {
    // Nothing this can find out settles a sign-in or a choice between two copies, and
    // asking every minute would be a request an hour for something only they can do. It
    // is also what keeps the document from changing under a teacher who is deciding.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.lookFailsWith = new PersistenceError('conflict', 'both changed')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')
    const asksWhenStuck = drive.counted.asks

    await copies.pullAll('returned')
    await copies.pullAll('online')

    expect(drive.counted.asks).toBe(asksWhenStuck)
  })
})

describe('while the teacher is in the middle of something', () => {
  it('does not so much as ask, let alone take anything up', async () => {
    // A mark half typed into a cell, a panel half filled in. Taking up another computer's
    // copy underneath either of those is how a mark lands on the wrong child.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    let busy = true
    const copies = createCopies({ gradebook, busy: () => busy })
    copies.keep('drive', drive.repository)
    const wasHere = gradebook.getState().gradebook

    await copies.pullAll('returned')

    expect(drive.counted.asks).toBe(0)
    expect(gradebook.getState().gradebook).toBe(wasHere)

    // And the moment they are done, the next trigger finds what was waiting. Nothing was
    // read while they were busy, so nothing was recorded and nothing was missed.
    busy = false
    await copies.pullAll('returned')

    expect(drive.counted.takes).toBe(1)
  })

  it('goes on writing copies, because sending work out interrupts nobody', async () => {
    const gradebook = withGradebook()
    const file = fakePlace()
    const copies = createCopies({ gradebook, busy: () => true })
    copies.keep('deviceFile', file.repository)

    await copies.writeAll('asked')

    expect(file.writes).toHaveLength(1)
  })
})

describe('a copy that turns out to hold the same gradebook', () => {
  it('rechecks a conflict and clears it only after exact agreement', async () => {
    const gradebook = withGradebook()
    const current = gradebook.getState().gradebook
    if (current === null) throw new Error('missing gradebook')
    const file = fakeCheckablePlace(current)
    file.state.answer = { kind: 'changed' }
    file.state.lookFailsWith = new PersistenceError('conflict', 'both changed')
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', file.repository)
    await copies.pullAll('beat')
    expect(copies.statuses()[0]?.kind).toBe('needsYou')
    file.state.lookFailsWith = undefined
    file.state.answer = { kind: 'unchanged' }
    file.state.holds = { kind: 'theSame', gradebook: current }
    await copies.pullAll('returned')
    expect(copies.statuses()[0]?.kind).toBe('upToDate')
    expect(file.counted.writes).toBe(0)
    expect(gradebook.getState().gradebook).toBe(current)
  })

  it('never picks a side when a conflicted copy still differs', async () => {
    const gradebook = withGradebook()
    const file = fakeCheckablePlace(withStudentNamed('Remote'))
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', file.repository, undefined, {
      kind: 'needsYou',
      problem: new PersistenceError('conflict', 'both changed'),
    })
    await copies.pullAll('returned')
    await copies.writeAll('asked')
    expect(copies.statuses()[0]?.kind).toBe('needsYou')
    expect(file.counted.takes).toBe(0)
    expect(file.counted.writes).toBe(0)
  })

  it('is marked as seen and not taken up, so nothing is emptied and nothing is sent back', async () => {
    // A pull that changed nothing must cost nothing on screen. Taking up an identical
    // gradebook would empty the teacher's undo history, throw away every cached selector,
    // and send the bytes straight back where they came from. But it must be marked: a
    // revision this computer never marks is one every later write is refused against.
    const gradebook = withGradebook()
    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'Edited'
    })
    const same = structuredClone(gradebook.getState().gradebook)
    if (same === null) throw new Error('no gradebook')

    const drive = fakeCheckablePlace(same)
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    const wasHere = gradebook.getState().gradebook
    const stepsBefore = gradebook.getState().history.past.length

    await copies.pullAll('beat')

    expect(drive.counted.takes).toBe(1)
    expect(drive.counted.writes).toBe(0)
    expect(gradebook.getState().gradebook).toBe(wasHere)
    expect(gradebook.getState().history.past).toHaveLength(stepsBefore)
    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).toBe('upToDate')
  })

  it('is marked and then written when this computer is the one that moved on', async () => {
    // This used to be left to the next write, which could never happen: the place had a
    // revision nobody here had marked, so the write was refused, the refusal sent the app
    // back to read, and the read marked nothing. The teacher's marks never left.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'newerHere', gradebook: withStudentNamed('Ana') }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(drive.counted.takes).toBe(1)
    expect(drive.counted.writes).toBe(1)
    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).toBe('upToDate')
  })

  it('is marked when the two already agree, and not written', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'theSame', gradebook: withStudentNamed('Ana') }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')
    await copies.writeAll('edited')

    expect(drive.counted.takes).toBe(1)
    expect(drive.counted.writes).toBe(0)
  })

  it('is not marked when the teacher typed while it was being worked out', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'theSame', gradebook: buildElementaryGradebook() }
    drive.state.holdLook = true
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    const pulling = copies.pullAll('beat')
    await vi.waitFor(() => {
      expect(drive.counted.looks).toBe(1)
    })
    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'Typed'
    })
    drive.releaseLook()
    await pulling

    expect(drive.counted.takes).toBe(0)
  })
})

describe('taking up work from another computer', () => {
  it('adopts remote work after a real folder recovery checkpoint without generating a local edit', async () => {
    const gradebook = withGradebook()
    const before = gradebook.getState().gradebook
    const history = memoryHistory({ shownAs: '/Recovery' })
    const backups = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: memoryHistory(),
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(history),
        choose: () => Promise.resolve(history),
        forget: () => Promise.resolve(),
      },
    })
    await backups.getState().start()
    const remote = withStudentNamed('Remote')
    const file = fakeCheckablePlace(remote)
    file.state.answer = { kind: 'changed' }
    const copies = createCopies({
      gradebook,
      keepACopyFirst: () => backups.getState().keepBeforeReplacing(),
    })
    copies.keep('drive', file.repository)
    await copies.pullAll('returned')
    expect(file.counted.takes).toBe(1)
    expect(gradebook.getState().gradebook).toBe(remote)
    expect(history.files.size).toBe(1)
    expect(JSON.parse([...history.files.values()][0] ?? 'null')).toEqual(before)
    expect(file.counted.writes).toBe(0)
  })

  it('leaves the gradebook saved rather than dirty, so it is not sent straight back', async () => {
    // The whole of why two computers cannot chase each other round for ever. Said to be
    // dirty, autosave would flush the bytes just fetched, the other computer would see a
    // change, and come and fetch them in turn.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
    expect(gradebook.getState().lastSavedAt).toBeDefined()
  })

  it('locks edits during adoption and accepts new edits after the commit', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    drive.state.duringTake = () => {
      expect(gradebook.getState().replacementPending).toBe(true)
      expect(() => {
        gradebook.getState().commit((gb) => {
          const second = Object.values(gb.students)[1]
          if (second !== undefined) second.lastName = 'Typed'
        })
      }).toThrow(PersistenceError)
    }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
    expect(drive.counted.writes).toBe(0)
    gradebook.getState().commit((gb) => {
      const second = Object.values(gb.students)[1]
      if (second !== undefined) second.lastName = 'Typed'
    })

    const [first, second] = Object.values(gradebook.getState().gradebook?.students ?? {})
    expect(first?.firstName).toBe('Ana')
    expect(second?.lastName).toBe('Typed')
    expect(gradebook.getState().saveStatus.kind).toBe('dirty')
    await copies.writeAll('asked')
    const [sentFirst, sentSecond] = Object.values(drive.state.lastSaved?.students ?? {})
    expect(sentFirst?.firstName).toBe('Ana')
    expect(sentSecond?.lastName).toBe('Typed')
  })

  it('does not write back to the place it came from', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')
    await copies.writeAll('edited')

    expect(drive.counted.writes).toBe(0)
  })

  it('says so once, so the numbers do not change for no visible reason', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    let said = 0
    const stop = copies.subscribeTookUpWork(() => {
      said += 1
    })

    await copies.pullAll('returned')
    expect(said).toBe(1)

    // And not again when there is nothing new to take up.
    drive.state.answer = { kind: 'unchanged' }
    await copies.pullAll('returned')
    expect(said).toBe(1)

    stop()
  })

  it('says nothing when the copy turned out to hold the same gradebook', async () => {
    const gradebook = withGradebook()
    const same = structuredClone(gradebook.getState().gradebook)
    if (same === null) throw new Error('no gradebook')
    const drive = fakeCheckablePlace(same)
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    let said = 0
    copies.subscribeTookUpWork(() => {
      said += 1
    })

    await copies.pullAll('returned')

    expect(said).toBe(0)
  })

  it('says the copy there is up to date, rather than dropping back to saving shortly', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).toBe('upToDate')
  })

  it('writes the copy on this computer out first, so a mark typed a moment ago is not lost', async () => {
    // What the comparison measures is the copy on this computer, and autosave is half a
    // second behind the keystroke. Without the flush, a mark typed a moment ago is not in
    // the copy being compared, the other side looks like the only one that moved, and the
    // mark is quietly replaced.
    const shadow = createMemoryRepository()
    const gradebook = createGradebookStore({ repository: shadow })
    gradebook.getState().replace(buildElementaryGradebook())
    await gradebook.getState().flush()

    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'JustTyped'
    })
    expect(gradebook.getState().saveStatus.kind).toBe('dirty')

    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('returned')

    const onDevice = (await shadow.load())._unsafeUnwrap()
    const names = Object.values(onDevice?.students ?? {}).map((s) => s.firstName)
    expect(names).toContain('JustTyped')
  })

  it('stops holding off a write once work has arrived and been taken up', async () => {
    // A write that failed holds the next one off for a while, so that one bad afternoon
    // does not become a request a second for the rest of the day. Taking up work from
    // somewhere else is the moment that stops being the right answer: the document on
    // screen is not the one that failed to be written, the place plainly answers, and what
    // is owed to it now is this computer's copy of what just arrived. Left uncleared, the
    // failure went on holding the write off against a place that was working.
    const gradebook = withGradebook()
    const newer = withStudentNamed('Ada')
    const file = fakeCheckablePlace(newer)
    const copies = createCopies({ gradebook, clock: () => at('2026-10-16T12:00:00.000Z') })
    copies.keep('deviceFile', file.repository)

    // Offline rather than a failure the teacher has to settle, because a place waiting on
    // the teacher is never asked what it holds and the pull below would not happen at all.
    file.state.saveFailsWith = new PersistenceError('offline', 'no network')
    await copies.writeAll('edited')
    expect(file.counted.writes).toBe(1)

    file.state.saveFailsWith = undefined
    file.state.answer = { kind: 'changed' }
    await copies.pullAll('beat')
    // What arrived is what the place holds, so there is nothing to send until the teacher
    // changes something -- and then it goes, with no failure left holding it off.
    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'Afterwards'
    })
    await copies.writeAll('edited')

    expect(file.counted.writes).toBe(2)
  })
})

describe('asking and writing do not tread on each other', () => {
  it('discards a conflict computed before a newer local edit', async () => {
    const gradebook = withGradebook()
    const file = fakeCheckablePlace(withStudentNamed('Remote'))
    file.state.answer = { kind: 'changed' }
    let finish: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      finish = resolve
    })
    const compare = vi.fn(() =>
      ResultAsync.fromSafePromise(held).andThen(() =>
        errAsync(new PersistenceError('conflict', 'Outdated comparison')),
      ),
    )
    file.repository.whatIsThere = compare
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', file.repository)
    const pulling = copies.pullAll('returned')
    await vi.waitFor(() => {
      expect(compare).toHaveBeenCalledOnce()
    })
    gradebook.getState().rename('Edited during comparison')
    finish()
    await pulling
    expect(copies.statuses()[0]?.kind).toBe('behind')
    expect(gradebook.getState().gradebook?.meta.name).toBe('Edited during comparison')
    expect(file.counted.writes).toBe(0)
  })

  it('drains an active upload and then writes the latest document', async () => {
    const gradebook = withGradebook()
    const written: Gradebook[] = []
    let finish: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      finish = resolve
    })
    const repository = createMemoryRepository()
    repository.save = (document) => {
      written.push(document)
      return ResultAsync.fromSafePromise(written.length === 1 ? held : Promise.resolve())
    }
    const copies = createCopies({ gradebook })
    copies.keep('deviceFile', repository)
    const uploading = copies.writeAll('edited')
    gradebook.getState().rename('Latest revision')
    const latest = gradebook.getState().gradebook
    let drained = false
    const draining = copies.writeAll('asked').then(() => {
      drained = true
    })
    await Promise.resolve()
    expect(drained).toBe(false)
    expect(written).toHaveLength(1)
    finish()
    await Promise.all([uploading, draining])
    expect(written).toHaveLength(2)
    expect(written[1]).toBe(latest)
    expect(copies.statuses()[0]?.kind).toBe('upToDate')
  })
  it('does not write a place while it is being read', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    drive.state.holdLook = true
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    const pulling = copies.pullAll('returned')
    await vi.waitFor(() => {
      expect(drive.counted.looks).toBe(1)
    })

    const draining = copies.writeAll('asked')
    expect(drive.counted.writes).toBe(0)

    drive.state.holdLook = false
    drive.releaseLook()
    await pulling
    await draining
  })

  it('does not take up a document judged against a gradebook the teacher has moved on from', async () => {
    // The window this closes. The flush before the comparison puts the latest marking
    // into the copy being compared, and was written for exactly that -- but the
    // comparison is only worked out there, and carried out later. On Drive the gap is a
    // download, a parse of both documents and a copy written to disk, and a teacher
    // typing across it had what they typed judged as not existing, written over in
    // storage, and then wiped from the store by adopt, which marks the result saved so
    // autosave never carries it out and empties the history so undo cannot reach it.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ana'))
    drive.state.answer = { kind: 'changed' }
    drive.state.holdLook = true
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    const pulling = copies.pullAll('beat')
    await vi.waitFor(() => {
      expect(drive.counted.looks).toBe(1)
    })

    // Mid-flight, which is when a teacher is marking: the app went and looked on its own
    // and nothing on screen said so.
    gradebook.getState().rename('Room 14 marked while Drive was answering')

    drive.state.holdLook = false
    drive.releaseLook()
    await pulling

    // What was typed is still here, still the document, and still on its way out.
    expect(gradebook.getState().gradebook?.meta.name).toBe(
      'Room 14 marked while Drive was answering',
    )
    expect(gradebook.getState().saveStatus.kind).not.toBe('saved')
    // And the other computer's copy is untouched, so the next beat brings the two
    // together against what is really here now.
    expect(drive.counted.writes).toBe(0)
  })
})

describe('the app going and looking on its own', () => {
  function watching(
    gradebook: ReturnType<typeof withGradebook>,
    copies: ReturnType<typeof createCopies>,
  ) {
    const beats: (() => void)[] = []
    const stop = startCopies(gradebook, copies, {
      setTimer: (fn) => {
        beats.push(fn)
        return beats.length
      },
      clearTimer: () => undefined,
    })
    return { beats, stop }
  }

  const settle = async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve()
  }

  const visibility = (value: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }

  // The beat writes first and then asks, and the two now share what they learn.
  //
  // A write that went through establishes what the place holds better than any question
  // could -- this computer just put it there, and for Drive the revision check would have
  // refused the write if anybody else had. So the ask straight after an upload is skipped,
  // and the beats in between still do it. Before that, every upload was followed within
  // thirty seconds by a request over a school's network asking Google whether the revision
  // this computer had created a moment ago had changed.
  it('asks on the beats between writes', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    let minute = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:${String(minute).padStart(2, '0')}:00.000Z`),
    })
    copies.keep('drive', drive.repository)
    const { beats, stop } = watching(gradebook, copies)

    beats.at(-1)?.()
    await settle()
    const afterTheWrite = drive.counted.asks

    // Past the minute a question is paced by, and not past the three a Drive upload is.
    minute = 2
    beats.at(-1)?.()
    await settle()

    expect(drive.counted.writes).toBe(1)
    expect(drive.counted.asks).toBeGreaterThan(afterTheWrite)
    await stop()
  })

  it('does not ask about a revision it has just written itself', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { beats, stop } = watching(gradebook, copies)

    beats.at(-1)?.()
    await settle()

    expect(drive.counted.writes).toBe(1)
    expect(drive.counted.asks).toBe(0)
    await stop()
  })

  it('asks when the teacher comes back to the app', async () => {
    // jsdom reports the page as visible and fires nothing on its own, so the state has to
    // be set and the event sent by hand.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    visibility('visible')
    await settle()

    expect(drive.counted.asks).toBeGreaterThan(0)
    await stop()
  })

  // Leaving sends the work and spends no request asking, because the write it just did
  // answers the question. Both halves of the event now do both directions -- a teacher who
  // glanced away and came back had asked Drive for news and never sent a thing -- and it
  // is the write succeeding, not the listener, that makes this one quiet.
  it('sends the work when the teacher is leaving, without asking as well', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    visibility('hidden')
    await settle()

    expect(drive.counted.writes).toBeGreaterThan(0)
    expect(drive.counted.asks).toBe(0)
    visibility('visible')
    await stop()
  })

  it('sends the work when the tab is discarded rather than hidden', async () => {
    // On iOS a backgrounded tab is often not hidden and then shown again -- it is thrown
    // away, and pagehide is the only event it gets. The working copy was written, because
    // flushWhenThePageGoesAway listens for both, and the copies elsewhere were told
    // nothing: a teacher who marked on an iPad and switched away left every other computer
    // a day behind with nothing to say so.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    globalThis.dispatchEvent(new Event('pagehide'))
    await settle()

    expect(drive.counted.writes).toBeGreaterThan(0)
    await stop()
  })

  it('sends it on pagehide even a moment after the last upload', async () => {
    // closingGapMs holds 'closing' off for a minute so a dozen switches an hour are not a
    // dozen uploads. On pagehide there is no next beat to make up for it: marking entered
    // within a minute of the last upload raised the handler, found the place not due, and
    // sent nothing at all. The desktop close says 'asked' for exactly this reason, and
    // pagehide is the browser's one moment to say the same.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    // An upload a moment ago, so the floor is standing.
    await copies.writeAll('asked')
    const afterFirst = drive.counted.writes
    expect(afterFirst).toBeGreaterThan(0)

    // Something entered, and then the tab goes.
    gradebook.getState().rename('Room 14 marked on the way out')
    globalThis.dispatchEvent(new Event('pagehide'))
    await settle()

    expect(drive.counted.writes).toBeGreaterThan(afterFirst)
    await stop()
  })

  it('sends the work when the teacher comes back, not only asks for news', async () => {
    // The half that was missing. Coming back read the other computer's work and left this
    // computer's where it was, so a teacher switching away and back all afternoon pulled
    // repeatedly and pushed nothing until the next beat came round.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    visibility('visible')
    await settle()

    expect(drive.counted.asks).toBeGreaterThan(0)
    expect(drive.counted.writes).toBeGreaterThan(0)
    await stop()
  })

  it('asks when the network comes back and the write did not get through', async () => {
    // The case the reconnect exists for. A write that succeeded has already established
    // what the place holds, so the ask after it is skipped; one that was refused has
    // established nothing, and a read is exactly what it is asking for.
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    drive.state.saveFailsWith = new PersistenceError('offline', 'No network')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)

    globalThis.dispatchEvent(new Event('online'))
    await settle()

    expect(drive.counted.asks).toBeGreaterThan(0)
    await stop()
  })

  it('stops asking once it has been stopped', async () => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)
    const { stop } = watching(gradebook, copies)
    await stop()

    globalThis.dispatchEvent(new Event('online'))
    await settle()

    expect(drive.counted.asks).toBe(0)
  })
})

describe('taking up a document two copies were brought together into', () => {
  it('puts it on screen, and says so when the write it needs does not go through', async () => {
    // The merged document is in neither copy, so it is only safe once a write has landed.
    // A place that could not take it must say so: the alternative is the screen reporting
    // every copy current while the other computer holds one side of the afternoon and
    // this one holds the whole of it.
    const gradebook = withGradebook()
    const both = withStudentNamed('Ada')
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    drive.state.saveFailsWith = new PersistenceError('writeFailed', 'no room on the disk')
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(gradebook.getState().gradebook).toEqual(both)
    expect(copies.statuses().find((one) => one.where === 'drive')?.kind).toBe('needsYou')
  })

  it('is sent on to the place by the next write', async () => {
    const gradebook = withGradebook()
    const both = withStudentNamed('Ada')
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')
    await copies.writeAll('edited')

    expect(drive.counted.writes).toBe(1)
  })

  it('says so once, the same as work that merely arrived', async () => {
    const gradebook = withGradebook()
    const both = withStudentNamed('Ada')
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    const copies = createCopies({ gradebook })
    let said = 0
    copies.subscribeTookUpWork(() => {
      said += 1
    })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(said).toBe(1)
  })

  it('says the gradebook is saved, because the copy on this computer holds it', async () => {
    // This asserted dirty, to be sure the other places were written. It was a lie the top
    // bar rendered as "Unsaved changes", in the same second as a notice saying the work had
    // arrived, about a gradebook that was saved -- and an unnecessary one: what carries a
    // document to the other places is the document changing, not what the store says about
    // saving. The test below is the one that guards that.
    const gradebook = withGradebook()
    const both = withStudentNamed('Ada')
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(gradebook.getState().saveStatus.kind).toBe('saved')
  })

  it('is written out at once, rather than waiting for a beat that may not come', async () => {
    // Nobody has to remember to do this. A merged document is in neither copy, so if
    // nothing carried it out, the other computer would go on holding only its own half of
    // the afternoon.
    //
    // Not through the edit subscription in startCopies, which is what carries out every
    // other change to the document: taking this one up happens while the place is being
    // read, and a place being read is not written, so that write is refused. This is the
    // test that would have caught that, and did.
    const gradebook = withGradebook()
    const both = withStudentNamed('Ada')
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(drive.counted.writes).toBe(1)
    // And the place is up to date afterwards, which is the state the next beat reads.
    expect(copies.statuses()).toEqual([expect.objectContaining({ kind: 'upToDate' })])
  })
})

describe('a pull that finds differences only the teacher can settle', () => {
  const aDifference: Question = {
    key: 'changedOnBoth:students:one',
    cells: [{ map: 'students', id: 'one' }],
    answers: ['here', 'there'],
    because: { kind: 'changedOnBoth', map: 'students', id: 'one' },
  }

  function drivePartlyAgreed() {
    const drive = fakeCheckablePlace(withStudentNamed('Ada'))
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = {
      kind: 'needsTheTeacher',
      differences: { questions: [aDifference], asItIsThere: withStudentNamed('Ada') },
      problem: new PersistenceError('conflict', 'both copies changed'),
    }
    return drive
  }

  it('leaves the place needing the teacher, and keeps what it has to ask', async () => {
    // This used to reach here as a refusal, and the branch that catches a refusal is the
    // one that raises the notice. Arriving as an answer instead, it fell through every
    // test in the pull and the teacher was never told anything at all.
    const gradebook = withGradebook()
    const drive = drivePartlyAgreed()
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    const status = copies.statuses()[0]
    expect(status?.kind).toBe('needsYou')
    expect(status?.kind === 'needsYou' && status.differences?.questions).toEqual([aDifference])
    // The copy from the place comes with them, because a question about a mark that cannot
    // say what the two marks are is not one a teacher can settle.
    expect(status?.kind === 'needsYou' && status.differences?.asItIsThere).toEqual(
      withStudentNamed('Ada'),
    )
  })

  it('takes nothing up and writes nothing while it stands', async () => {
    // Nothing is half-applied anywhere: not the part that was settled, not the copy on this
    // computer, not the place. That is what lets an answer be a fresh comparison, and it is
    // also the difference between a choice and a loss -- a write here would replace the
    // other computer's afternoon while the question about it was still on screen.
    const gradebook = withGradebook()
    const before = gradebook.getState().gradebook
    const drive = drivePartlyAgreed()
    const copies = createCopies({ gradebook })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')
    await copies.writeAll('asked')

    expect(gradebook.getState().gradebook).toBe(before)
    expect(drive.counted.takes).toBe(0)
    expect(drive.counted.writes).toBe(0)
  })
})

describe('the copy kept before a merged document replaces what is on screen', () => {
  const nameOfFirstStudent = (gradebook: ReturnType<typeof withGradebook>): string | undefined =>
    Object.values(gradebook.getState().gradebook?.students ?? {})[0]?.firstName

  function driveHolding(both: Gradebook) {
    const drive = fakeCheckablePlace(both)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'broughtTogether', gradebook: both }
    return drive
  }

  it('is kept while the screen still holds what was there before', async () => {
    // Nothing is lost by a merge that is right, since both afternoons are in what follows.
    // This is insurance against one that is wrong, in the one part of the app where being
    // wrong costs a year of work and there is no undo step behind it.
    const gradebook = withGradebook()
    const before = nameOfFirstStudent(gradebook)
    const drive = driveHolding(withStudentNamed('Ada'))
    const whatWasOnScreen: (string | undefined)[] = []
    const copies = createCopies({
      gradebook,
      keepACopyFirst: () => {
        whatWasOnScreen.push(nameOfFirstStudent(gradebook))
        return Promise.resolve()
      },
    })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(whatWasOnScreen).toEqual([before])
    expect(nameOfFirstStudent(gradebook)).toBe('Ada')
  })

  it('does not hold the work back when no copy could be kept', async () => {
    const gradebook = withGradebook()
    const drive = driveHolding(withStudentNamed('Ada'))
    const copies = createCopies({
      gradebook,
      keepACopyFirst: () => Promise.reject(new Error('no room')),
    })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(nameOfFirstStudent(gradebook)).toBe('Ada')
  })

  it('is kept before the other computer’s document replaces this one wholesale', async () => {
    // A merge at least contains both sides. This branch does not: what was on screen is
    // gone and the document from the other computer is what is left, so it is the one
    // that most needs something behind it.
    //
    // It is the branch a teacher reached the evening a three-day-old copy from her other
    // computer arrived over Drive. The hourly copy that happened to exist was the only
    // reason her afternoon could be got back at all.
    const gradebook = withGradebook()
    const before = nameOfFirstStudent(gradebook)
    const drive = fakeCheckablePlace(withStudentNamed('Ada'))
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'newerThere', gradebook: withStudentNamed('Ada') }
    const whatWasOnScreen: (string | undefined)[] = []
    const copies = createCopies({
      gradebook,
      keepACopyFirst: () => {
        whatWasOnScreen.push(nameOfFirstStudent(gradebook))
        return Promise.resolve()
      },
    })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(whatWasOnScreen).toEqual([before])
    expect(nameOfFirstStudent(gradebook)).toBe('Ada')
  })

  it('keeps no copy when the document that came back is the one already here', async () => {
    // Nothing is being replaced, so there is nothing to keep. Reaching the early return
    // above this is what makes a teacher syncing back and forth all afternoon not end up
    // with a folder full of identical copies.
    const gradebook = withGradebook()
    const same = gradebook.getState().gradebook
    if (same === null) throw new Error('the store started empty')
    const drive = fakeCheckablePlace(same)
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = { kind: 'newerThere', gradebook: structuredClone(same) }
    const look = drive.repository.whatIsThere
    if (look === undefined) throw new Error('missing comparison')
    let acknowledgments = 0
    drive.repository.whatIsThere = () =>
      look().map((found) => ({
        ...found,
        acknowledgeAfterLocalCommit: () => {
          acknowledgments += 1
          return okAsync(undefined)
        },
      }))
    let kept = 0
    const copies = createCopies({
      gradebook,
      keepACopyFirst: () => {
        kept += 1
        return Promise.resolve()
      },
    })
    copies.keep('drive', drive.repository)

    await copies.pullAll('beat')

    expect(kept).toBe(0)
    expect(acknowledgments).toBe(1)
    expect(drive.counted.takes).toBe(0)
    expect(gradebook.getState().gradebook).toBe(same)
  })
})

describe('what the app says about work arriving', () => {
  // Two different things happened, and they are not the same sentence to a teacher. One is
  // the other computer's newer work being taken up. The other is a document that was in
  // neither copy, being what the two add up to -- and calling that "newer work from your
  // other computer" tells a teacher their own afternoon was replaced.
  const sayWhatHappened = async (holds: WhatTheFileHolds) => {
    const gradebook = withGradebook()
    const drive = fakeCheckablePlace(withStudentNamed('Ada'))
    drive.state.answer = { kind: 'changed' }
    drive.state.holds = holds
    const copies = createCopies({ gradebook })
    const said: string[] = []
    copies.subscribeTookUpWork((how) => {
      said.push(how)
    })
    copies.keep('drive', drive.repository)
    await copies.pullAll('beat')
    return said
  }

  it('says the other computer had newer work when that is what happened', async () => {
    expect(
      await sayWhatHappened({ kind: 'newerThere', gradebook: withStudentNamed('Ada') }),
    ).toEqual(['fromTheOtherComputer'])
  })

  it('says the two were brought together when that is what happened', async () => {
    expect(
      await sayWhatHappened({ kind: 'broughtTogether', gradebook: withStudentNamed('Ada') }),
    ).toEqual(['broughtTogether'])
  })
})

// A copy that can never be read, and used to say "Saving shortly" about it for ever.
//
// The loop that made it: a write is refused as movedOn, which is the check doing its job
// and asks for a read to bring the two together. If the read cannot be done either, the
// next write is refused the same way, and around it goes. Nothing on the teacher's screen
// ever changed, and Drive held nothing they had entered since the day it started.
describe('a copy this computer cannot read', () => {
  const settleAll = async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve()
  }

  function stalled(lookFailsWith: PersistenceError) {
    const gradebook = withGradebook()
    let minute = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:${String(minute).padStart(2, '0')}:00.000Z`),
    })
    const drive = fakeCheckablePlace(buildElementaryGradebook())
    // The place has moved on, so a read is what is wanted -- and the read is what fails.
    drive.state.answer = { kind: 'changed' }
    drive.state.lookFailsWith = lookFailsWith
    copies.keep('drive', drive.repository)
    return { copies, drive, advance: (to: number) => (minute = to) }
  }

  const stateOf = (copies: ReturnType<typeof createCopies>) => copies.statuses()[0]?.kind

  it('says so at once when the copy was written by a newer version of the app', async () => {
    // The teacher's other computer updated ahead of this one. No number of further
    // attempts will make this build able to read it, so counting would only delay the one
    // thing that fixes it.
    const { copies } = stalled(new PersistenceError('newerVersion', 'Written by a newer version'))

    await copies.pullAll('beat')
    await settleAll()

    expect(stateOf(copies)).toBe('needsYou')
  })

  it.each(['newerVersion', 'invalid'] as const)(
    'never writes over a protected %s copy',
    async (kind) => {
      // The one state where writing anyway replaces a newer document with an older one, and
      // no migration undoes that. The adapters have a check of their own, and it cannot
      // refuse this: it compares against the note taken by the last read, and the read that
      // just failed is what took it. So this rule is the whole of what stands in the way.
      const { copies, drive, advance } = stalled(new PersistenceError(kind, 'Protected file'))

      await copies.pullAll('beat')
      await settleAll()
      expect(stateOf(copies)).toBe('needsYou')
      const writesBefore = drive.counted.writes

      advance(30)
      await copies.writeAll('edited')
      await copies.writeAll('closing')
      await settleAll()

      expect(drive.counted.writes).toBe(writesBefore)
    },
  )

  it('gives a read that merely failed a few goes before saying anything', async () => {
    // A truncated download or a moment of bad signal comes right on the next beat, and a
    // teacher must not be sent to Settings over one of those.
    const { copies, advance } = stalled(
      new PersistenceError('readFailed', 'Connection interrupted'),
    )

    await copies.pullAll('beat')
    await settleAll()
    expect(stateOf(copies)).not.toBe('needsYou')

    advance(6)
    await copies.pullAll('beat')
    await settleAll()
    expect(stateOf(copies)).not.toBe('needsYou')

    // The third in a row is no longer something that is going to come right.
    advance(12)
    await copies.pullAll('beat')
    await settleAll()
    expect(stateOf(copies)).toBe('needsYou')
  })

  it('forgets the failures as soon as a read gets an answer', async () => {
    const { copies, drive, advance } = stalled(
      new PersistenceError('readFailed', 'Connection interrupted'),
    )

    await copies.pullAll('beat')
    advance(6)
    await copies.pullAll('beat')
    await settleAll()
    expect(stateOf(copies)).not.toBe('needsYou')

    // Whatever it was passed. The count starts again, so the next single failure after
    // this must not be treated as the third.
    drive.state.lookFailsWith = undefined
    advance(12)
    await copies.pullAll('beat')
    await settleAll()

    drive.state.lookFailsWith = new PersistenceError('readFailed', 'Connection interrupted')
    drive.state.answer = { kind: 'changed' }
    advance(18)
    await copies.pullAll('beat')
    await settleAll()

    expect(stateOf(copies)).not.toBe('needsYou')
  })
})

describe('a copy that has not been sent yet', () => {
  it('says it is behind the moment the gradebook changes, not when the write is due', async () => {
    // It stayed "up to date" until the next write was due, so for the whole of the gap the
    // browser's "Leave site?" -- which asks only while a copy is behind -- let the page go
    // with the teacher's latest marks on this computer alone.
    const gradebook = withGradebook()
    let second = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:00:${String(second).padStart(2, '0')}.000Z`),
    })
    const drive = fakePlace()
    copies.keep('drive', drive.repository)
    await copies.writeAll('asked')
    expect(copies.statuses()[0]?.kind).toBe('upToDate')

    second = 2
    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'NotSentYet'
    })
    await copies.writeAll('edited')

    expect(drive.writes).toHaveLength(1)
    expect(copies.statuses()[0]).toMatchObject({ kind: 'behind', why: 'waiting' })
    expect(copies.statuses()[0]?.behindSince).toBe(at('2026-10-16T12:00:02.000Z'))
  })

  it('is sent a few seconds after the teacher stops typing', async () => {
    const gradebook = withGradebook()
    let second = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:00:${String(second).padStart(2, '0')}.000Z`),
    })
    const drive = fakePlace()
    copies.keep('drive', drive.repository)
    await copies.writeAll('asked')

    const timers: { fn: () => void; ms: number }[] = []
    const stop = startCopies(gradebook, copies, {
      setTimer: (fn, ms) => {
        timers.push({ fn, ms })
        return timers.length
      },
      clearTimer: () => undefined,
    })

    second = 1
    gradebook.getState().commit((gb) => {
      const student = Object.values(gb.students)[0]
      if (student !== undefined) student.firstName = 'Paused'
    })
    const quiet = timers.filter((one) => one.ms === 5_000).at(-1)
    expect(quiet).toBeDefined()

    second = 7
    quiet?.fn()
    await vi.waitFor(() => {
      expect(drive.writes).toHaveLength(2)
    })

    expect(drive.writes).toHaveLength(2)
    await stop()
  })
})

describe('a copy that is not catching up by itself', () => {
  it('says so after three refusals in a row, rather than "saving shortly" for ever', async () => {
    const gradebook = withGradebook()
    let minute = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:${String(minute).padStart(2, '0')}:00.000Z`),
    })
    const drive = fakePlace()
    drive.state.refuseWith = new PersistenceError('movedOn', 'somebody else wrote')
    copies.keep('drive', drive.repository)

    await copies.writeAll('asked')
    await copies.writeAll('asked')
    expect(copies.statuses()[0]?.stalled).toBeUndefined()
    await copies.writeAll('asked')

    expect(copies.statuses()[0]).toMatchObject({ kind: 'behind', stalled: true })

    // And stops saying so once a write goes through.
    drive.state.refuseWith = undefined
    minute = 1
    await copies.writeAll('asked')
    expect(copies.statuses()[0]?.stalled).toBeUndefined()
  })

  it('says so after ten minutes behind, whatever it is being told', async () => {
    const gradebook = withGradebook()
    let minute = 0
    const copies = createCopies({
      gradebook,
      clock: () => at(`2026-10-16T12:${String(minute).padStart(2, '0')}:00.000Z`),
    })
    const drive = fakePlace()
    drive.state.refuseWith = new PersistenceError('offline', 'no network')
    copies.keep('drive', drive.repository)
    await copies.writeAll('asked')
    expect(copies.statuses()[0]?.stalled).toBeUndefined()

    minute = 11
    expect(copies.statuses()[0]).toMatchObject({ kind: 'behind', why: 'offline', stalled: true })
  })
})

describe('a copy on its way', () => {
  it('says it is behind while the upload is in flight, so leaving the page asks first', async () => {
    const gradebook = withGradebook()
    let finish: (() => void) | undefined
    const repository: GradebookRepository = {
      load: () => okAsync(null),
      clear: () => okAsync(undefined),
      save: () =>
        ResultAsync.fromSafePromise(
          new Promise<void>((resolve) => {
            finish = resolve
          }),
        ),
    }
    const copies = createCopies({ gradebook })
    copies.keep('drive', repository)

    const writing = copies.writeAll('asked')
    for (let i = 0; i < 4; i += 1) await Promise.resolve()
    expect(copies.statuses()[0]).toMatchObject({ kind: 'behind', why: 'waiting' })

    finish?.()
    await writing
    expect(copies.statuses()[0]?.kind).toBe('upToDate')
  })
})
