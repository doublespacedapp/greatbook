import { mkdir, readDir, readTextFile, remove, stat, writeTextFile } from '@tauri-apps/plugin-fs'
import { open } from '@tauri-apps/plugin-dialog'
import { join } from '@tauri-apps/api/path'

import { appFolderFor } from './app-folder'
import type { FileAccess } from './browser-file'

// A folder backups are written into, rather than one file they are written over.
//
// A file is one file. Writing a second backup under a different name needs somewhere to
// put it, so every backup being its own dated file -- which is what makes a history
// rather than a single current copy -- means a folder and nothing less. That is the whole
// reason this exists beside the rest of the file handling.
//
// The cost is a second kind of permission in a browser: choosing a folder is its own
// prompt, separate from choosing a file, and Chrome and Edge are the only browsers that
// offer it at all. Where it cannot be had, backups stay ordinary downloads, which every
// browser can do and which land in the teacher's Downloads folder under the same dated
// names.

export type BackupInFolder = {
  fileName: string
  // From the name rather than from the filesystem, because that is the one thing both
  // platforms agree on and the name is what the teacher sorts by anyway.
  takenAt: string
  // Needed because how much room the history is allowed to take is part of the rule
  // that decides which copies are kept, and a gradebook the size of a school's year
  // should not fill a folder with its own past.
  bytes: number
}

export type BackupFolder = {
  // What to show the teacher: a whole path where the platform will say one, and the
  // folder's own name where it will not.
  readonly shownAs: string
  accessTo: () => Promise<FileAccess>
  requestAccess: () => Promise<FileAccess>
  write: (fileName: string, text: string) => Promise<void>
  // Every backup already there, so old ones can be cleared out. Anything that is not one
  // of this app's backups is ignored rather than counted or deleted: it is the teacher's
  // folder and may hold whatever they like.
  list: () => Promise<readonly BackupInFolder[]>
  // One of them back, for putting a copy back. Nothing when it is not there any more,
  // which is the ordinary answer for a folder the teacher can tidy up themselves.
  read: (fileName: string) => Promise<string | undefined>
  remove: (fileName: string) => Promise<void>
}

// greatbook-2026-27-2026-10-16-1432.greatbook.json
//
// Either spelling on either end, because a folder a teacher has been backing up to for a
// term holds files written before the app was renamed to Greatbook, and a pattern that
// stopped recognizing them would quietly stop counting them as backups: they would not be
// listed to restore from, and the pruning that keeps the folder tidy would leave them
// there for good. Nothing writes the old spelling any more.
// The counter on the end is optional, and has to be, because a copy that carries one is
// still a copy taken at that minute. Two asked for inside one minute would otherwise be
// one file -- the name only goes to the minute and a write truncates -- so the second is
// named with a counter instead. Left out of this pattern it would read as a file the app
// did not write: listed with its own name where the time should be, sorted as the oldest
// thing in the folder, and so the first thing cleared out. The copy kept to protect a
// restore would have been the next one deleted.
const BACKUP_PATTERN =
  /^(?:great|grade)book-.*-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(?:-\d+)?\.(?:great|grade)book\.json$/

export function backupTakenAt(fileName: string): string | undefined {
  const found = BACKUP_PATTERN.exec(fileName)
  if (found === null) return undefined
  const [, day, hour, minute] = found
  return `${String(day)}T${String(hour)}:${String(minute)}`
}

// --- The Windows and macOS app, where a folder is a path and needs no permission ---

const FOLDER_FILTERS = { directory: true, multiple: false } as const

export async function pickBackupFolderPath(): Promise<string | undefined> {
  const chosen = await open(FOLDER_FILTERS)
  return typeof chosen === 'string' ? chosen : undefined
}

// The app's own folder, used when the teacher has not chosen one. It is what makes
// backups need no setting up at all here.
//
// Only the default. A folder the teacher picked is remembered and wins over this, so
// changing where this points moves nobody who has said where they want their copies.
export async function defaultBackupFolderPath(): Promise<string | undefined> {
  try {
    const own = await appFolderFor('backups')
    await mkdir(own, { recursive: true }).catch(() => undefined)
    return own
  } catch {
    return undefined
  }
}

// Nothing when the platform will not say, which counts the file as costing nothing. The
// alternative is refusing to clear anything out because one size could not be read, and
// a history that never shrinks is the worse of the two failures.
async function bytesAt(path: string): Promise<number> {
  try {
    return (await stat(path)).size
  } catch {
    return 0
  }
}

