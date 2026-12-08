import { createStore, del, get, set } from 'idb-keyval'
import { ResultAsync } from 'neverthrow'

import { storage } from '@/copy'
import type { Gradebook } from '@/domain/schema'

import { canonicalJson } from '@/domain/canonical'
import { type PersistenceError, toPersistenceError } from './port'

// The last copy the teacher's file and this computer were known to agree on.
//
// Without it, "the file and the copy here are different" is all the app can tell, and
// that one fact covers three situations that want opposite answers: the file has moved
// on and should be opened, this computer has moved on and should be saved, or both have
// and the teacher has to choose. Guessing wrong in the first two cases either loses an
// afternoon's marking or stops a teacher who has done nothing wrong.
//
// With it, each case is a plain comparison. Whichever side still matches what the two
// last agreed on is the side that has not changed, so the other one is the one to keep.
// If neither matches, both have changed and only then is it a conflict.
//
// It also gives a deletion a shape. A student who is absent from one copy is either one
// the other computer added or one this computer removed, and those are indistinguishable
// until there is a record of what used to be there.

// Its own database, for the reason earlier-copies.ts gives: IndexedDB only creates a store
// during a version upgrade, so adding one to the database holding a teacher's only copy
// of the year would mean a version bump against exactly the wrong data.
const DB_NAME = 'greatbook-base'
const STORE_NAME = 'base'

// One record per place a copy is kept in, because each pairing agreed separately: the
// copy in a file and the copy in Drive can each be up to date or behind independently of
// the other, and one shared record would answer for whichever was written last.
//
// Turning a place off clears its record. A copy the two never agreed on is worse than no
// record at all, because it would make a first meeting look like a settled one.

export type BaseDocumentStore = {
  // The agreed copy as canonical text, or undefined when these two have never met.
  read(): ResultAsync<string | undefined, PersistenceError>
  write(gradebook: Gradebook): ResultAsync<void, PersistenceError>
  clear(): ResultAsync<void, PersistenceError>
}

export function createBaseDocumentStore(key: string): BaseDocumentStore {
  const store = createStore(DB_NAME, STORE_NAME)
  return {
    read() {
      return ResultAsync.fromPromise(
        get<string>(key, store),
        toPersistenceError('readFailed', storage.base.unreadable),
      )
    },
    write(gradebook) {
      return ResultAsync.fromPromise(
        set(key, canonicalJson(gradebook), store),
        toPersistenceError('writeFailed', storage.base.unwritable),
      )
    },
    clear() {
      return ResultAsync.fromPromise(
        del(key, store),
        toPersistenceError('writeFailed', storage.base.unclearable),
      )
    },
  }
}

// Held in memory, for tests and for a platform with nowhere to keep it. Losing the
// record is always safe: it costs a question the app could have answered itself, never
// a teacher's work.
export function createMemoryBaseDocumentStore(initial?: string): BaseDocumentStore {
  let agreed = initial
  return {
    read: () => ResultAsync.fromSafePromise(Promise.resolve(agreed)),
    write: (gradebook) => {
      agreed = canonicalJson(gradebook)
      return ResultAsync.fromSafePromise(Promise.resolve(undefined))
    },
    clear: () => {
      agreed = undefined
      return ResultAsync.fromSafePromise(Promise.resolve(undefined))
    },
  }
}
