import { storage } from '@/copy'

import { PersistenceError } from './port'

export type FileVersion = { at: number; size: number }

export function sameFileVersion(a: FileVersion | undefined, b: FileVersion): boolean {
  return a?.at === b.at && a.size === b.size
}

// Downloading bytes never grants permission to replace them. The repository accepts
// a version only after validation and the comparison/adoption decision have succeeded.
export function trackFileVersion() {
  let accepted: FileVersion | undefined
  let downloaded: FileVersion | undefined
  let reading = false
  const accept = (version: FileVersion) => {
    accepted = version
    reading = false
  }
  return {
    beginRead() {
      reading = true
      downloaded = undefined
    },
    read(version: FileVersion) {
      downloaded = version
    },
    accept,
    acceptRead() {
      if (downloaded === undefined)
        throw new PersistenceError('readFailed', storage.file.unreadable)
      accept(downloaded)
    },
    changed(version: FileVersion) {
      return reading || !sameFileVersion(accepted, version)
    },
    assertWritable(version: FileVersion | undefined) {
      if (
        reading ||
        (accepted !== undefined && (version === undefined || !sameFileVersion(accepted, version)))
      )
        throw new PersistenceError('movedOn', storage.file.movedOn, [storage.file.movedOnFix])
    },
  }
}
