import { storage } from '@/copy'
import {
  type DriveApi,
  type DriveFileInfo,
  type DriveMarkStore,
  type GoogleAuth,
  PersistenceError,
  createDriveApi,
  createDriveMarkStore,
  createGoogleAuth,
  driveWritableFile,
  GRADEBOOK_FILE_EXTENSION,
  withGradebookExtension,
} from '@/persistence'

import type { FileLocation, FileSupport, PlaceAccess } from './file-support'

// Google Drive answering the same questions a disk does.
//
// The fit is closer than it looks. A browser hands out a file handle whose permission
// can lapse and has to be asked for again from something the teacher clicked; Google
// hands out a grant that can be withdrawn and has to be asked for again from something
// the teacher clicked. So consent is read here as the same three answers a file
// permission gives, plus one a file never needs: a place reached over the network can be
// merely offline, which is not a refusal and not a failure.

const DRIVE_POINTER_KEY = 'greatbook-drive-file'

// Which file in Drive is the gradebook. A file id is text, so unlike a browser handle
// this needs no database of its own.
function readPointer(): { fileId: string; name: string } | undefined {
  try {
    // Reading this can throw outright, not merely come back empty, in a browser set to
    // refuse site storage. That is what the catch below is for.
    const raw = localStorage.getItem(DRIVE_POINTER_KEY)
    if (raw === null) return undefined
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object') return undefined
    const { fileId, name } = parsed as Record<string, unknown>
    if (typeof fileId !== 'string' || fileId === '') return undefined
    return { fileId, name: typeof name === 'string' ? name : storage.fileName.untitled }
  } catch {
    // A pointer that cannot be read is the same as not having one: the teacher is asked
    // where to keep their gradebook rather than shown a failure.
    return undefined
  }
}

function writePointer(fileId: string, name: string): void {
  try {
    localStorage.setItem(DRIVE_POINTER_KEY, JSON.stringify({ fileId, name }))
  } catch {
    // Not being able to remember costs the teacher one choice on the next launch.
  }
}

export type DriveSupportDeps = {
  auth?: GoogleAuth
  api?: DriveApi
  mark?: DriveMarkStore
  // Which gradebook is open, so that the file in Drive holding it can be found again
  // rather than made a second time. Left out, every ask makes a new file, which is what
  // this used to do.
  gradebookId?: () => string | undefined
}

// A name no other gradebook of this app's is already using.
//
// The names this app suggests are built from the school year, so two gradebooks kept in
// one year are offered the same one. On a disk that is a dialog telling the teacher the
// name is taken; Drive says nothing and simply holds both, which leaves a teacher looking
// at a list of identical names with no way to tell which is which. So the numbering every
// operating system does is done here instead.
function unusedName(wanted: string, taken: readonly DriveFileInfo[]): string {
  const used = new Set(taken.map((file) => file.name))
  if (!used.has(wanted)) return wanted
  const stem = wanted.slice(0, wanted.length - GRADEBOOK_FILE_EXTENSION.length)
  // Stops rather than counting for ever, because a teacher with nine of these has a
  // problem no name can solve and a tenth identical name is no worse than a hang.
  for (let n = 2; n < 10; n += 1) {
    const tried = `${stem} (${String(n)})${GRADEBOOK_FILE_EXTENSION}`
    if (!used.has(tried)) return tried
  }
  return wanted
}

