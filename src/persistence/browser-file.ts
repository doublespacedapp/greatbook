import { storage } from '@/copy'

import { type Renamed, withGradebookExtension } from './file'
import {
  type CheckableFile,
  type SeenableFile,
  type FilePurpose,
  knownWriteFailure,
} from './file-repository'
import { trackFileVersion } from './file-version'
import { PersistenceError, type SinceLastSeen } from './port'

// Letting a teacher keep their gradebook in a real file from inside a browser.
//
// The browser types describe a file handle and how to write to one, but not the
// dialogs that hand one over, nor how to ask whether writing is still allowed. Those
// are declared here, narrowly, rather than being asserted onto the global window: a
// lie in the global scope is worse than a local shape that says what is actually
// used, and the same narrowing is what durability.ts does for storage estimates.

type PickerType = { description: string; accept: Record<string, string[]> }

type SavePickerOptions = {
  suggestedName?: string
  // Chrome reoffers the folder last used under the same id.
  id?: string
  startIn?: 'documents' | 'desktop' | 'downloads'
  types?: PickerType[]
}

type OpenPickerOptions = SavePickerOptions & { multiple?: false }

type PickerWindow = {
  showSaveFilePicker?: (options: SavePickerOptions) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options: OpenPickerOptions) => Promise<FileSystemFileHandle[]>
}

export type FileAccess = 'granted' | 'prompt' | 'denied'

type PermissionedHandle = FileSystemFileHandle & {
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FileAccess>
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FileAccess>
  // Renames the file in place, keeping the same handle. Declared here because the
  // browser has it and the type shipped with TypeScript does not, and asked for rather
  // than assumed: it is absent in older Chrome and in every other browser, where the
  // teacher's file simply keeps the name they gave it in the dialog.
  move?: (name: string) => Promise<void>
}

// Files this browser has already refused to rename.
//
// Chrome defines move() on every handle and then refuses it for a file that came from a
// file picker: it is implemented for the browser's own private storage and not for the
// teacher's own folder. So the function being there says nothing, and the only way to
// find out is to try. Once it has said no, it will say no again for the same reason, so
// the answer is kept and the interface stops claiming this file can be renamed.
const willNotMove = new WeakSet<FileSystemFileHandle>()

// Whether this browser will rename this file, as far as anything can be known before
// trying it.
//
// Asked of the handle rather than of the support, because that is where the difference
// lives. It is a hint in one direction only: a no here is certain, a yes may still turn
// out to be the refusal above.
export function browserCanRename(handle: FileSystemFileHandle): boolean {
  if (willNotMove.has(handle)) return false
  return typeof (handle as PermissionedHandle).move === 'function'
}

// What a browser's refusal means, by the name it gives it.
//
// Two different answers hide in here, and telling them apart is the whole point. A
// browser that will not move a picked file at all is a fact about the browser: it will
// never work, whatever the name, and the teacher should be told that once rather than
// invited to try again. A name the folder will not take is about this attempt.
//
// The platform's own message is never passed on. Chrome's is "Failed to execute 'move' on
// 'FileSystemFileHandle': The request is not allowed by the user agent or the platform in
// the current context", which is a sentence for whoever wrote the browser.
function whyItWouldNot(
  cause: unknown,
): { kind: 'needsPermission' } | { kind: 'unsupported' } | { kind: 'refused'; why: string } {
  const name = cause instanceof Error ? cause.name : ''
  switch (name) {
    // Not a browser that cannot rename: a file this page is not allowed to write to yet.
    //
    // This is the one that has to be got right. A browser tab loses its permission to the
    // teacher's file every time it is closed, so the first rename after opening the app
    // fails with this -- and reading it as "this browser will not rename" would condemn a
    // file that renames perfectly well the moment permission is given back.
    case 'NotAllowedError':
      return { kind: 'needsPermission' }
    // A browser that does not implement this at all.
    case 'SecurityError':
    case 'NotSupportedError':
      return { kind: 'unsupported' }
    // A name this folder will not take, which no write ever reports and so has no reading
    // of its own anywhere else.
    case 'TypeMismatchError':
    case 'InvalidModificationError':
      return { kind: 'refused', why: storage.file.nameNotAllowed }
    // Everything else a rename and a write can fail for alike -- the file held open, the
    // disk full -- read by whoever already reads them. Its default sentence is about
    // writing, so only the ones it names are taken from it.
    default:
      return {
        kind: 'refused',
        why: knownWriteFailure(cause) ?? storage.file.renameFailed,
      }
  }
}

