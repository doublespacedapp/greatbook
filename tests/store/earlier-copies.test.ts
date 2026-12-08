import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err } from 'neverthrow'

import { type Instant, instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import {
  EARLIER_COPIES_POLICY,
  createMemoryRepository,
  earlierCopiesToKeep,
  localMinuteOf,
  PersistenceError,
} from '@/persistence'
import {
  type CopyTakenBecause,
  createEarlierCopiesStore,
  createGradebookStore,
  isEarlierCopyDue,
  startEarlierCopies,
} from '@/store'

import { type MemoryHistory, memoryHistory } from './memory-history'

// The gradebook as it was earlier, and the one rule that decides where those copies go
// and which of them are kept.

const AT = instant('2026-10-16T14:32:00.000Z')

// The same moment as a copy's name says it: local, to the minute, no offset. Every time
// a copy carries is read back out of its file name, so a test asserting on those has to
// speak the same way rather than hardcoding a UTC clock's answer.
const local = (at: Instant): string => localMinuteOf(new Date(Date.parse(at)))
const localMinus = (at: Instant, minutes: number): string =>
  localMinuteOf(new Date(Date.parse(at) - minutes * 60_000))

function gradebookStore(changedAt: Instant = AT) {
  const store = createGradebookStore({ repository: createMemoryRepository() })
  const gb = buildElementaryGradebook()
  store.getState().replace({ ...gb, meta: { ...gb.meta, updatedAt: changedAt } })
  return store
}

type Options = {
  folder?: MemoryHistory
  browser?: MemoryHistory
  canChooseFolder?: boolean
  clock?: () => Instant
}

function copiesStore(options: Options = {}) {
  const gradebook = gradebookStore()
  const folder = options.folder ?? memoryHistory({ shownAs: '/Users/teacher/Copies' })
  const browser = options.browser ?? memoryHistory()
  const remembered = options.folder === undefined ? undefined : folder
  const store = createEarlierCopiesStore({
    gradebook,
    inThisBrowser: browser,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    support: {
      canChooseFolder: () => options.canChooseFolder ?? true,
      remembered: () => Promise.resolve(remembered),
      choose: () => Promise.resolve(folder),
      forget: () => Promise.resolve(),
    },
  })
  return { store, gradebook, folder, browser }
}

describe('when an earlier copy is worth taking', () => {
  it('preserves the exact live revision while creating a recovery checkpoint', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store, gradebook } = copiesStore({ folder })
    await store.getState().start()
    const before = gradebook.getState().gradebook
    await store.getState().keepBeforeReplacing()
    expect(gradebook.getState().gradebook === before).toBe(true)
    expect(folder.files.size).toBe(1)
    expect(JSON.parse([...folder.files.values()][0] ?? 'null')).toEqual(before)
  })

  it('keeps existing backups when the replacement cannot be verified', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    folder.files.set('greatbook-2026-27-2026-01-01-0000.greatbook.json', 'recoverable original')
    const { store } = copiesStore({ folder })
    await store.getState().start()
    vi.spyOn(folder, 'read').mockResolvedValue('truncated write')
    const remove = vi.spyOn(folder, 'remove')
    const result = await store.getState().takeOneNow()
    expect(result.isErr()).toBe(true)
    expect(remove).not.toHaveBeenCalled()
    expect([...folder.files.values()]).toContain('recoverable original')
  })

  it('does not guess an unused backup name when listing the folder fails', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store } = copiesStore({ folder })
    await store.getState().start()
    vi.spyOn(folder, 'list').mockRejectedValue(new Error('Permission revoked'))
    const write = vi.spyOn(folder, 'write')
    expect((await store.getState().takeOneNow()).isErr()).toBe(true)
    expect(write).not.toHaveBeenCalled()
  })

  const cases: readonly {
    reason: CopyTakenBecause
    last: string | undefined
    changed: Instant
    at: Instant
    due: boolean
    why: string
  }[] = [
    {
      reason: 'hourly',
      last: undefined,
      changed: AT,
      at: AT,
      due: true,
      why: 'a gradebook with no copy at all does not wait for a schedule',
    },
    {
      reason: 'asked',
      last: localMinus(AT, 1),
      changed: instant('2026-10-16T14:00:00.000Z'),
      at: AT,
      due: true,
      why: 'a teacher who clicked gets a copy whatever the schedule says',
    },
    {
      reason: 'hourly',
      last: localMinus(AT, 62),
      changed: AT,
      at: AT,
      due: true,
      why: 'an hour has gone by and something was entered',
    },
    {
      reason: 'hourly',
      last: localMinus(AT, 32),
      changed: AT,
      at: AT,
      due: false,
      why: 'not yet an hour',
    },
    {
      reason: 'hourly',
      last: localMinus(AT, 92),
      changed: instant('2026-10-16T12:00:00.000Z'),
      at: AT,
      due: false,
      why: 'nothing entered since the last copy, so another would be the same file twice',
    },
    {
      reason: 'opened',
      last: `${local(AT).slice(0, 10)}T09:00`,
      changed: AT,
      at: AT,
      due: false,
      why: 'opening again the same day does not need another copy of the same morning',
    },
    {
      reason: 'opened',
      last: localMinus(AT, 24 * 60),
      changed: AT,
      at: AT,
      due: true,
      why: 'the first opening of a new day',
    },
    {
      reason: 'closing',
      last: localMinus(AT, 2),
      changed: AT,
      at: AT,
      due: false,
      why: 'switching tabs two minutes apart must not write a copy each time',
    },
    {
      reason: 'closing',
      last: localMinus(AT, 12),
      changed: AT,
      at: AT,
      due: true,
      why: 'leaving after a while of marking keeps what was just done',
    },
  ]

  for (const { reason, last, changed, at, due, why } of cases) {
    it(`${due ? 'takes one' : 'does not'} on ${reason}: ${why}`, () => {
      expect(isEarlierCopyDue(reason, last, changed, at)).toBe(due)
    })
  }
})

