import { createStore, del, get, set } from 'idb-keyval'
import { ResultAsync } from 'neverthrow'

import { storage } from '@/copy'

import { type PersistenceError, toPersistenceError } from './port'

// Which file a teacher chose, so opening the app returns to the gradebook they were
// working in instead of asking them to find it again.
//
// Its own database, for the reason earlier-copies.ts gives: a store can only be added to
// an IndexedDB database during a version upgrade, and running one against a database
// that is holding a teacher's only copy of the year is not worth the risk for a
// pointer. A browser file handle survives being stored here because it can be
// structure-cloned, which is also why this cannot live beside the interface
// preferences in localStorage.

const DB_NAME = 'greatbook-file'
const STORE_NAME = 'remembered'
const KEY = 'current'
// Which folder the earlier copies go into, kept beside which gradebook is open, for the
// same reason and in the same store: it is a pointer to something a dialog handed over,
// and a handle can only be kept somewhere that structure-clones it. A second key needs no
// version upgrade, so unlike a second store it costs nothing.
const BACKUP_FOLDER_KEY = 'backupFolder'

export type RememberedFile = {
  handle: FileSystemFileHandle
  // Kept beside the handle because the name is wanted on screen before the app is
  // allowed to touch the handle at all, and because renaming the file leaves the
  // handle's own name stale.
  name: string
}

function store() {
  return createStore(DB_NAME, STORE_NAME)
}

// A record written by an older version of the app, or by something else entirely, is
// treated as nothing rather than trusted into the rest of the app. Only the shape is
// checked: whether the file behind the handle can still be opened is not knowable
// here, and asking is the job of whoever reads it, where a stale or unusable handle
// already surfaces as a gradebook that could not be opened.
function isRememberedFile(value: unknown): value is RememberedFile {
  if (value === null || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  const handle = record['handle']
  return typeof record['name'] === 'string' && handle !== null && typeof handle === 'object'
}

export function readRememberedFile(): ResultAsync<RememberedFile | undefined, PersistenceError> {
  return ResultAsync.fromPromise(
    get<unknown>(KEY, store()),
    toPersistenceError('readFailed', storage.remembered.unreadable),
  ).map((raw) => (isRememberedFile(raw) ? raw : undefined))
}

export function rememberFile(
  handle: FileSystemFileHandle,
  name: string,
): ResultAsync<void, PersistenceError> {
  return ResultAsync.fromPromise(
    set(KEY, { handle, name } satisfies RememberedFile, store()),
    toPersistenceError('writeFailed', storage.remembered.unwritable),
  )
}

export function forgetRememberedFile(): ResultAsync<void, PersistenceError> {
  return ResultAsync.fromPromise(
    del(KEY, store()),
    toPersistenceError('writeFailed', storage.remembered.unclearable),
  )
}

// Which folder the earlier copies of the gradebook go into. A directory handle, like a
// file handle, exists only as an object a dialog handed over: it structure-clones into
// here and cannot be written down as text anywhere, which is why this is a database and
// not a line in localStorage.
//
// Its own key rather than the one a single backup file used to be kept under, so that a
// pointer left by the older shape of this app is never mistaken for a folder.
export async function readRememberedBackupFolderHandle(): Promise<
  FileSystemDirectoryHandle | undefined
> {
  try {
    const raw = await get<unknown>(BACKUP_FOLDER_KEY, store())
    return raw !== null && typeof raw === 'object' ? (raw as FileSystemDirectoryHandle) : undefined
  } catch {
    // A browser refusing site storage, which is the same as never having been told: the
    // copies go into the browser's own storage and the offer of a folder stands.
    return undefined
  }
}

export async function rememberBackupFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    await set(BACKUP_FOLDER_KEY, handle, store())
  } catch {
    // Not being able to remember costs the teacher one click on the next launch.
  }
}

export async function forgetRememberedBackupFolderHandle(): Promise<void> {
  try {
    await del(BACKUP_FOLDER_KEY, store())
  } catch {
    // Nothing depends on this having worked.
  }
}
