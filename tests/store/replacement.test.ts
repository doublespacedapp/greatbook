import { errAsync, ResultAsync } from 'neverthrow'
import { describe, expect, it } from 'vitest'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository, PersistenceError } from '@/persistence'
import { createCopies, createGradebookStore } from '@/store'

function deferred() {
  let finish!: () => void
  const promise = new Promise<void>((resolve) => {
    finish = resolve
  })
  return { promise, finish }
}

describe('persisting a replacement before publication', () => {
  it('holds an explicit destination save until the replacement is committed', async () => {
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    const pending = deferred()
    repository.save = (gb) => ResultAsync.fromSafePromise(pending.promise).andThen(() => save(gb))
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    const destination = createMemoryRepository()
    const copies = createCopies({ gradebook: store })
    copies.keep('deviceFile', destination)
    const candidate = buildSecondaryGradebook()
    const replacing = store.getState().replaceSaved(candidate, store.getState().gradebook)
    const sending = copies.writeAll('closing')
    expect((await destination.load())._unsafeUnwrap()).toBeNull()
    pending.finish()
    await replacing
    await sending
    expect((await destination.load())._unsafeUnwrap()).toEqual(candidate)
  })

  it('keeps the old document visible, locks edits, and makes flush await the same commit', async () => {
    const original = buildElementaryGradebook()
    const candidate = buildSecondaryGradebook()
    const repository = createMemoryRepository(original)
    const save = repository.save.bind(repository)
    const pending = deferred()
    repository.save = (gb) => ResultAsync.fromSafePromise(pending.promise).andThen(() => save(gb))
    const store = createGradebookStore({ repository })
    await store.getState().load()
    const before = store.getState().gradebook
    const replacing = store.getState().replaceSaved(candidate, before)
    const flush = store.getState().flush()
    expect(store.getState().replacementPending).toBe(true)
    expect(store.getState().gradebook).toBe(before)
    for (const edit of [
      () => {
        store.getState().rename('during write')
      },
      () => {
        store.getState().commit((gb) => {
          gb.meta.name = 'during write'
        })
      },
      () => {
        store.getState().undo()
      },
      () => {
        store.getState().replace(candidate)
      },
    ])
      expect(edit).toThrow(PersistenceError)
    expect((await repository.load())._unsafeUnwrap()).toEqual(original)
    pending.finish()
    expect((await replacing).isOk()).toBe(true)
    expect((await flush)._unsafeUnwrap()?.document).toBe(candidate)
    expect(store.getState().gradebook).toBe(candidate)
    expect(store.getState().replacementPending).toBe(false)
    expect((await repository.load())._unsafeUnwrap()).toEqual(candidate)
  })

  it.each(['returned', 'thrown'])(
    'retains the document and undo history after a %s write failure',
    async (kind) => {
      const repository = createMemoryRepository()
      const store = createGradebookStore({ repository })
      store.getState().replace(buildElementaryGradebook())
      store.getState().commit((gb) => {
        gb.meta.name = 'Edited'
      })
      await store.getState().flush()
      const before = store.getState()
      const failure = new PersistenceError('writeFailed', 'disk full')
      repository.save = () => {
        if (kind === 'thrown') throw failure
        return errAsync(failure)
      }
      const result = await store
        .getState()
        .replaceSaved(buildSecondaryGradebook(), before.gradebook)
      expect(result._unsafeUnwrapErr()).toBe(failure)
      expect(store.getState().gradebook).toBe(before.gradebook)
      expect(store.getState().history).toBe(before.history)
      expect(store.getState().saveStatus).toBe(before.saveStatus)
      expect(store.getState().replacementPending).toBe(false)
      expect((await repository.load())._unsafeUnwrap()).toEqual(before.gradebook)
      store.getState().undo()
      expect(store.getState().gradebook?.meta.name).not.toBe('Edited')
    },
  )

  it('waits for an older autosave and writes the replacement last', async () => {
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    const oldWrite = deferred()
    let writes = 0
    repository.save = (gb) => {
      writes += 1
      return writes === 1
        ? ResultAsync.fromSafePromise(oldWrite.promise).andThen(() => save(gb))
        : save(gb)
    }
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    const before = store.getState().gradebook
    const autosave = store.getState().flush()
    const candidate = buildSecondaryGradebook()
    const replacing = store.getState().replaceSaved(candidate, before)
    expect(writes).toBe(1)
    oldWrite.finish()
    expect((await replacing).isOk()).toBe(true)
    expect((await autosave)._unsafeUnwrap()?.document).toBe(candidate)
    expect(writes).toBe(2)
    expect((await repository.load())._unsafeUnwrap()).toEqual(candidate)
    expect(store.getState().gradebook).toBe(candidate)
  })
})