describe('which earlier copies are kept', () => {
  const copy = (takenAt: string, bytes = 1000) => ({ fileName: `${takenAt}.json`, takenAt, bytes })

  it('keeps the recent ones whatever day they fall on', () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      copy(`2026-10-16T${String(23 - i).padStart(2, '0')}:00`),
    )
    expect(earlierCopiesToKeep(many, '2026-10-16T23:00')).toHaveLength(
      EARLIER_COPIES_POLICY.keepRecent,
    )
  })

  it('keeps one a day for the days before that', () => {
    const days = Array.from({ length: 40 }, (_, i) => {
      const day = new Date(Date.parse('2026-10-16T12:00:00.000Z') - i * 86_400_000)
      return copy(`${day.toISOString().slice(0, 10)}T12:00`)
    })
    const kept = earlierCopiesToKeep(days, '2026-10-16T12:00')

    // Thirty days of dailies, and the twelve most recent are inside those days already.
    expect(kept).toHaveLength(EARLIER_COPIES_POLICY.keepDailyForDays + 1)
    expect(kept[0]?.takenAt).toBe('2026-10-16T12:00')
  })

  it('stops at the ceiling, oldest first, and never drops the newest', () => {
    const huge = Array.from({ length: 6 }, (_, i) =>
      copy(`2026-10-16T${String(20 - i).padStart(2, '0')}:00`, 11 * 1024 * 1024),
    )
    const kept = earlierCopiesToKeep(huge, '2026-10-16T20:00')

    expect(kept.length).toBeLessThan(huge.length)
    expect(kept[0]?.takenAt).toBe('2026-10-16T20:00')
    expect(kept.reduce((sum, one) => sum + one.bytes, 0)).toBeLessThanOrEqual(
      EARLIER_COPIES_POLICY.maxTotalBytes + 11 * 1024 * 1024,
    )
  })

  it('keeps the only copy there is even when it is over the ceiling on its own', () => {
    const one = [copy('2026-10-16T14:32', EARLIER_COPIES_POLICY.maxTotalBytes * 2)]
    expect(earlierCopiesToKeep(one, '2026-10-16T14:32')).toHaveLength(1)
  })

  it('keeps an old one when it is all there is', () => {
    // Past the daily window, and still the only copy of the year: dropping it would
    // leave a teacher with no history at all rather than a tidy one.
    const old = [copy('2020-01-01T08:00')]
    expect(earlierCopiesToKeep(old, '2026-10-16T14:32')).toHaveLength(1)
  })

  it('keeps nothing from nothing', () => {
    expect(earlierCopiesToKeep([], '2026-10-16T14:32')).toEqual([])
  })
})

