import { open, save } from '@tauri-apps/plugin-dialog'
import {
  exists,
  mkdir,
  readTextFile,
  remove,
  rename,
  stat,
  writeTextFile,
} from '@tauri-apps/plugin-fs'
import { dirname, join } from '@tauri-apps/api/path'

import { storage } from '@/copy'

import { appFolder } from './app-folder'
import { type Renamed, withGradebookExtension } from './file'
import type { CheckableFile, SeenableFile, FilePurpose } from './file-repository'
import { trackFileVersion, sameFileVersion } from './file-version'
import { PersistenceError, type SinceLastSeen } from './port'

// The file is not where the app left it, which a check reports rather than raises: the
// next write says the same thing where a teacher can be told what to do about it.
const notWhereItWas = (): PersistenceError =>
  new PersistenceError('readFailed', storage.file.notWhereItWas)

// A gradebook kept in a file on disk, in the Windows and macOS app.
//
// This is the plainest of the three places a gradebook can live, and the reason the
// desktop app is worth having: a path is a path. There is no permission that lapses
// when a window closes, no storage a browser may reclaim, and nothing keyed to an
// address that could change. The file stays where the teacher put it until they move
// it, which is why nothing here has to ask for access.

// True inside the desktop app. Answered from the object the shell puts on the window
// rather than by importing a helper, so a browser build never resolves anything out
// of the desktop packages to decide this.
export function runningInDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

// Where a gradebook goes when nobody has said where, and where its backups go.
//
// The app on Windows and Mac can answer both of these by itself, and so it should. A
// teacher opening a gradebook for the first time has nothing to decide, and both answers
// are whole paths, so they can go and find the files afterwards.
//
// A browser can answer neither. It will not write anywhere without a person clicking
// through a dialog first, and it will not say where that was afterwards. That is the whole
// of why this pair lives here and not beside the browser's own file support.

// The app's own folder, not Documents.
//
// Documents was the obvious answer and the wrong one. macOS protects it: the first time
// an app writes there, the system asks the person whether to allow it, and an app that
// has not been signed with a certificate Apple issued has no stable identity for that
// answer to be remembered against. The copy on this computer is written on every change,
// so the result was a teacher being asked for permission over and over while they typed.
//
// This folder is not protected, so nothing is ever asked. What it costs is that the
// gradebook is somewhere a teacher would not have thought to look, which is why Settings
// shows the whole path and offers to move it. Choosing Documents from there is fine and
// asks nothing either: a file picked in the system's own dialog carries its own consent.
export async function defaultGradebookPath(fileName: string): Promise<string | undefined> {
  try {
    const own = await appFolder()
    await mkdir(own, { recursive: true }).catch(() => undefined)
    return await join(own, fileName)
  } catch {
    // No folder to be had, which is unusual but not worth failing over: the teacher is
    // asked where to keep it, exactly as they were before.
    return undefined
  }
}

export async function defaultBackupPath(fileName: string): Promise<string | undefined> {
  try {
    // The app's own folder rather than Documents. A backup is the app's copy, kept for a
    // teacher rather than by them, and putting one in Documents beside the gradebook
    // would leave two files that look equally like the real one.
    return await join(await appFolder(), fileName)
  } catch {
    return undefined
  }
}

const FILTERS = [{ name: storage.fileName.kind, extensions: ['json'] }]

// What the app remembers between launches: which gradebook was open, which file backups
// are written to, and the folder the teacher last put a backup in. Kept beside the app's
// own settings, as text, because all three are paths.
//
// The backup file and its folder are both kept because they answer different questions.
// The file is where a backup taken on its own is written, with no dialog to name it; the
// folder is only where a dialog should start, and it is remembered even after a teacher
// stops backing up to any particular file.

// An absolute path under the app's own folder rather than BaseDirectory.AppConfig, which
// resolves to a folder named after the bundle identifier. See app-folder.ts: everything
// the app keeps is in one place now, and the settings are part of everything.
const SETTINGS = 'settings.json'
async function settingsPath(): Promise<string> {
  return await join(await appFolder(), SETTINGS)
}

type Settings = {
  path?: string
  backupFolder?: string
  backupPath?: string
}