// What each handle's file is called, as far as this app has been told.
//
// The spec says move() updates the handle's name in place. Nothing here relies on that:
// jsdom has no move() to check it against, no browser in the test suite has one, and a
// name that silently went stale would show a teacher the name their file used to have
// while the copy in Drive showed the new one -- which is the exact confusion this whole
// area is being fixed for. Recording what we asked for costs a WeakMap and is true either
// way.
const namedAs = new WeakMap<FileSystemFileHandle, string>()

export function browserFileName(handle: FileSystemFileHandle): string {
  return namedAs.get(handle) ?? handle.name
}

// Gives the gradebook the name the teacher typed, where the browser will.
//
// The handle is unchanged -- it is the file that moved, not the reference to it -- so
// this answers with the same one.
export async function renameBrowserFile(
  handle: FileSystemFileHandle,
  wanted: string,
): Promise<Renamed<FileSystemFileHandle>> {
  const movable = handle as PermissionedHandle
  const move = movable.move
  if (typeof move !== 'function' || !browserCanRename(handle)) return { kind: 'unsupported' }
  const name = withGradebookExtension(wanted)
  const rename = async (): Promise<void> => {
    await move.call(movable, name)
    namedAs.set(handle, name)
  }
  try {
    await rename()
    return { kind: 'renamed', ref: handle, name }
  } catch (cause) {
    const refusal = whyItWouldNot(cause)

    // A permission this page has not been given yet, which is the ordinary state of a
    // browser tab that has just been opened. Asking is allowed here: renaming is something
    // the teacher clicked, which is the whole of what a browser requires before it will
    // put a permission prompt up.
    if (refusal.kind === 'needsPermission') {
      try {
        if ((await requestAccessTo(handle)) === 'granted') {
          await rename()
          return { kind: 'renamed', ref: handle, name }
        }
      } catch {
        // Refused a second time, which reads the same to a teacher as being refused once.
      }
      return { kind: 'refused', why: storage.file.notAllowed }
    }

    // A browser that will never do this. Kept, so nothing goes on offering it.
    if (refusal.kind === 'unsupported') willNotMove.add(handle)
    return refusal
  }
}

// A gradebook is offered as JSON rather than as .greatbook.json. The picker checks
// every extension it is given and a second dot is not reliably accepted; rejecting
// the option would make choosing a file appear to do nothing, which is the worst
// possible place for a failure. The fuller name still arrives as the suggested one,
// where it is only a default the teacher can keep.
const GRADEBOOK_TYPES: PickerType[] = [
  { description: storage.fileName.kind, accept: { 'application/json': ['.json'] } },
]

function picker(): PickerWindow | undefined {
  if (typeof window === 'undefined') return undefined
  return window as unknown as PickerWindow
}

// Whether this browser can keep a gradebook in a file at all. Only ever a hint: a
// school device can carry a policy that forbids the dialog even though it exists, so
// every call below still has to be allowed to fail.
export function fileStorageAvailable(): boolean {
  const w = picker()
  return w?.showSaveFilePicker !== undefined && w.showOpenFilePicker !== undefined
}

// A browser will not take a folder to start in, but it does remember one per id and
// reoffer it. Giving gradebooks and backups separate ids is how a teacher who keeps
// them in different places is offered the right one each time, which is the nearest
// a browser gets to the desktop app's remembered folders.
const PICKER_ID: Record<FilePurpose, string> = {
  gradebook: 'greatbook',
  backup: 'greatbook-backup',
}

// The dialogs must be opened from something the teacher clicked. undefined means they
// closed the dialog without choosing, which is not a failure.
export async function pickNewGradebookFile(
  suggestedName: string,
  purpose: FilePurpose = 'gradebook',
): Promise<FileSystemFileHandle | undefined> {
  const show = picker()?.showSaveFilePicker
  if (show === undefined) return undefined
  try {
    return await show({
      suggestedName: withGradebookExtension(suggestedName),
      id: PICKER_ID[purpose],
      startIn: 'documents',
      types: GRADEBOOK_TYPES,
    })
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') return undefined
    throw cause
  }
}

