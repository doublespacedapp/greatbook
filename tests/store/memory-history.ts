import type { FileAccess } from '@/persistence'
import type { CopyHistory, EarlierCopy } from '@/store'

// Somewhere earlier copies go that is neither a disk nor a browser's storage.
//
// Both real destinations are the same three questions -- write one, list them, read one
// back -- so a Map answers all of them, and every rule about when a copy is taken and
// which are cleared out is tested without a filesystem, a dialog or a database.

export type MemoryHistory = CopyHistory & {
  // What is in it, for a test that would rather assert on the contents than on the list.
  readonly files: Map<string, string>
  // Set to make the next write fail the way a browser does when permission has lapsed.
  failNextWrite: (cause: Error) => void
  // Set to make every write fail until it is set back to undefined: a full disk rather
  // than a moment's refusal.
  failEveryWrite: (cause: Error | undefined) => void
}

export function memoryHistory(
  options: { shownAs?: string; access?: FileAccess; grantOnRequest?: boolean } = {},
): MemoryHistory {
  const files = new Map<string, string>()
  let failing: Error | undefined
  let alwaysFailing: Error | undefined
  let access: FileAccess = options.access ?? 'granted'
  // A teacher who closes the browser's permission prompt without agreeing, which leaves
  // things exactly as they were rather than being a failure.
  const grantOnRequest = options.grantOnRequest ?? true

  const takenAt = (fileName: string): string => {
    const found = /(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\./.exec(fileName)
    if (found === null) return fileName
    const [, day, hour, minute] = found
    return `${String(day)}T${String(hour)}:${String(minute)}`
  }

  return {
    ...(options.shownAs === undefined ? { shownAs: undefined } : { shownAs: options.shownAs }),
    survivesTheBrowser: options.shownAs !== undefined,
    accessTo: () => Promise.resolve(access),
    requestAccess: () => {
      if (grantOnRequest) access = 'granted'
      return Promise.resolve(access)
    },
    write: (fileName, text) => {
      if (alwaysFailing !== undefined) return Promise.reject(alwaysFailing)
      const problem = failing
      if (problem !== undefined) {
        failing = undefined
        return Promise.reject(problem)
      }
      files.set(fileName, text)
      return Promise.resolve()
    },
    list: () =>
      Promise.resolve(
        [...files.entries()].map(([fileName, text]): EarlierCopy => ({
          fileName,
          takenAt: takenAt(fileName),
          bytes: text.length,
        })),
      ),
    read: (fileName) => Promise.resolve(files.get(fileName)),
    remove: (fileName) => {
      files.delete(fileName)
      return Promise.resolve()
    },
    files,
    failNextWrite: (cause) => {
      failing = cause
    },
    failEveryWrite: (cause) => {
      alwaysFailing = cause
    },
  }
}
