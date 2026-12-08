import { ResultAsync, errAsync } from 'neverthrow'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/domain/canonical'
import { buildElementaryGradebook } from '@/domain/fixtures'
import {
  createFileRepository,
  createMemoryBaseDocumentStore,
  createMemoryRepository,
  serializeGradebook,
  PersistenceError,
} from '@/persistence'
import { adoptComparedDocument, drainWorkingCopy } from '@/store/document-coordinator'
import { createGradebookStore, restoreFromBackup } from '@/store'

describe('the working-copy barrier', () => {
  it('reports an unexpected repository exception and permits a retry', async () => {
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    repository.save = () => {
      throw new Error('Interrupted write')
    }
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    expect((await drainWorkingCopy(store))._unsafeUnwrapErr().message).toBe('Interrupted write')
    expect(store.getState().saveStatus.kind).toBe('failed')
    repository.save = save
    expect((await drainWorkingCopy(store)).isOk()).toBe(true)
  })

  it('returns the exact committed document', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository() })
    store.getState().replace(buildElementaryGradebook())
    const saved = await drainWorkingCopy(store)
    expect(saved._unsafeUnwrap()?.document).toBe(store.getState().gradebook)
  })

  it('returns a failure when flush resolves after a refused write', async () => {
    const repository = createMemoryRepository()
    const error = new PersistenceError('writeFailed', 'Disk full')
    repository.save = () => errAsync(error)
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    expect((await drainWorkingCopy(store))._unsafeUnwrapErr()).toBe(error)
  })
})

async function compared(acknowledgmentError?: PersistenceError, agreementError?: PersistenceError) {
  const original = buildElementaryGradebook()
  const remote = structuredClone(original)
  remote.meta.name = 'Remote work'
  const shadow = createMemoryRepository(original)
  const store = createGradebookStore({ repository: shadow })
  await store.getState().load()
  const file = {
    name: 'gradebook.json',
    read: () => Promise.resolve(serializeGradebook(remote)),
    write: () => Promise.resolve(),
    markAsSeen: () =>
      acknowledgmentError === undefined ? Promise.resolve() : Promise.reject(acknowledgmentError),
  }
  const base = createMemoryBaseDocumentStore(canonicalJson(original))
  if (agreementError !== undefined) base.write = () => errAsync(agreementError)
  const repository = createFileRepository({
    file,
    shadow,
    base,
  })
  if (repository.whatIsThere === undefined) throw new Error('missing comparison')
  const found = (await repository.whatIsThere())._unsafeUnwrap()
  return { store, shadow, found, original, remote, repository }
}

describe('coordinated incoming documents', () => {
  it.each(['acceptance', 'agreement'])(
    'keeps a successful local commit when destination %s fails',
    async (stage) => {
      const failure = new PersistenceError('writeFailed', 'Could not record agreement')
      const { store, shadow, found, remote } = await compared(
        stage === 'acceptance' ? failure : undefined,
        stage === 'agreement' ? failure : undefined,
      )
      const result = await adoptComparedDocument(store, found, store.getState().gradebook)
      const receipt = result._unsafeUnwrap()
      expect(receipt.acknowledgmentError).toBe(failure)
      expect(store.getState().gradebook).toEqual(remote)
      expect((await shadow.load())._unsafeUnwrap()).toEqual(remote)
      expect(store.getState().saveStatus.kind).toBe('saved')
      expect(store.getState().replacementPending).toBe(false)
    },
  )

  it('reports an agreement-write failure as a destination failure after saving locally', async () => {
    const failure = new PersistenceError('writeFailed', 'agreement storage full')
    const { repository, shadow, remote } = await compared(undefined, failure)
    expect((await repository.save(remote))._unsafeUnwrapErr()).toBe(failure)
    expect((await shadow.load())._unsafeUnwrap()).toEqual(remote)
  })

  it('rejects a stale comparison before it can write anything', async () => {
    const { store, shadow, found, original } = await compared()
    const expected = store.getState().gradebook
    store.getState().rename('New local edit')
    const edited = store.getState().gradebook
    const result = await adoptComparedDocument(store, found, expected)
    expect(result._unsafeUnwrapErr().kind).toBe('movedOn')
    expect(store.getState().gradebook).toBe(edited)
    expect((await shadow.load())._unsafeUnwrap()).toEqual(original)
  })

  it('serializes adoption against restore and another incoming document', async () => {
    const { store, shadow, found, original, remote } = await compared()
    const save = shadow.save.bind(shadow)
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    let writes = 0
    shadow.save = (gb) => {
      writes += 1
      return ResultAsync.fromSafePromise(pending).andThen(() => save(gb))
    }
    const expected = store.getState().gradebook
    const first = adoptComparedDocument(store, found, expected)
    const second = await adoptComparedDocument(store, found, expected)
    expect(second._unsafeUnwrapErr().kind).toBe('unavailable')
    const restoring = await restoreFromBackup(store, serializeGradebook(original), () =>
      Promise.resolve(),
    )
    expect(restoring._unsafeUnwrapErr().kind).toBe('unavailable')
    expect(store.getState().gradebook).toBe(expected)
    expect(writes).toBe(1)
    finish()
    expect((await first).isOk()).toBe(true)
    expect((await shadow.load())._unsafeUnwrap()).toEqual(remote)
    expect(store.getState().gradebook).toEqual(remote)
    expect(writes).toBe(1)
    expect(store.getState().replacementPending).toBe(false)
  })
})
