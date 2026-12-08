import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository, serializeGradebook } from '@/persistence'
import { createEarlierCopiesStore, createGradebookStore, restoreFromBackup } from '@/store'

import { type MemoryHistory, memoryHistory } from './memory-history'

// The copy kept before the gradebook is replaced wholesale, and what happens when it
// cannot be kept.
//
// Every restore and every piece of work taken up from another computer keeps a copy of
// what is here first. It used to report nothing: a folder that was full, missing, or
// needed permission again meant the replacement went ahead with no copy behind it, and a
// copy already being written for the hourly schedule meant this one was skipped. Now it
// waits -- for the other copy, and when its own cannot be written, for the teacher.

const AT = instant('2026-10-16T14:32:00.000Z')

const full = () => {
  const e = new Error('full')
  e.name = 'QuotaExceededError'
  return e
}

function setup(options: { folder?: MemoryHistory; empty?: boolean; unreadable?: string } = {}) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  if (options.empty !== true) gradebook.getState().replace(buildElementaryGradebook())
  const folder = options.folder ?? memoryHistory({ shownAs: '/Copies' })
  const store = createEarlierCopiesStore({
    gradebook,
    inThisBrowser: memoryHistory(),
    clock: () => AT,
    ...(options.unreadable === undefined
      ? {}
      : { unreadable: () => Promise.resolve(options.unreadable) }),
    support: {
      canChooseFolder: () => true,
      remembered: () => Promise.resolve(folder),
      choose: () => Promise.resolve(folder),
      forget: () => Promise.resolve(),
    },
  })
  return { store, gradebook, folder }
}

// Whether a promise has settled yet, without waiting for it to.
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => {
    done = true
  })
  await new Promise((resolve) => setTimeout(resolve, 10))
  return done
}

describe('keeping a copy before the gradebook is replaced', () => {
  it('keeps one, and lets the replacement go on', async () => {
    const { store, folder } = setup()
    await store.getState().start()

    await store.getState().keepBeforeReplacing()

    expect(folder.files.size).toBe(1)
    expect(store.getState().noCopy).toBeUndefined()
  })

  it('stops and asks when the copy cannot be written, and waits for the answer', async () => {
    const { store, folder } = setup()
    await store.getState().start()
    folder.failEveryWrite(full())

    const keeping = store.getState().keepBeforeReplacing()

    expect(await settled(keeping)).toBe(false)
    expect(store.getState().noCopy?.message).toContain('/Copies')

    store.getState().goAheadAnyway()

    expect(await settled(keeping)).toBe(true)
    expect(store.getState().noCopy).toBeUndefined()
    expect(folder.files.size).toBe(0)
  })

  it('does not ask over one failure, because it tries twice first', async () => {
    const { store, folder } = setup()
    await store.getState().start()
    folder.failNextWrite(full())

    await store.getState().keepBeforeReplacing()

    expect(folder.files.size).toBe(1)
    expect(store.getState().noCopy).toBeUndefined()
  })

  it('goes on once trying again has kept one', async () => {
    const { store, folder } = setup()
    await store.getState().start()
    folder.failEveryWrite(full())
    const keeping = store.getState().keepBeforeReplacing()
    expect(await settled(keeping)).toBe(false)

    // Still failing: the question stays, with the reason as it is now.
    await store.getState().tryAgain()
    expect(await settled(keeping)).toBe(false)
    expect(store.getState().noCopy).toBeDefined()

    folder.failEveryWrite(undefined)
    await store.getState().tryAgain()

    expect(await settled(keeping)).toBe(true)
    expect(folder.files.size).toBe(1)
  })

  it('asks a browser for permission again from Try again, and then keeps one', async () => {
    const folder = memoryHistory({ shownAs: '/Copies', access: 'prompt' })
    const { store } = setup({ folder })
    await store.getState().start()
    expect(store.getState().place.kind).toBe('needsPermission')

    const keeping = store.getState().keepBeforeReplacing()
    expect(await settled(keeping)).toBe(false)

    await store.getState().tryAgain()

    expect(await settled(keeping)).toBe(true)
    expect(folder.files.size).toBe(1)
  })

  it('answers everything waiting on it at once, and asks only one question', async () => {
    const { store, folder } = setup()
    await store.getState().start()
    folder.failEveryWrite(full())

    const first = store.getState().keepBeforeReplacing()
    expect(await settled(first)).toBe(false)
    const second = store.getState().keepBeforeReplacing()
    expect(await settled(second)).toBe(false)

    store.getState().goAheadAnyway()

    expect(await settled(first)).toBe(true)
    expect(await settled(second)).toBe(true)
  })

  it('waits for a copy already being written rather than going on without its own', async () => {
    const { store, folder } = setup()
    await store.getState().start()

    // The hourly copy is under way when the replacement asks for one. It used to be
    // skipped for that, and the restore went ahead behind a copy it had not waited for.
    const hourly = store.getState().takeOneIfDue('asked')
    await store.getState().keepBeforeReplacing()
    await hourly

    expect(folder.files.size).toBe(2)
  })

  it('keeps a saved record that would not open, before a restore writes over it', async () => {
    const record = '{"schemaVersion":999,"what":"a newer version wrote this"}'
    const { store, folder } = setup({ empty: true, unreadable: record })
    await store.getState().start()

    await store.getState().keepBeforeReplacing()

    expect([...folder.files.values()]).toEqual([record])
    expect([...folder.files.keys()][0]).toMatch(/^greatbook-unreadable-/)
  })

  it('does not restore until the teacher has answered', async () => {
    const { store, gradebook, folder } = setup()
    await store.getState().start()
    const before = gradebook.getState().gradebook
    const other = buildElementaryGradebook()
    folder.failEveryWrite(full())

    const restoring = restoreFromBackup(
      gradebook,
      serializeGradebook({ ...other, schoolYear: '2019-20' }),
      () => store.getState().keepBeforeReplacing(),
    )

    expect(await settled(restoring)).toBe(false)
    expect(gradebook.getState().gradebook).toBe(before)

    store.getState().goAheadAnyway()
    await restoring

    expect(gradebook.getState().gradebook?.schoolYear).toBe('2019-20')
  })
})