async function readSettings(): Promise<Settings> {
  try {
    const file = await settingsPath()
    if (!(await exists(file))) return {}
    const raw: unknown = JSON.parse(await readTextFile(file))
    if (raw === null || typeof raw !== 'object') return {}
    const record = raw as Record<string, unknown>
    const text = (key: string): string | undefined => {
      const value = record[key]
      return typeof value === 'string' && value !== '' ? value : undefined
    }
    const path = text('path')
    const backupFolder = text('backupFolder')
    const backupPath = text('backupPath')
    return {
      ...(path === undefined ? {} : { path }),
      ...(backupFolder === undefined ? {} : { backupFolder }),
      ...(backupPath === undefined ? {} : { backupPath }),
    }
  } catch {
    // Settings that cannot be read are the same as not having any: the teacher is
    // asked which gradebook to open rather than shown a failure about a preference.
    return {}
  }
}

async function writeSettings(next: Settings): Promise<void> {
  await mkdir(await appFolder(), { recursive: true }).catch(() => undefined)
  await writeTextFile(await settingsPath(), JSON.stringify(next))
}

export async function readRememberedPath(): Promise<string | undefined> {
  return (await readSettings()).path
}

export async function rememberPath(path: string): Promise<void> {
  await writeSettings({ ...(await readSettings()), path })
}

export async function forgetRememberedPath(): Promise<void> {
  const { backupFolder, backupPath } = await readSettings()
  // Only which gradebook was open is forgotten. Where backups go is a separate
  // preference and the teacher did not ask to lose it.
  await writeSettings({
    ...(backupFolder === undefined ? {} : { backupFolder }),
    ...(backupPath === undefined ? {} : { backupPath }),
  })
}

export async function rememberBackupFolder(backupPath: string): Promise<void> {
  const folder = await dirname(backupPath).catch(() => undefined)
  if (folder === undefined || folder === '') return
  await writeSettings({ ...(await readSettings()), backupFolder: folder })
}

export async function readRememberedBackupPath(): Promise<string | undefined> {
  return (await readSettings()).backupPath
}

// The folder the earlier copies of the gradebook go into. The same setting a save dialog
// starts in, because they are the same answer to the same question: where this teacher
// keeps copies of their gradebook.
export async function readRememberedBackupFolder(): Promise<string | undefined> {
  return (await readSettings()).backupFolder
}

export async function rememberBackupFolderPath(folder: string): Promise<void> {
  await writeSettings({ ...(await readSettings()), backupFolder: folder })
}

// The folder is written at the same time. A dialog that opened somewhere other than
// where backups actually go would be offering the teacher a different answer to the
// question they have already settled.
export async function rememberBackupPath(backupPath: string): Promise<void> {
  const folder = await dirname(backupPath).catch(() => undefined)
  await writeSettings({
    ...(await readSettings()),
    backupPath,
    ...(folder === undefined || folder === '' ? {} : { backupFolder: folder }),
  })
}

// Where a dialog should start.
//
// Backups default to the app's own data folder until the teacher puts one somewhere
// else, and after that to wherever that was. A gradebook defaults to the folder the
// open one is already in, because that is where its neighbours are, and falls back
// the same way.
async function startingFolderFor(purpose: FilePurpose): Promise<string | undefined> {
  const settings = await readSettings()
  if (purpose === 'gradebook' && settings.path !== undefined) {
    const beside = await dirname(settings.path).catch(() => undefined)
    if (beside !== undefined && beside !== '') return beside
  }
  if (settings.backupFolder !== undefined) return settings.backupFolder
  try {
    const own = await appFolder()
    await mkdir(own, { recursive: true }).catch(() => undefined)
    return own
  } catch {
    return undefined
  }
}

async function startingPathFor(purpose: FilePurpose, fileName: string): Promise<string> {
  const folder = await startingFolderFor(purpose)
  if (folder === undefined) return fileName
  return await join(folder, fileName).catch(() => fileName)
}

export async function pickNewDesktopFile(
  suggestedName: string,
  purpose: FilePurpose = 'gradebook',
): Promise<string | undefined> {
  const fileName = withGradebookExtension(suggestedName)
  const chosen = await save({
    defaultPath: await startingPathFor(purpose, fileName),
    filters: FILTERS,
  })
  return chosen ?? undefined
}