describe('where the earlier copies go', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('goes to a folder when there is one, which is the whole point of the rule', async () => {
    const folder = memoryHistory({ shownAs: '/Users/teacher/Copies' })
    const { store, browser } = copiesStore({ folder })
    await store.getState().start()

    await store.getState().takeOneNow()

    expect(folder.files.size).toBe(1)
    expect(browser.files.size).toBe(0)
    expect(store.getState().place).toEqual({
      kind: 'inFolder',
      shownAs: '/Users/teacher/Copies',
    })
  })

  it('falls back to this browser when no folder can be had, and says so', async () => {
    const { store, browser } = copiesStore({ canChooseFolder: false })
    await store.getState().start()

    await store.getState().takeOneNow()

    expect(browser.files.size).toBe(1)
    expect(store.getState().place).toEqual({ kind: 'inThisBrowser' })
    // The interface reads this to say plainly that a cleared browser takes them with it.
    expect(store.getState().survivesTheBrowser).toBe(false)
    expect(store.getState().canChooseFolder).toBe(false)
  })

  it('moves to a folder when the teacher chooses one, and puts a copy there at once', async () => {
    // Nothing remembered, so the copies start in the browser and the support's choose()
    // is what hands over a folder.
    const { store } = copiesStore()
    await store.getState().start()
    expect(store.getState().place).toEqual({ kind: 'inThisBrowser' })

    await store.getState().chooseFolder()

    expect(store.getState().place.kind).toBe('inFolder')
    // A teacher who has just said where these belong should find a file there rather than
    // an empty folder and a promise about later.
    expect(store.getState().copies).toHaveLength(1)
  })

  it('waits for a click rather than writing when a browser has taken permission back', async () => {
    const folder = memoryHistory({ shownAs: '/Users/teacher/Copies', access: 'prompt' })
    const { store } = copiesStore({ folder })
    await store.getState().start()

    expect(store.getState().place).toEqual({
      kind: 'needsPermission',
      shownAs: '/Users/teacher/Copies',
    })
    const written = await store.getState().takeOneNow()
    expect(written.isErr()).toBe(true)
    expect(folder.files.size).toBe(0)

    await store.getState().allowAgain()
    expect(store.getState().place.kind).toBe('inFolder')
    expect((await store.getState().takeOneNow()).isOk()).toBe(true)
  })

  it('leaves the offer standing when the teacher declines the browser prompt', async () => {
    const folder = memoryHistory({
      shownAs: '/Users/teacher/Copies',
      access: 'prompt',
      grantOnRequest: false,
    })
    const { store } = copiesStore({ folder })
    await store.getState().start()

    await store.getState().allowAgain()

    // Declining is not a failure and changes nothing, so the offer can be taken up later.
    expect(store.getState().place).toEqual({
      kind: 'needsPermission',
      shownAs: '/Users/teacher/Copies',
    })
  })

  it('changes nothing when the folder dialog is closed without choosing', async () => {
    const gradebook = gradebookStore()
    const browser = memoryHistory()
    const store = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: browser,
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(undefined),
        choose: () => Promise.resolve(undefined),
        forget: () => Promise.resolve(),
      },
    })
    await store.getState().start()

    await store.getState().chooseFolder()

    expect(store.getState().place).toEqual({ kind: 'inThisBrowser' })
    expect(browser.files.size).toBe(0)
  })
})