export async function pickExistingGradebookFile(
  purpose: FilePurpose = 'gradebook',
): Promise<FileSystemFileHandle | undefined> {
  const show = picker()?.showOpenFilePicker
  if (show === undefined) return undefined
  try {
    const [handle] = await show({
      id: PICKER_ID[purpose],
      startIn: 'documents',
      types: GRADEBOOK_TYPES,
      multiple: false,
    })
    return handle
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') return undefined
    throw cause
  }
}

// Asking costs nothing and needs no click.
export async function accessTo(handle: FileSystemFileHandle): Promise<FileAccess> {
  const query = (handle as PermissionedHandle).queryPermission
  if (query === undefined) return 'granted'
  try {
    return await query.call(handle, { mode: 'readwrite' })
  } catch {
    return 'denied'
  }
}

// This one must come from a click.
export async function requestAccessTo(handle: FileSystemFileHandle): Promise<FileAccess> {
  const request = (handle as PermissionedHandle).requestPermission
  if (request === undefined) return 'granted'
  try {
    return await request.call(handle, { mode: 'readwrite' })
  } catch {
    return 'denied'
  }
}

export function writableFileFor(handle: FileSystemFileHandle): CheckableFile & SeenableFile {
  // The file as this app last left it, so a change made by something else can be told from
  // one the app made itself.
  //
  // Reads are accepted separately after validation; successful writes accept their own
  // version so the next check does not mistake them for external changes.
  //
  // This is for the teacher whose gradebook sits in a synced folder -- OneDrive, Dropbox,
  // iCloud. That is the same two computers as Google Drive, reached a different way, and
  // until now nothing ever noticed the other one had written.
  const versions = trackFileVersion()
  const versionOf = (file: File) => ({ at: file.lastModified, size: file.size })

  return {
    // Asked each time rather than snapshotted. This name reaches teachers in the two
    // sentences about copies that disagree, and a name captured when the writable was
    // built would name the file as it was called before the teacher renamed it.
    get name() {
      return browserFileName(handle)
    },
    async read() {
      versions.beginRead()
      const file = await handle.getFile()
      const text = file.size === 0 ? undefined : await file.text()
      versions.read(versionOf(file))
      return text
    },
    markReadAsSeen() {
      versions.acceptRead()
      return Promise.resolve()
    },
    async markAsSeen() {
      versions.accept(versionOf(await handle.getFile()))
    },

    async changedSinceLastSeen(): Promise<SinceLastSeen> {
      // Nothing recorded, so this app has not looked at the file in this session. Reading
      // is what is wanted, and it costs one local read that usually finds the file
      // identical and does nothing.
      try {
        const file = await handle.getFile()
        return versions.changed(versionOf(file)) ? { kind: 'changed' } : { kind: 'unchanged' }
      } catch (cause) {
        // A permission that has lapsed, or a file that is not where it was. Neither is
        // this question's to answer: the next write says so, where a teacher can be told
        // what to do about it.
        return {
          kind: 'cannotSay',
          why: new PersistenceError(
            'readFailed',
            knownWriteFailure(cause) ?? storage.file.unreadable,
          ),
        }
      }
    },
    async write(text) {
      // Refused where something else has written to the file since this app last looked.
      //
      // Google Drive has always checked this, by revision; a file on a disk had no check at
      // all, and for a gradebook in a synced folder that was a way to lose an afternoon
      // with nothing on any screen. OneDrive delivers the other computer's copy, the
      // teacher types one mark, autosave writes at once because a local file has no quiet
      // period -- and the write both replaces what arrived and re-stamps the file, so the
      // pull that would have brought the two together finds nothing to do.
      //
      // Only when there is something to compare against. No record means this app has not
      // read the file in this session -- a writable rebuilt by a rename, a place just
      // turned on -- and refusing then would refuse a teacher's first save.
      versions.assertWritable(versionOf(await handle.getFile()))

      // keepExistingData stays off on purpose. The browser writes to a swap file and
      // renames it into place, so what is on disk is either the old gradebook or the
      // new one and never a mixture. Keeping the old data and truncating instead
      // would mean measuring the new length in bytes, and a length measured in
      // characters would leave a tail of the old file behind after a single accented
      // name or emoji, producing a file that no longer parses.
      const writable = await handle.createWritable({ keepExistingData: false })
      try {
        await writable.write(text)
      } catch (cause) {
        await writable.abort().catch(() => undefined)
        throw cause
      }
      await writable.close()
      // If the version cannot be established, the write cannot be reported as accepted.
      versions.accept(versionOf(await handle.getFile()))
    },
  }
}
