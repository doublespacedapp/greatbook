import { createStore, del, get, set } from 'idb-keyval'

import { storage } from '@/copy'
import type { Instant } from '@/domain/dates'
import { toPersistenceError } from './port'

// What this computer last put in Google Drive, and when.
//
// Drive gives every write a revision, so a copy sitting there is either the one this
// computer put there or one that came from somewhere else, and those want opposite
// answers. Equal to what is recorded here, this computer's work is strictly the newer of
// the two and the write goes ahead without asking. Different, another computer wrote it
// and there is a real disagreement.
//
// Kept on the device rather than in memory, because otherwise every reopening would be
// the ambiguous case and the teacher would be asked a question the app could have
// answered by itself.

const DB_NAME = 'greatbook-drive'
const STORE_NAME = 'mark'

export type DriveMark = {
  fileId: string
  headRevisionId: string
  seenAt: Instant
  // Another computer's write that this one's upload landed on top of, in the moment
  // between checking the file and sending it. Its work is still in Drive's history under
  // this revision and nowhere else, so it is what the next read takes up. Kept on the
  // device with the rest of the mark, so a teacher closing the app before that read does
  // not lose track of it.
  missedRevisionId?: string
  // The upload from here that landed on top of it, and when. Taking up the missed revision
  // leaves this computer holding this one plus that one, and nothing written after either:
  // this is what a read of the missed revision marks as seen, never whatever is newest.
  ownRevisionId?: string
  ownAt?: Instant
  // An upload completed, but its collision check has not been verified yet.
  pendingVerification?: {
    checkedRevisionId: string
    uploadedRevisionId: string
    uploadedAt: Instant
  }
}

export type DriveMarkStore = {
  read: (fileId: string) => Promise<DriveMark | undefined>
  write: (mark: DriveMark) => Promise<void>
  forget: (fileId: string) => Promise<void>
}

// Kept per file id, so moving a gradebook to a different one in Drive cannot be measured
// against a mark that describes the old one.
export function createDriveMarkStore(): DriveMarkStore {
  const store = createStore(DB_NAME, STORE_NAME)
  return {
    // The record may identify overwritten work awaiting recovery. Failure to read it
    // must not be treated as having no unresolved revision.
    read: async (fileId) => {
      try {
        return await get<DriveMark>(fileId, store)
      } catch (cause) {
        throw toPersistenceError('readFailed', storage.drive.recordUnreadable)(cause)
      }
    },
    write: async (mark) => {
      try {
        await set(mark.fileId, mark, store)
      } catch (cause) {
        throw toPersistenceError('writeFailed', storage.drive.recordUnwritable)(cause)
      }
    },
    forget: async (fileId) => {
      try {
        await del(fileId, store)
      } catch {
        // Same again: nothing here is worth failing a save over.
      }
    },
  }
}

export function createMemoryDriveMarkStore(initial?: DriveMark): DriveMarkStore {
  const marks = new Map<string, DriveMark>()
  if (initial !== undefined) marks.set(initial.fileId, initial)
  return {
    read: (fileId) => Promise.resolve(marks.get(fileId)),
    write: (mark) => {
      marks.set(mark.fileId, mark)
      return Promise.resolve()
    },
    forget: (fileId) => {
      marks.delete(fileId)
      return Promise.resolve()
    },
  }
}