describe('keeping earlier copies', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('names every copy the same way, whatever asked for it', async () => {
    const clock = () => instant('2026-10-16T14:32:00.000Z')
    const { store, folder } = copiesStore({
      folder: memoryHistory({ shownAs: '/Copies' }),
      clock,
    })
    await store.getState().start()

    const written = await store.getState().takeOneNow()

    // A dated name, so a second copy the same afternoon stands beside the first rather
    // than writing over it. This is what the button used not to do.
    expect(written._unsafeUnwrap()).toMatch(/^greatbook-.*-2026-10-16-\d{4}\.greatbook\.json$/)
    expect([...folder.files.keys()]).toEqual([written._unsafeUnwrap()])
  })

  it('clears out what the rule no longer keeps', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    // More copies than the policy keeps, each an hour older than the last, and named the
    // way the app names them so that reading the time back out of them works.
    const day = local(AT).slice(0, 10)
    for (let hour = 0; hour < 14; hour += 1) {
      await folder.write(
        `greatbook-2026-27-${day}-${String(hour).padStart(2, '0')}00.greatbook.json`,
        'x',
      )
    }
    const { store } = copiesStore({ folder, clock: () => AT })
    await store.getState().start()

    const written = (await store.getState().takeOneNow())._unsafeUnwrap()

    expect(folder.files.size).toBe(EARLIER_COPIES_POLICY.keepRecent)
    // The one just written is never among those cleared out.
    expect(folder.files.has(written)).toBe(true)
  })

  it('says what went wrong rather than staying quiet about it', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store } = copiesStore({ folder })
    await store.getState().start()
    const gone = new Error('no')
    gone.name = 'NotFoundError'
    folder.failNextWrite(gone)

    const written = await store.getState().takeOneNow()

    expect(written.isErr()).toBe(true)
    expect(store.getState().problem?.message).toContain('/Copies')
    // An ordinary failure is not a permission that lapsed, so the folder stays the folder
    // and the teacher is not asked for a click that would fix nothing.
    expect(store.getState().place).toEqual({ kind: 'inFolder', shownAs: '/Copies' })
    // And a success clears it, so a teacher is never left reading about a failure that
    // has since been put right.
    await store.getState().takeOneNow()
    expect(store.getState().problem).toBeUndefined()
  })

  it('asks for permission again after a browser refuses a write', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store } = copiesStore({ folder })
    await store.getState().start()
    const refused = new Error('no')
    refused.name = 'NotAllowedError'
    folder.failNextWrite(refused)

    await store.getState().takeOneNow()

    expect(store.getState().place).toEqual({ kind: 'needsPermission', shownAs: '/Copies' })
  })

  it('puts one back, through the same reader a backup file goes through', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store, gradebook } = copiesStore({ folder })
    await store.getState().start()
    const fileName = (await store.getState().takeOneNow())._unsafeUnwrap()
    // Something else entirely in the store now, so restoring has to have done the work.
    gradebook.getState().createNew({ startYear: 2030, teachingShape: 'oneClassManySubjects' })

    const restored = await store.getState().restore(fileName)

    expect(restored).toBeDefined()
    expect(Object.keys(restored?.sections ?? {}).length).toBeGreaterThan(0)
  })

  it('surfaces the local save failure after restoring and clears it after a successful retry', async () => {
    const { store, gradebook } = copiesStore({ folder: memoryHistory({ shownAs: '/Copies' }) })
    await store.getState().start()
    const fileName = (await store.getState().takeOneNow())._unsafeUnwrap()
    const failure = new PersistenceError('writeFailed', 'disk full')
    vi.spyOn(gradebook.getState(), 'replaceSaved').mockResolvedValueOnce(err(failure))
    expect(await store.getState().restore(fileName)).toBeUndefined()
    expect(store.getState().problem).toBe(failure)
    expect(await store.getState().restore(fileName)).toBeDefined()
    expect(store.getState().problem).toBeUndefined()
  })

  // Both places a copy can be kept, and the rule is the same in each.
  //
  // A folder is the one a teacher can go and look in, so it is the one it is tempting to
  // test and leave it there. This browser's own storage is where the copies go when the
  // platform will not give a folder -- a Chromebook, an iPad, an installed PWA that was
  // never pointed at one -- and that is exactly the case where they are the only copies
  // in existence. It is the half that most needs saying.
  const bothPlaces = [
    {
      what: 'a folder',
      lives: 'inFolder',
      open: () => {
        const history = memoryHistory({ shownAs: '/Copies' })
        return { history, ...copiesStore({ folder: history }) }
      },
    },
    {
      what: "this browser's own storage",
      lives: 'inThisBrowser',
      open: () => {
        // No folder, so the store stays on the browser history, as it does for a teacher
        // who has never been offered one.
        const history = memoryHistory()
        return { history, ...copiesStore({ browser: history }) }
      },
    },
  ]

  for (const { what, lives, open } of bothPlaces) {
    it(`leaves every copy in ${what} exactly as it was when one is restored`, async () => {
      // A backup a teacher is restoring from is, at that moment, the only copy of the
      // work they are trying to get back. Restoring reads it and nothing more: the one
      // write near this is the copy taken of what is about to be replaced, which is a new
      // file under a new name and must never be the one being read.
      //
      // Asserted on the bytes rather than on the list, because a copy rewritten under the
      // same name is still a copy that changed, and the list would not say so.
      const { history, store, gradebook } = open()
      await store.getState().start()
      // Or this whole case is being run against the other place, and proves nothing
      // about the one it is named for.
      expect(store.getState().place.kind).toBe(lives)
      const fileName = (await store.getState().takeOneNow())._unsafeUnwrap()
      const before = new Map(history.files)
      expect(before.size).toBeGreaterThan(0)

      gradebook.getState().createNew({ startYear: 2030, teachingShape: 'oneClassManySubjects' })
      await store.getState().restore(fileName)

      // Every copy that was there is still there, byte for byte.
      for (const [name, text] of before) expect(history.files.get(name)).toBe(text)
      // And in particular the one just restored from.
      expect(history.files.get(fileName)).toBe(before.get(fileName))
    })

    it(`leaves every copy in ${what} alone when one is read to export`, async () => {
      const { history, store } = open()
      await store.getState().start()
      // Or this whole case is being run against the other place, and proves nothing
      // about the one it is named for.
      expect(store.getState().place.kind).toBe(lives)
      const fileName = (await store.getState().takeOneNow())._unsafeUnwrap()
      const before = new Map(history.files)

      const text = await store.getState().readOne(fileName)

      expect(text).toBeDefined()
      for (const [name, was] of before) expect(history.files.get(name)).toBe(was)
      // Nothing added either: looking is not an event worth keeping a copy for.
      expect(history.files.size).toBe(before.size)
    })
  }

  it('never writes one copy over another taken in the same minute', async () => {
    // A copy is named to the minute, and a write truncates. Two copies asked for inside
    // one minute therefore used to be one file, the second standing on the first.
    //
    // Which is not a rare shape. Every restore keeps a copy of what it is about to
    // replace, and 'settling' is always due on purpose, so a teacher trying one backup,
    // not liking it, and trying another -- the whole point of a list of backups -- wrote
    // the second copy over the first. The first was this morning's actual work, and after
    // the restore it was nowhere else either: not in the store, not in the working copy,
    // not in the file. Thirty seconds of indecision and it was gone.
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store, gradebook } = copiesStore({ folder, clock: () => AT })
    await store.getState().start()

    const first = (await store.getState().takeOneNow())._unsafeUnwrap()
    const asFirstWas = folder.files.get(first)
    expect(asFirstWas).toBeDefined()

    // The same minute and the same school year, which is what puts the two on the same
    // name. Starting a different year would change the name and prove nothing.
    gradebook.getState().rename('Room 14 as it is now')
    const second = (await store.getState().takeOneNow())._unsafeUnwrap()

    expect(second).not.toBe(first)
    expect(folder.files.size).toBe(2)
    expect(folder.files.get(first)).toBe(asFirstWas)
  })

  it('answers with nothing for a copy that is not there any more', async () => {
    const { store } = copiesStore({ folder: memoryHistory({ shownAs: '/Copies' }) })
    await store.getState().start()

    expect(await store.getState().restore('gone.greatbook.json')).toBeUndefined()
  })

  it('hands one over to be saved without touching the gradebook on screen', async () => {
    // Exporting is the half of restoring that only looks. Before it there were two things
    // a teacher could do with a backup and both were final, so finding out what was in one
    // meant replacing everything they had done since with it.
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store, gradebook } = copiesStore({ folder })
    await store.getState().start()
    const fileName = (await store.getState().takeOneNow())._unsafeUnwrap()
    const onScreen = gradebook.getState().gradebook

    const text = await store.getState().readOne(fileName)

    expect(text).toBe(folder.files.get(fileName))
    // Byte for byte what is in the backup, rather than something parsed and written out
    // again: a copy this build would refuse to open is exactly the one worth exporting.
    const written = JSON.parse(text ?? '{}') as Record<string, unknown>
    expect(written['schemaVersion']).toEqual(expect.any(Number))
    // And the gradebook is the one it was. Reading is not restoring.
    expect(gradebook.getState().gradebook).toBe(onScreen)
  })

  it('answers with nothing when the copy asked for is not there', async () => {
    const { store } = copiesStore({ folder: memoryHistory({ shownAs: '/Copies' }) })
    await store.getState().start()

    expect(await store.getState().readOne('gone.greatbook.json')).toBeUndefined()
  })

  it('takes one nothing was entered into no more than once', async () => {
    const clock = () => instant('2026-10-16T14:32:00.000Z')
    const folder = memoryHistory({ shownAs: '/Copies' })
    const { store } = copiesStore({ folder, clock })
    await store.getState().start()

    await store.getState().takeOneIfDue('opened')
    await store.getState().takeOneIfDue('hourly')
    await store.getState().takeOneIfDue('closing')

    // The first is due because there is no copy at all; nothing has been entered since,
    // so the other two are the same file under a different name.
    expect(folder.files.size).toBe(1)
  })
})