export function backupFolderAtPath(folder: string): BackupFolder {
  return {
    shownAs: folder,
    // A path is a path: nothing takes it away again, so there is nothing to ask about.
    accessTo: () => Promise.resolve('granted'),
    requestAccess: () => Promise.resolve('granted'),
    write: async (fileName, text) => {
      await mkdir(folder, { recursive: true }).catch(() => undefined)
      await writeTextFile(await join(folder, fileName), text)
    },
    list: async () => {
      const entries = await readDir(folder)
      const ours = entries.filter(
        (entry) => entry.isFile && backupTakenAt(entry.name) !== undefined,
      )
      // One question per file, which is what a filesystem costs to ask about a size. Only
      // asked when the history is being drawn or cleared out, never while anyone types.
      return Promise.all(
        ours.map(async (entry) => ({
          fileName: entry.name,
          takenAt: backupTakenAt(entry.name) ?? '',
          bytes: await bytesAt(await join(folder, entry.name)),
        })),
      )
    },
    read: async (fileName) => {
      try {
        return await readTextFile(await join(folder, fileName))
      } catch {
        return undefined
      }
    },
    remove: async (fileName) => {
      await remove(await join(folder, fileName)).catch(() => undefined)
    },
  }
}

// --- A browser, where a folder is a handle whose permission can lapse ---

type DirectoryPickerWindow = typeof globalThis & {
  showDirectoryPicker?: (options?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}

type PermissionedDirectory = FileSystemDirectoryHandle & {
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FileAccess>
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FileAccess>
  // Named here because the browser has it and the type shipped with TypeScript does not
  // yet. A local description of what is really called, rather than an assertion onto the
  // global type, for the reason browser-file gives about lying in the global scope.
  keys?: () => AsyncIterableIterator<string>
}

export function backupFolderPickerAvailable(): boolean {
  return typeof (globalThis as DirectoryPickerWindow).showDirectoryPicker === 'function'
}

export async function pickBackupFolderHandle(): Promise<FileSystemDirectoryHandle | undefined> {
  const picker = (globalThis as DirectoryPickerWindow).showDirectoryPicker
  if (picker === undefined) return undefined
  try {
    return await picker({ mode: 'readwrite' })
  } catch {
    // A teacher who closed the dialog, which is not a failure and not worth a word.
    return undefined
  }
}

async function bytesIn(handle: FileSystemDirectoryHandle, fileName: string): Promise<number> {
  try {
    return (await (await handle.getFileHandle(fileName)).getFile()).size
  } catch {
    return 0
  }
}

export function backupFolderAtHandle(handle: FileSystemDirectoryHandle): BackupFolder {
  const permissioned = handle as PermissionedDirectory
  return {
    // A browser will not say where the folder is, only what it is called, exactly as it
    // will not say where a file is. Shown as the name and nothing invented around it.
    shownAs: handle.name,
    accessTo: async () => {
      try {
        return (await permissioned.queryPermission?.({ mode: 'readwrite' })) ?? 'prompt'
      } catch {
        return 'denied'
      }
    },
    requestAccess: async () => {
      try {
        return (await permissioned.requestPermission?.({ mode: 'readwrite' })) ?? 'denied'
      } catch {
        return 'denied'
      }
    },
    write: async (fileName, text) => {
      const file = await handle.getFileHandle(fileName, { create: true })
      const writable = await file.createWritable({ keepExistingData: false })
      try {
        await writable.write(text)
        await writable.close()
      } catch (cause) {
        await writable.abort().catch(() => undefined)
        throw cause
      }
    },
    list: async () => {
      const found: BackupInFolder[] = []
      const names = permissioned.keys?.()
      if (names === undefined) return found
      for await (const name of names) {
        const takenAt = backupTakenAt(name)
        if (takenAt === undefined) continue
        found.push({ fileName: name, takenAt, bytes: await bytesIn(handle, name) })
      }
      return found
    },
    read: async (fileName) => {
      try {
        const file = await handle.getFileHandle(fileName)
        return await (await file.getFile()).text()
      } catch {
        return undefined
      }
    },
    remove: async (fileName) => {
      await handle.removeEntry(fileName).catch(() => undefined)
    },
  }
}
