import {
  type FileAccess,
  type PersistenceError,
  type FilePurpose,
  type Renamed,
  type WritableFile,
  GRADEBOOK_FILE_EXTENSION,
  LEGACY_GRADEBOOK_FILE_EXTENSION,
  accessTo,
  browserCanRename,
  browserFileName,
  defaultGradebookPath,
  desktopFileAt,
  fileStorageAvailable,
  forgetRememberedFile,
  forgetRememberedPath,
  pickExistingDesktopFile,
  pickExistingGradebookFile,
  pickNewDesktopFile,
  pickNewGradebookFile,
  readRememberedFile,
  readRememberedPath,
  renameBrowserFile,
  renameDesktopFile,
  rememberBackupFolder,
  rememberFile,
  rememberPath,
  requestAccessTo,
  writableFileFor,
} from '@/persistence'

// What a place says about whether it can be reached right now.
//
// FileAccess is the browser's own answer about a handle it gave out, and it is left as
// the browser defines it. A place reached over the network can also simply be offline,
// which no file on this computer ever is, so the wider answer is named here rather than
// by widening the platform's own type into something it never returns.
export type PlaceAccess = FileAccess | 'offline'

// Where a gradebook is, said only as far as the place it is in will say it.
//
// The three cases exist because the three places genuinely know different amounts, and
// one string for all of them would leave the interface unable to tell a whole path it
// was told from a bare name it only wishes were one. A teacher would then be shown a
// folder that had been guessed for them, which is worse than being shown nothing.
//
// The desktop app holds a path and can say the whole of it. A browser will not: the
// handle a file dialog hands over carries a name and nothing else, and the File System
// Access API has no call that asks which folder it came from. That is a decision the
// browser made about what a page may know, not a gap to be filled in. Google Drive has
// folders but no paths, so it says its folders as folders.
export type FileLocation =
  // The whole of where the file is, as the platform gave it.
  | { kind: 'path'; path: string }
  // Everything there is to say about it: what the file is called.
  | { kind: 'nameOnly'; name: string }
  // The folders the file sits in, outermost first, and never a partial chain: see
  // driveFolderPath in drive-api.ts for why a chain that stopped early is not one.
  | { kind: 'folderPath'; folders: readonly string[]; name: string }

// What the file is called, which is knowable wherever it is kept. A path is cut at the
// last separator of either kind, because a Windows path and a macOS one both arrive here.
export function fileNameIn(location: FileLocation): string {
  if (location.kind === 'path') return location.path.split(/[\\/]/).pop() ?? location.path
  return location.name
}

// Where the file is, said as the place will say it and never guessed at.
//
// A browser hands over a file's name and nothing else, so there is no folder to show, and
// pretending otherwise would be worse than saying so. Here rather than in the two screens
// that show it, which had a copy of this each.
export function whereItIs(location: FileLocation): string {
  if (location.kind === 'path') return location.path
  if (location.kind === 'folderPath') return [...location.folders, location.name].join(' / ')
  return location.name
}

// A file name with the part that is not the teacher's business taken off, for the one
// place they are asked to type one. Here rather than in the interface so that what the
// extension is stays in the layer that puts it on.
export function plainName(fileName: string): string {
  // Both extensions, so a file written before the rename to Greatbook is still offered
  // for editing as "Room 14" rather than as "Room 14.gradebook".
  for (const extension of [GRADEBOOK_FILE_EXTENSION, LEGACY_GRADEBOOK_FILE_EXTENSION]) {
    if (fileName.endsWith(extension)) return fileName.slice(0, fileName.length - extension.length)
  }
  return fileName
}