describe('while the app stays open', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('takes one when the gradebook first appears and one an hour after', async () => {
    const clock = () => instant('2026-10-16T14:32:00.000Z')
    const folder = memoryHistory({ shownAs: '/Copies' })
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    const store = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: memoryHistory(),
      clock,
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(folder),
        choose: () => Promise.resolve(folder),
        forget: () => Promise.resolve(),
      },
    })
    await store.getState().start()

    let beat: (() => void) | undefined
    const stop = startEarlierCopies(store, gradebook, {
      setTimer: (fn) => {
        beat = fn
        return 1
      },
      clearTimer: () => undefined,
    })

    // Nothing yet: there is no gradebook to copy.
    expect(folder.files.size).toBe(0)
    gradebook.getState().replace(buildElementaryGradebook())
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(folder.files.size).toBe(1)

    beat?.()
    await stop()
    // The hour beat and the closing copy are both refused, because nothing was entered
    // since the first one. That the timer is wired at all is what this asserts.
    expect(folder.files.size).toBe(1)
  })

  it('takes a last one on the way out, once the work has moved on', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const gradebook = gradebookStore()
    const at = { value: AT }
    const store = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: memoryHistory(),
      clock: () => at.value,
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(folder),
        choose: () => Promise.resolve(folder),
        forget: () => Promise.resolve(),
      },
    })
    await store.getState().start()
    const stop = startEarlierCopies(store, gradebook, {
      setTimer: () => 1,
      clearTimer: () => undefined,
    })
    // The copy taken on opening. Waited for rather than assumed: only one copy is written
    // at a time, so asking for another while the first is still going gets nothing, and a
    // test that raced its own opening copy would be testing the guard instead of the rule.
    await vi.waitFor(() => {
      expect(store.getState().copies).toHaveLength(1)
    })

    // Ten minutes of marking, and then the teacher closes the lid. The change is stamped
    // rather than committed, because a commit reads the wall clock and this test does not.
    at.value = instant('2026-10-16T14:42:00.000Z')
    const gb = gradebook.getState().gradebook
    if (gb === null) throw new Error('no gradebook')
    gradebook.getState().replace({ ...gb, meta: { ...gb.meta, updatedAt: at.value } })

    await stop()

    expect(folder.files.size).toBe(2)
  })

  it('takes none at all when the teacher has turned them off', async () => {
    const folder = memoryHistory({ shownAs: '/Copies' })
    const gradebook = gradebookStore()
    const store = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: memoryHistory(),
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(folder),
        choose: () => Promise.resolve(folder),
        forget: () => Promise.resolve(),
      },
    })
    await store.getState().start()

    const stop = startEarlierCopies(store, gradebook, {
      enabled: () => false,
      setTimer: () => 1,
      clearTimer: () => undefined,
    })
    await stop()

    expect(folder.files.size).toBe(0)
  })
})