export function createDriveSupport(deps: DriveSupportDeps = {}): FileSupport<string> {
  const auth = deps.auth ?? createGoogleAuth()
  const api =
    deps.api ??
    createDriveApi({
      token: () => auth.silentToken().map((token) => token.value),
      // A token Google has stopped accepting is thrown away here, so that asking again
      // asks Google rather than handing back the one that just failed.
      onUnauthorized: () => {
        auth.forgetToken()
      },
    })
  const mark = deps.mark ?? createDriveMarkStore()

  // What each gradebook is called, learned whenever Drive tells us and kept so that
  // asking for the file itself does not have to be an asynchronous question. A name is
  // wanted on screen before the app is allowed to touch anything.
  const names = new Map<string, string>()
  const remembered = readPointer()
  if (remembered !== undefined) names.set(remembered.fileId, remembered.name)

  // What Drive says the file is called, taken from an answer the app was already getting.
  //
  // Nothing here asks Google anything extra. Every read, every write and every check asks
  // about the file first, and that answer carries its name; this is only the app keeping
  // it instead of dropping it.
  //
  // Until it did, the name on the Drive row came from the note this browser wrote when it
  // last chose the file -- so a teacher who renamed their gradebook on one computer went
  // on seeing the old name on the other for ever, and relaunching did not help, because
  // it read the same stale note again.
  //
  // Nothing is said to the teacher about it. There is one gradebook and this was never a
  // choice, which is the same reason settling two copies says nothing about which won.
  const learn = (info: DriveFileInfo): void => {
    if (names.get(info.fileId) === info.name) return
    names.set(info.fileId, info.name)
    // Written down only for the file this browser is already keeping. Choosing which file
    // holds the gradebook happens after settling succeeds, and a note written from a read
    // would claim a pairing nobody has agreed to yet.
    const pointer = readPointer()
    if (pointer?.fileId === info.fileId) writePointer(info.fileId, info.name)
  }

  // Which folders each gradebook sits in, once Google has been asked. Kept because the
  // answer costs a request per folder and does not change while the teacher works, and
  // because the interface reads where a gradebook is every time it draws the section
  // that says so. An entry that is an empty list is still an answer: it records that
  // Google was asked and would not say, so it is not asked again.
  const folders = new Map<string, readonly string[]>()

  // The last thing Google said that this could only report as nothing.
  let lastProblem: PersistenceError | undefined

  const nameOf = (fileId: string): string => names.get(fileId) ?? storage.fileName.untitled

  const locationOf = (fileId: string): FileLocation => {
    const known = folders.get(fileId)
    return known === undefined || known.length === 0
      ? { kind: 'nameOnly', name: nameOf(fileId) }
      : { kind: 'folderPath', folders: known, name: nameOf(fileId) }
  }

  // Asking Google, from a click: a browser leaves this page for Google's sign-in and comes
  // back to it, and the desktop app hands the teacher to their own browser. Neither
  // happens when there is a refresh token to use instead: see google-auth.
  const askGoogle = async (): Promise<PlaceAccess> => {
    if (!navigator.onLine) return 'offline'
    const token = await auth.requestToken()
    if (token.isOk()) {
      lastProblem = undefined
      return 'granted'
    }
    // Kept, because the four answers this can give are not enough to say what happened
    // and every real reason was being flattened into "prompt". A teacher who finished
    // signing in and was told only that signing in did not finish is being told nothing.
    lastProblem = token.error
    return 'prompt'
  }

  // Consent, read as a file permission would be. A refresh token answers this without
  // showing the teacher anything, which is why a launch after the first is silent.
  const accessNow = async (): Promise<PlaceAccess> => {
    if (!navigator.onLine) return 'offline'
    const token = await auth.silentToken()
    return token.isOk() ? 'granted' : 'prompt'
  }

  return {
    // Nothing to choose. Under drive.file this app sees only the gradebooks it made
    // itself, so pickNew finds the one holding this gradebook or makes one, and there is
    // no dialog anywhere in it. Offering a teacher the choice signed them in again to
    // arrive back at the same file, which is what made the button baffling.
    teacherChoosesTheFile: false,
    available: () => auth.available(),
    settleAvailable: () => auth.ready(),

    // The file in Drive that holds this gradebook, made only if there is not one already.
    //
    // Creating unconditionally is what Drive's own API does, and it was wrong here. Drive
    // is perfectly happy to hold any number of files with the same name, and every name
    // this app suggests comes from the school year, so turning the copy on a second time
    // left a pile of gradebooks called exactly the same thing with only one of them being
    // written to, and nothing on the teacher's screen to tell them apart. There is one
    // gradebook, so there is one file.
    //
    // Matched on which gradebook the file says it holds, not on being the newest of ours:
    // a teacher starting next year has last year's file still sitting there, and adopting
    // it would hand them a gradebook that reconciling then has to refuse.
    pickNew: async (suggestedName) => {
      const wanted = deps.gradebookId?.()
      const listed = await api.ours()
      // Kept rather than discarded, because answering with nothing is all this can do and
      // "nothing" told the teacher nothing. See lastProblem in file-support.
      //
      // And answering with nothing is the whole of it: a listing that failed is not a
      // listing that found none. Going on to create would make the second file this
      // function exists to prevent, and one rate-limited or briefly unreachable request at
      // the moment the teacher turns the copy on is enough to reach it. The matching above
      // can only hold when the listing is one.
      if (listed.isErr()) {
        lastProblem = listed.error
        return undefined
      }
      const ours = listed.value
      const already = wanted === undefined ? undefined : ours.find((f) => f.gradebookId === wanted)
      if (already !== undefined) {
        names.set(already.fileId, already.name)
        return already.fileId
      }
      // Loose in the teacher's Drive rather than in a folder of the app's making. A file
      // they can see, move and rename is easier to keep track of than a folder they did
      // not ask for, and moving or renaming breaks nothing: a gradebook is followed by
      // the id Drive gave it, never by where it sits or what it is called.
      const made = await api.create(unusedName(withGradebookExtension(suggestedName), ours), {
        ...(wanted === undefined ? {} : { gradebookId: wanted }),
      })
      if (made.isErr()) {
        lastProblem = made.error
        return undefined
      }
      lastProblem = undefined
      names.set(made.value.fileId, made.value.name)
      return made.value.fileId
    },

    lastProblem: () => lastProblem,

    // Nothing to browse. Under drive.file this app sees only the gradebooks it made
    // itself, so the same gradebook is found on a second computer without asking the
    // teacher to go looking for it. The one holding the gradebook already open here is
    // the one meant; failing that, the newest, which is the answer on a computer that has
    // no gradebook of its own yet.
    pickExisting: async () => {
      const ours = await api.ours()
      if (ours.isErr() || ours.value.length === 0) return undefined
      const wanted = deps.gradebookId?.()
      const chosen =
        (wanted === undefined ? undefined : ours.value.find((f) => f.gradebookId === wanted)) ??
        [...ours.value].sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime))[0]
      if (chosen === undefined) return undefined
      names.set(chosen.fileId, chosen.name)
      return chosen.fileId
    },

    accessTo: accessNow,

    requestAccessTo: askGoogle,

    // The same ask, before there is a file to ask about. Turning Drive on has to begin
    // here: finding or making the gradebook there needs a token, so without this the
    // first thing that happens is a request Google refuses, and turning it on quietly
    // does nothing at all.
    requestConsent: askGoogle,

    writableFor: (fileId) =>
      driveWritableFile({
        fileId,
        name: () => nameOf(fileId),
        noticed: learn,
        api,
        mark,
      }),

    locationOf,

    // The same file under a different name. Nothing about the gradebook moves: it is
    // followed by the id Drive gave it, and which gradebook it holds is in its metadata,
    // so the reference that comes back is the one that went in.
    renameTo: async (fileId, wanted) => {
      const trimmed = wanted.trim()
      if (trimmed === '') return { kind: 'refused', why: storage.destination.writeFailed }
      const renamed = await api.rename(fileId, withGradebookExtension(trimmed))
      // What Google actually said, kept rather than collapsed into nothing: a teacher who
      // is signed out, offline, or over their quota reads three different sentences.
      if (renamed.isErr()) return { kind: 'refused', why: renamed.error.message }
      names.set(fileId, renamed.value.name)
      return { kind: 'renamed', ref: fileId, name: renamed.value.name }
    },

    // Asks Google where the gradebook sits, and answers with whatever is true after
    // asking. A refusal, a network that is not there and a Drive that will not name a
    // folder all come back as the name alone, because none of them is worth telling a
    // teacher about: they came here to see where their gradebook is, and the answer to
    // that is the name until Google says more.
    settleLocation: async (fileId) => {
      if (!folders.has(fileId)) {
        folders.set(fileId, (await api.folderPath(fileId)).unwrapOr([]))
      }
      return locationOf(fileId)
    },

    readRemembered: () => {
      const pointer = readPointer()
      // Only where nothing is known yet, and this is the whole of the difference. What is
      // already in the map came from something Drive said; this note is what the browser
      // wrote down the last time it was asked to. So the note seeds the map and never
      // overwrites it -- putting it back on top is how a name learned a moment ago went
      // stale again -- and the answer is the fresher of the two.
      if (pointer !== undefined && !names.has(pointer.fileId)) {
        names.set(pointer.fileId, pointer.name)
      }
      return Promise.resolve(
        pointer === undefined ? undefined : { ref: pointer.fileId, name: nameOf(pointer.fileId) },
      )
    },

    remember: (fileId, name) => {
      names.set(fileId, name)
      writePointer(fileId, name)
      return Promise.resolve()
    },

    forget: async () => {
      const pointer = readPointer()
      try {
        localStorage.removeItem(DRIVE_POINTER_KEY)
      } catch {
        // Nothing to do about it, and nothing depends on it having worked.
      }
      // The revision that was recorded describes a pairing that is being taken apart.
      if (pointer !== undefined) await mark.forget(pointer.fileId)
    },

    // Leaving the Google account: the token goes, and so does everything this computer
    // learned about the account's Drive while signed in.
    //
    // Nothing is deleted in Drive and nothing is revoked with Google. The gradebook stays
    // exactly where it is, and signing in again finds it, because Drive is matched on
    // which gradebook a file holds rather than on the id remembered here.
    signOut: async () => {
      await auth.signOut()
      names.clear()
      folders.clear()
    },
  }
}
