import { createStore, get, getMany } from 'idb-keyval'
import { ResultAsync, errAsync, okAsync } from 'neverthrow'

import { storage } from '@/copy'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'

import { isLegacyDocument, upgradeLegacyDocument } from './legacy'
import { migrate } from './migrations'
import { type GradebookRepository, PersistenceError, toPersistenceError } from './port'

const DB_NAME = 'greatbook'
const STORE_NAME = 'documents'
export const GRADEBOOK_KEY = 'greatbook'

// Whole-document snapshots in IndexedDB. Querying happens in memory, so one key is
// enough. A record that cannot be read is an error, never a silently empty gradebook:
// the app stops on a screen that offers a backup, and because it never reaches the
// store, autosave cannot overwrite whatever is there -- until a backup is restored over
// it, which is why that restore keeps a copy of the record first: see
// readUnreadableRecord.
export function createIndexedDbRepository(key: string = GRADEBOOK_KEY): GradebookRepository {
  const store = createStore(DB_NAME, STORE_NAME)
  const generationKey = `${key}:generation`
  let observed = 0
  // Checking the generation and committing happen in the same read/write
  // transaction. A stale tab cannot pass a check and overwrite a newer commit.
  const write = (gradebook: Gradebook | null): Promise<void> =>
    store(
      'readwrite',
      (rows) =>
        new Promise<void>((resolve, reject) => {
          const transaction = rows.transaction
          transaction.oncomplete = () => {
            observed += 1
            resolve()
          }
          transaction.onabort = transaction.onerror = () => {
            reject(
              transaction.error ?? new PersistenceError('writeFailed', storage.device.unwritable),
            )
          }
          const request = rows.get(generationKey)
          request.onsuccess = () => {
            if ((request.result ?? 0) !== observed) {
              reject(new PersistenceError('movedOn', storage.device.changedElsewhere))
              transaction.abort()
              return
            }
            if (gradebook === null) rows.delete(key)
            else rows.put(gradebook, key)
            rows.put(observed + 1, generationKey)
          }
        }),
    )
  return {
    load() {
      return ResultAsync.fromPromise(
        getMany<unknown>([key, generationKey], store),
        toPersistenceError('readFailed', storage.device.unreadable),
      ).andThen(([raw, generation]) => {
        observed = typeof generation === 'number' ? generation : 0
        if (raw === undefined) return okAsync(null)
        const doc = isLegacyDocument(raw)
          ? upgradeLegacyDocument(raw as Record<string, unknown>)
          : raw
        return migrate(doc)
          .andThen((migrated) =>
            parseGradebook(migrated).mapErr(
              (e) =>
                new PersistenceError(
                  'invalid',
                  storage.device.unusable,
                  e.issues.map((i) => i.message),
                ),
            ),
          )
          .match(
            (gb) => okAsync<Gradebook | null, PersistenceError>(gb),
            (e) => errAsync<Gradebook | null, PersistenceError>(e),
          )
      })
    },
    save(gradebook) {
      return ResultAsync.fromPromise(
        write(gradebook),
        toPersistenceError('writeFailed', storage.device.unwritable),
      )
    },
    clear() {
      return ResultAsync.fromPromise(
        write(null),
        toPersistenceError('writeFailed', storage.device.unclearable),
      )
    },
  }
}

// The saved record as text, exactly as it is, without reading it as a gradebook.
//
// For the one moment a record that would not open is about to be written over: a restore
// from the screen that says it could not be read. Autosave writes the restored gradebook
// to this same key, so without a copy of this the record is gone, and it may be the only
// place the teacher's work still is. Undefined when there is no record at all.
export async function readUnreadableRecord(
  key: string = GRADEBOOK_KEY,
): Promise<string | undefined> {
  const raw = await get<unknown>(key, createStore(DB_NAME, STORE_NAME))
  return raw === undefined ? undefined : JSON.stringify(raw)
}

// For tests and the demo: the same contract, nothing durable.
export function createMemoryRepository(initial: Gradebook | null = null): GradebookRepository & {
  current(): Gradebook | null
} {
  let value = initial
  return {
    current: () => value,
    load: () => okAsync(value),
    save: (gb) => {
      value = gb
      return okAsync(undefined)
    },
    clear: () => {
      value = null
      return okAsync(undefined)
    },
  }
}