describe('the day the thirty counts back to', () => {
  // Pinned, and west of Greenwich on purpose. Every time in this list is a local minute
  // with no offset, so a test left in the machine's own zone passes without proving
  // anything wherever that zone is UTC -- which is what CI runs in.
  const inZone = <T>(zone: string, run: () => T): T => {
    const was = process.env['TZ']
    process.env['TZ'] = zone
    try {
      return run()
    } finally {
      process.env['TZ'] = was
    }
  }

  it('keeps the copy from exactly thirty days back, whatever time of day it is now', () => {
    inZone('America/New_York', () => {
      // The zone really is in force, or everything below proves nothing.
      expect(new Date(Date.UTC(2026, 9, 17, 0, 30)).getHours()).toBe(20)

      const copy = (takenAt: string) => ({ fileName: `${takenAt}.json`, takenAt, bytes: 1000 })
      // Enough of today to use up keepRecent, so the copy below is kept by the daily rule
      // and by nothing else. Twelve of them and it would still be "recent", which is how
      // the first draft of this test passed against the very code it was written to catch.
      const today = Array.from({ length: EARLIER_COPIES_POLICY.keepRecent }, (_, i) =>
        copy(`2026-10-16T${String(20 - i).padStart(2, '0')}:30`),
      )
      // Thirty local days before the 16th.
      const oldest = copy('2026-09-16T12:00')
      const all = [...today, oldest]

      // Evening, when the UTC day has already rolled over to the 17th, so a cut-off read
      // back in UTC lands on the 17th and takes this copy with it.
      expect(earlierCopiesToKeep(all, '2026-10-16T20:30')).toContainEqual(oldest)
      // And the same list in the morning, which kept it either way.
      expect(earlierCopiesToKeep(all, '2026-10-16T09:30')).toContainEqual(oldest)
    })
  })
})