// Everything about files a platform has to answer, gathered so a stand-in can be handed
// in instead. jsdom has neither file dialogs nor a desktop shell, so without this the
// rules that decide where a gradebook is kept could not be tested.
//
// Ref is however a platform names the teacher's file: on the desktop that is a path,
// while a browser has only a handle a dialog gave it, which cannot be turned into text.
// Nothing outside an implementation looks inside one, and places.ts seals the type away
// so that the store choosing between platforms never has to name it.
export type FileSupport<Ref> = {
  // Whether pickNew asks the teacher anything. See teacherChoosesTheFile on GradebookPlace
  // for why the interface has to know.
  teacherChoosesTheFile: boolean
  available: () => boolean
  // The same question, answered properly rather than guessed at, for a place that cannot
  // know without going and finding out. Left out by a place that already knows.
  //
  // available() has to answer while the interface is drawing, so a place reached over a
  // network can only guess there, and a guess that says yes is what puts an offer on a
  // teacher's screen that could never have worked. This is asked once, on the way in, and
  // may not ask the teacher anything or open anything.
  settleAvailable?: () => Promise<boolean>
  pickNew: (suggestedName: string, purpose?: FilePurpose) => Promise<Ref | undefined>
  pickExisting: (purpose?: FilePurpose) => Promise<Ref | undefined>
  accessTo: (ref: Ref) => Promise<PlaceAccess>
  requestAccessTo: (ref: Ref) => Promise<PlaceAccess>
  // What went wrong the last time this place was asked for something, when it answered
  // with nothing rather than with a reason.
  //
  // pickNew answers with a reference or with nothing, which is the right shape for a
  // dialog the teacher closed and the wrong one for a network that failed: the reason was
  // thrown away, and turning Drive on could only report that it "could not be reached"
  // without ever saying what happened. Only a place that can fail invisibly has one.
  lastProblem?: () => PersistenceError | undefined
  // Consent that is not about any particular file, asked for before there is one.
  //
  // Only Google Drive has this, and without it turning Drive on could not work at all:
  // finding or making the file there needs a token, so asking for the file first asks
  // Google for something it will refuse until the teacher has signed in. The two places
  // on this computer leave it out because their consent *is* choosing the file -- the
  // dialog that names it is the same click that permits it.
  requestConsent?: () => Promise<PlaceAccess>
  writableFor: (ref: Ref) => WritableFile
  // Where a reference points, as far as this place can say without being asked to go
  // and find out. Answered from what is already at hand, because the interface reads it
  // while drawing: a place that has to reach a network to say more says less here and
  // says the rest through settleLocation.
  locationOf: (ref: Ref) => FileLocation
  // The fuller answer, for a place that has to ask someone else for it. Left out by a
  // place that already said everything it knows, which is both places on this computer.
  //
  // Whoever calls this must treat a slow or failed answer as no answer: a folder path is
  // worth showing and worth nothing else, so it may never delay an open or stop the app
  // from drawing, and a place that will not say simply is not shown.
  settleLocation?: (ref: Ref) => Promise<FileLocation>
  // Where this platform would put a gradebook if nobody said. Answered without a dialog
  // and without a click, which is why only the desktop app has one: a browser will not
  // write anywhere until a person has clicked through a picker, so it has nothing to
  // offer here and says so by leaving this out.
  //
  // Having one is what lets a teacher open the app and start typing with nothing to
  // decide and nothing to configure, and it is why the settings for this are somewhere
  // to look rather than somewhere to go first.
  defaultRef?: (suggestedName: string) => Promise<Ref | undefined>
  // Gives the gradebook the name the teacher typed, answering with what happened.
  //
  // A reference comes back as well as a name, because on the desktop the reference is a
  // path and renaming the file is renaming the path. Google Drive and a browser handle
  // both hand the same reference back, which is the point of asking for one at all: the
  // caller does not have to know which kind of place changed underneath it.
  //
  // Three answers rather than a name or nothing. See Renamed: a place that will never
  // rename and a name that happens to be taken are different things to a teacher, and
  // telling them apart is what stops a rename that did nothing from passing for one that
  // worked.
  renameTo?: (ref: Ref, name: string) => Promise<Renamed<Ref>>
  // Whether this place will rename this particular file, asked before anything is tried.
  //
  // Asked of the reference rather than answered by the support as a whole, because in a
  // browser it is a property of the handle: the support always defines a rename, and only
  // some browsers have anything behind it. Left out by a place that can always rename what
  // it was given.
  canRenameHere?: (ref: Ref) => boolean
  readRemembered: () => Promise<{ ref: Ref; name: string } | undefined>
  remember: (ref: Ref, name: string) => Promise<void>
  forget: () => Promise<void>
  // Leaving the account this place belongs to, where it has one. See GradebookPlace.
  signOut?: () => Promise<void>
  // Where the teacher last put a backup, so the next dialog starts there. Only the
  // desktop app can act on this; a browser remembers folders itself, per dialog.
  noteBackupLocation?: (ref: Ref) => Promise<void>
}

// The interface never talks to persistence directly, and whether this browser can keep a
// gradebook in a file at all is the one thing it has to ask before it draws anything. The
// door is here rather than in durability.ts because that file answers the narrower
// question of whether this browser's own storage will be evicted.
export { fileStorageAvailable }

export const browserFileSupport: FileSupport<FileSystemFileHandle> = {
  // A save dialog the teacher fills in, so the file is theirs to choose.
  teacherChoosesTheFile: true,
  available: fileStorageAvailable,
  pickNew: pickNewGradebookFile,
  pickExisting: pickExistingGradebookFile,
  accessTo,
  requestAccessTo,
  writableFor: writableFileFor,
  // What the file is called as far as this app has been told, rather than what the handle
  // says. See browserFileName: nothing here relies on a handle updating its own name.
  locationOf: (handle) => ({ kind: 'nameOnly', name: browserFileName(handle) }),
  renameTo: renameBrowserFile,
  canRenameHere: browserCanRename,
  readRemembered: async () => {
    const remembered = (await readRememberedFile()).unwrapOr(undefined)
    return remembered === undefined ? undefined : { ref: remembered.handle, name: remembered.name }
  },
  remember: async (handle, name) => {
    await rememberFile(handle, name)
  },
  forget: async () => {
    await forgetRememberedFile()
  },
}

// The desktop app holds a path, and nothing takes a path away again, so there is no
// access to ask about and every answer here is yes.
export const desktopFileSupport: FileSupport<string> = {
  teacherChoosesTheFile: true,
  available: () => true,
  pickNew: pickNewDesktopFile,
  pickExisting: pickExistingDesktopFile,
  accessTo: () => Promise.resolve('granted'),
  requestAccessTo: () => Promise.resolve('granted'),
  writableFor: desktopFileAt,
  locationOf: (path) => ({ kind: 'path', path }),
  renameTo: renameDesktopFile,
  defaultRef: defaultGradebookPath,
  readRemembered: async () => {
    const path = await readRememberedPath()
    return path === undefined ? undefined : { ref: path, name: path.split(/[\\/]/).pop() ?? path }
  },
  remember: async (path) => {
    await rememberPath(path)
  },
  forget: forgetRememberedPath,
  noteBackupLocation: rememberBackupFolder,
}
