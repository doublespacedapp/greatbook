import { describe, expect, it } from 'vitest'
import { errAsync, ResultAsync } from 'neverthrow'

import { type Gradebook, SCHEMA_VERSION } from '@/domain/schema'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository, PersistenceError } from '@/persistence'
import {
  createGradebookStore,
  daysSinceBackup,
  noteBackupTaken,
  prepareBackup,
  restoreFromBackup,
  startOver,
} from '@/store'

describe('backups', () => {
  it('checkpoints the current gradebook before starting over and persists the new one', async () => {
    const repository = createMemoryRepository()
    const store = createGradebookStore({ repository })
    const original = buildElementaryGradebook()
    store.getState().replace(original)
    let kept: Gradebook | null = null
    const result = await startOver(
      store,
      { startYear: 2030, teachingShape: original.teachingShape },
      () => {
        kept = store.getState().gradebook
        return Promise.resolve()
      },
    )
    expect(kept).toBe(original)
    expect(result.isOk()).toBe(true)
    expect(Object.keys(store.getState().gradebook?.students ?? {})).toHaveLength(0)
    expect((await repository.load())._unsafeUnwrap()).toEqual(store.getState().gradebook)
  })

  it('does not start over during an active restore', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository() })
    let finish!: () => void
    const checkpoint = new Promise<void>((resolve) => {
      finish = resolve
    })
    const restoring = restoreFromBackup(
      store,
      JSON.stringify(buildElementaryGradebook()),
      () => checkpoint,
    )
    const resetting = await startOver(
      store,
      { startYear: 2030, teachingShape: 'oneClassManySubjects' },
      () => Promise.resolve(),
    )
    expect(resetting.isErr()).toBe(true)
    expect(store.getState().gradebook).toBeNull()
    finish()
    expect((await restoring).isOk()).toBe(true)
  })

  it('waits for local persistence before reporting a restore as complete', async () => {
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    repository.save = (gb) => ResultAsync.fromSafePromise(pending).andThen(() => save(gb))
    const store = createGradebookStore({ repository })
    let completed = false
    const restored = restoreFromBackup(store, JSON.stringify(buildElementaryGradebook()), () =>
      Promise.resolve(),
    ).then((result) => {
      completed = true
      return result
    })
    await Promise.resolve()
    expect(completed).toBe(false)
    expect((await repository.load())._unsafeUnwrap()).toBeNull()
    finish()
    expect((await restored).isOk()).toBe(true)
    expect((await repository.load())._unsafeUnwrap()).toEqual(store.getState().gradebook)
    expect(store.getState().saveStatus.kind).toBe('saved')
  })

  it('reports a failed local save and leaves the original active for retry', async () => {
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    repository.save = () => errAsync(new PersistenceError('writeFailed', 'disk full'))
    const store = createGradebookStore({ repository })
    const original = buildSecondaryGradebook()
    store.getState().replace(original)
    const candidate = buildElementaryGradebook()
    const result = await restoreFromBackup(store, JSON.stringify(candidate), () =>
      Promise.resolve(),
    )
    expect(result._unsafeUnwrapErr().message).toBe('disk full')
    expect(store.getState().gradebook).toBe(original)
    expect(store.getState().replacementPending).toBe(false)
    repository.save = save
    expect(
      (await restoreFromBackup(store, JSON.stringify(candidate), () => Promise.resolve())).isOk(),
    ).toBe(true)
    expect((await repository.load())._unsafeUnwrap()).toEqual(candidate)
  })

  it('rejects overlapping restores and releases the guard after a checkpoint failure', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository() })
    const text = JSON.stringify(buildElementaryGradebook())
    let reject!: (cause: Error) => void
    const checkpoint = new Promise<void>((_resolve, fail) => {
      reject = fail
    })
    const first = restoreFromBackup(store, text, () => checkpoint)
    let checkpoints = 0
    const keep = () => {
      checkpoints += 1
      return Promise.resolve()
    }
    expect((await restoreFromBackup(store, text, keep)).isErr()).toBe(true)
    expect(checkpoints).toBe(0)
    reject(new PersistenceError('writeFailed', 'checkpoint failed'))
    expect((await first)._unsafeUnwrapErr().message).toBe('checkpoint failed')
    expect(store.getState().gradebook).toBeNull()
    expect((await restoreFromBackup(store, text, keep)).isOk()).toBe(true)
  })

  it('prepares a named backup and records that it was taken without an undo step', () => {
    const store = createGradebookStore({
      repository: createMemoryRepository(),
      clock: () => instant('2026-10-16T12:00:00.000Z'),
    })
    store.getState().replace(buildElementaryGradebook())
    const file = prepareBackup(store)
    // The time as well as the day, so two backups in one afternoon are two files.
    expect(file?.fileName).toMatch(/^greatbook-2026-27-\d{4}-\d{2}-\d{2}-\d{4}\.greatbook\.json$/)
    expect(JSON.parse(file?.text ?? '{}')).toMatchObject({ schemaVersion: SCHEMA_VERSION })
    noteBackupTaken(store)
    expect(store.getState().gradebook?.meta.lastBackupAt).toBe('2026-10-16T12:00:00.000Z')
    expect(store.getState().canUndo()).toBe(false)
  })

  it('restores from backup text and rejects bad text', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository() })
    const gb = buildElementaryGradebook()
    const noCopy = () => Promise.resolve()
    expect((await restoreFromBackup(store, JSON.stringify(gb), noCopy)).isOk()).toBe(true)
    expect(store.getState().gradebook).toEqual(gb)
    expect((await restoreFromBackup(store, 'nope', noCopy)).isErr()).toBe(true)
    expect(store.getState().gradebook).toEqual(gb)
  })

  it('keeps a copy of what it is about to replace, and only for a file that opens', async () => {
    // replace() empties the undo history and the restored document is autosaved out to
    // every place within half a second, so this copy is the only way back to the marking
    // that was on screen a moment ago.
    const store = createGradebookStore({ repository: createMemoryRepository() })
    store.getState().replace(buildElementaryGradebook())
    const before = store.getState().gradebook

    const kept: Gradebook[] = []
    const keepACopyFirst = () => {
      const now = store.getState().gradebook
      if (now !== null) kept.push(now)
      return Promise.resolve()
    }

    const other = buildSecondaryGradebook()
    expect((await restoreFromBackup(store, JSON.stringify(other), keepACopyFirst)).isOk()).toBe(
      true,
    )
    // Taken before the replacement, so it is this morning and not the file just restored.
    expect(kept).toHaveLength(1)
    expect(kept[0]).toEqual(before)

    // And a file that will not open costs nothing: no copy, and the document stands.
    expect((await restoreFromBackup(store, 'nope', keepACopyFirst)).isErr()).toBe(true)
    expect(kept).toHaveLength(1)
  })

  it('counts days since the last backup', () => {
    const gb = buildElementaryGradebook()
    expect(daysSinceBackup(gb, new Date('2026-10-20T00:00:00Z'))).toBeUndefined()
    const backed = {
      ...gb,
      meta: { ...gb.meta, lastBackupAt: instant('2026-10-01T00:00:00.000Z') },
    }
    expect(daysSinceBackup(backed, new Date('2026-10-20T00:00:00Z'))).toBe(19)
  })

  it('preserves edits made while the recovery checkpoint is being written', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository() })
    store.getState().replace(buildElementaryGradebook())
    const before = store.getState().gradebook
    let finish!: () => void
    const checkpoint = new Promise<void>((resolve) => {
      finish = resolve
    })
    const restoring = restoreFromBackup(
      store,
      JSON.stringify(buildSecondaryGradebook()),
      () => checkpoint,
    )
    store.getState().rename('New work during recovery')
    const edited = store.getState().gradebook
    expect(edited === before).toBe(false)
    finish()
    expect((await restoring)._unsafeUnwrapErr().kind).toBe('movedOn')
    expect(store.getState().gradebook === edited).toBe(true)
  })
})