export async function pickExistingDesktopFile(
  purpose: FilePurpose = 'gradebook',
): Promise<string | undefined> {
  const folder = await startingFolderFor(purpose)
  const chosen = await open({
    multiple: false,
    directory: false,
    filters: FILTERS,
    ...(folder === undefined ? {} : { defaultPath: folder }),
  })
  return typeof chosen === 'string' ? chosen : undefined
}

// Gives the gradebook the name the teacher typed, in the folder it is already in.
//
// The path changes, which is why this answers with one rather than only a name: a path
// is the reference on this platform, so renaming the file is renaming the reference.
//
// Never over another file. Two gradebooks with one name is what this whole idea is meant
// to prevent, and doing it by silently replacing one of them would be worse than
// refusing.
export async function renameDesktopFile(path: string, wanted: string): Promise<Renamed<string>> {
  const name = withGradebookExtension(wanted)
  try {
    const next = await join(await dirname(path), name)
    if (next === path) return { kind: 'renamed', ref: path, name }
    // Refused rather than nothing, so the teacher is told which name is taken instead of
    // watching a button do nothing.
    if (await exists(next)) return { kind: 'refused', why: storage.file.nameTaken(name) }
    await rename(path, next)
    return { kind: 'renamed', ref: next, name }
  } catch (cause) {
    return {
      kind: 'refused',
      why:
        cause instanceof Error && cause.message !== '' ? cause.message : storage.file.writeFailed,
    }
  }
}

export function desktopFileAt(path: string): CheckableFile & SeenableFile {
  // Browser and desktop use the same read/accept/write protection contract.
  //
  // For the teacher whose gradebook sits in a folder that OneDrive or Dropbox syncs, which
  // is the same two computers as Google Drive reached a different way.
  const versions = trackFileVersion()
  const version = async () => {
    if (!(await exists(path))) return { at: 0, size: 0 }
    const stats = await stat(path)
    return { at: stats.mtime?.getTime() ?? 0, size: stats.size }
  }

  return {
    name: path.split(/[\\/]/).pop() ?? path,

    async changedSinceLastSeen(): Promise<SinceLastSeen> {
      try {
        // A file that has been removed is not this question's to report. The next write
        // says so, where it can be explained.
        if (!(await exists(path))) return { kind: 'cannotSay', why: notWhereItWas() }
        return versions.changed(await version()) ? { kind: 'changed' } : { kind: 'unchanged' }
      } catch {
        return { kind: 'cannotSay', why: notWhereItWas() }
      }
    },

    async read() {
      versions.beginRead()
      const before = await version()
      // A path the teacher has just named in a save dialog does not exist yet, and
      // neither does one whose file has since been removed. Both report nothing, so
      // the copy on this computer is written into the file rather than the teacher
      // being stopped at a screen. A file that is gone because its folder or drive is
      // gone surfaces when the write fails, which is where it can be explained.
      if (!(await exists(path))) {
        versions.read(before)
        return undefined
      }
      const text = await readTextFile(path)
      if (!sameFileVersion(before, await version()))
        throw new PersistenceError('movedOn', storage.file.movedOn)
      versions.read(before)
      return text === '' ? undefined : text
    },
    markReadAsSeen() {
      versions.acceptRead()
      return Promise.resolve()
    },
    async markAsSeen() {
      versions.accept(await version())
    },

    async write(text) {
      // Refused where something else has written to the file since this app last looked.
      // The same check Google Drive makes by revision, which a file on a disk had none of
      // -- and for a gradebook in a folder OneDrive or Dropbox syncs, that was a way to
      // lose an afternoon in silence. See the browser's write for the sequence.
      //
      // Only when there is something to compare against: no record means this app has not
      // read the file in this session, and refusing then would refuse a first save.
      versions.assertWritable(await version())

      // Write beside the gradebook, then move the new file over the old one. A rename
      // within a folder replaces the target in one step, so what is on disk is either
      // the whole of the previous save or the whole of this one. Writing in place
      // would leave a half-written gradebook behind if the machine stopped mid-save,
      // and a year of work is not worth that to save one file operation.
      const scratch = `${path}.saving`
      await writeTextFile(scratch, text)
      try {
        await rename(scratch, path)
      } catch (cause) {
        // Leaving the scratch file behind would litter the teacher's folder with
        // .saving files every time a write failed.
        await remove(scratch).catch(() => undefined)
        throw cause
      }
      // Recorded after the move, so this write is not read back as another computer's.
      versions.accept(await version())
    },
  }
}
