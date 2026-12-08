import { fetch as throughRust } from '@tauri-apps/plugin-http'

import {
  type FilePurpose,
  type LicenseProof,
  type PersistenceError,
  type WritableFile,
  canBeMarkedAsSeen,
  createDesktopGoogleAuth,
  createDriveApi,
  createGoogleAuth,
  runningInDesktopApp,
} from '@/persistence'

import {
  type FileLocation,
  type FileSupport,
  type PlaceAccess,
  browserFileSupport,
  desktopFileSupport,
} from './file-support'

import { createDriveSupport } from './drive-support'

// Where a gradebook can be kept, with the platform's own name for a file sealed inside.
//
// A platform names a file in its own terms: the desktop app has a path, a browser has
// only a handle a dialog gave it, and neither can be turned into the other. FileSupport
// is written per platform and typed in that platform's terms, which is right for whoever
// writes one and wrong for the store that has to choose between them -- a store holding
// one of these had to name the type, and a store holding two cannot, because there is no
// single type to name.
//
// So the type goes in and does not come out. Everything below is written in terms of a
// gradebook that has already been found, and nothing above this file can name a handle
// or a path again.

export type PlaceKind = 'deviceFile' | 'drive'

// What happened when a place was asked to call the gradebook something else.
//
// Renamed without its reference, because above this line there is no reference to name:
// which file a place is holding is the place's own business, and only the name and the
// reason are anyone else's.
export type RenameOutcome =
  | { kind: 'renamed'; name: string }
  // Renamed the only way this place could manage it: by writing the gradebook to a new
  // file of that name, which the teacher named in a dialog. The file they had before is
  // left exactly as it was, which is the part the interface has to say out loud.
  | { kind: 'newFile'; name: string }
  | { kind: 'unsupported' }
  | { kind: 'refused'; why: string }

// One named gradebook in one place, with the platform's reference already bound to it.
// The name comes with it because the name is wanted on screen before the app is allowed
// to touch the file.
export type OpenedFile = {
  readonly place: PlaceKind
  readonly name: string
  accessTo: () => Promise<PlaceAccess>
  requestAccess: () => Promise<PlaceAccess>
  writable: () => WritableFile
  remember: () => Promise<void>
  // Where this gradebook is, to the extent the place will say so without being asked to
  // go and find out. Always answerable, because the name is always known.
  location: () => FileLocation
  // The fuller answer from a place that has to ask elsewhere for it, absent where there
  // is nothing more to learn. Slow and allowed to come to nothing, so whoever calls it
  // must already be showing the teacher the answer above.
  settledLocation?: () => Promise<FileLocation>
  // Where the teacher last put a backup, so the next dialog starts there. Only the
  // desktop app can act on this; a browser remembers folders itself, per dialog.
  noteAsBackupLocation?: () => Promise<void>
  // Says that the teacher has looked at both copies and chosen, so the next write may
  // replace what is there. Only a place that can tell one computer's copy from another's
  // has anything to be told, which means Google Drive and not a file on a disk.
  markAsSeen?: () => Promise<void>
  // The same, for what the last read of this file downloaded rather than for whatever is
  // there by now. What a settlement that has just read the place means: another computer
  // can write in the seconds it takes to bring the two together, and marking its revision
  // would let the write that settles it replace that work. See markReadAsSeen on the
  // Drive file.
  markReadAsSeen?: () => Promise<void>
  // Whether this place will take a new name at all, asked of this file rather than of the
  // place in general: in a browser it is a property of the handle, and a browser that will
  // not rename what it was given is the one place the teacher's name cannot be applied.
  readonly canBeRenamed: boolean
  // Calls the gradebook what the teacher asked, answering with what happened. See
  // RenameOutcome for why a place that cannot rename and a name that is taken are
  // different answers.
  renameTo?: (name: string) => Promise<RenameOutcome>
}

export type GradebookPlace = {
  readonly kind: PlaceKind
  // Whether the teacher picks the file here, in a dialog they drive.
  //
  // True of a file on this computer, where pickNew opens a save dialog and whatever comes
  // back is their choice. False of Google Drive, which has no dialog at all: this app sees
  // only the gradebooks it made itself, so pickNew finds the one holding this gradebook or
  // makes one, and there is nothing for a teacher to choose between.
  //
  // The interface needs it because offering to choose where there is no choice is worse
  // than offering nothing: in Drive it signed the teacher in again, to find the same file,
  // and could leave a second gradebook behind if it did not.
  readonly teacherChoosesTheFile: boolean
  // Whether this place can be used here at all. A hint, never a promise.
  available: () => boolean
  // The promise, for a place that has to go and find out. Absent where the hint above is
  // already the whole answer. Asked once on the way in, and asks the teacher nothing.
  settleAvailable?: () => Promise<boolean>
  // Consent that comes before there is a file, for a place that needs permission to go
  // looking. Absent where choosing the file is itself the permission: see requestConsent
  // in file-support. Needs a click, like everything else that can put a window up.
  requestConsent?: () => Promise<PlaceAccess>
  // What went wrong the last time this place answered with nothing rather than a reason.
  lastProblem?: () => PersistenceError | undefined
  // Both of these have to be called from something the teacher clicked, because a
  // browser only opens a file dialog while it believes a person asked for one.
  pickNew: (suggestedName: string, purpose?: FilePurpose) => Promise<OpenedFile | undefined>
  pickExisting: (purpose?: FilePurpose) => Promise<OpenedFile | undefined>
  readRemembered: () => Promise<OpenedFile | undefined>
  // Where this place would put a gradebook if nobody said, if it can say without asking
  // anyone anything. Absent on a place that cannot: see defaultRef in file-support.
  defaultFile?: (suggestedName: string) => Promise<OpenedFile | undefined>
  forget: () => Promise<void>
  // Signing out of the account this place belongs to, for a place that has one. Absent
  // on a folder on this computer, which is not an account and cannot be left.
  //
  // More than forget: forget is this computer letting go of one gradebook, and leaves the
  // teacher signed in so that opening another needs no sign-in. This is the teacher done
  // with the account itself, so the next sign-in asks which account they want.
  signOut?: () => Promise<void>
}

// The one place the reference type is still named, and the reason nothing else has to.
export function placeFrom<Ref>(kind: PlaceKind, support: FileSupport<Ref>): GradebookPlace {
  const defaultRef = support.defaultRef
  const bind = (initial: Ref): OpenedFile => {
    // None of the three is a constant, because renaming changes all of them: on the
    // desktop the reference is a path, so giving the file another name gives it another
    // reference and the writable built around the old one would be writing to a file
    // that is no longer there. Everything below reads them through this one holder, so
    // there is nowhere left holding a stale one.
    let ref = initial
    // Made once and kept. Building one is only assembling an object around the
    // reference, but the caller asking for the name and then asking for the file used
    // to build two of them for the same gradebook.
    let file = support.writableFor(ref)
    const noteBackupLocation = support.noteBackupLocation
    const settleLocation = support.settleLocation
    const renameTo = support.renameTo
    const canRenameHere = support.canRenameHere

    // A location is reported as the place gives it, and is not overwritten with the name
    // this app remembers.
    //
    // It used to be. The reason was that a browser handle's name went stale after a
    // rename, and the override hid that -- but it hid every other disagreement with it,
    // including the one that matters: a rename that quietly failed here while the copy in
    // Google Drive took the new name went on showing both as the name the teacher typed.
    // Each place now answers with what its file is really called (see browserFileName for
    // how the browser does it without trusting the handle), so the interface can show a
    // divergence instead of painting over it.

    return {
      place: kind,
      // Asked of the file each time rather than captured.
      //
      // A name taken when the file was opened is a name from before the teacher renamed
      // it -- or, on a second computer, from before somebody renamed it elsewhere. Each
      // place already answers with what its file is really called (see browserFileName for
      // how the browser does it without trusting the handle), so there is nothing here
      // worth remembering on their behalf, and a captured one is how a stale name got
      // written back over a fresh one every time a disagreement was settled.
      get name() {
        return file.name
      },
      accessTo: () => support.accessTo(ref),
      requestAccess: () => support.requestAccessTo(ref),
      writable: () => file,
      remember: () => support.remember(ref, file.name),
      location: () => support.locationOf(ref),
      // Asked of the file this place is actually holding, not answered from the support
      // having a rename at all. Every browser build defines one; only some browsers have
      // anything behind it, and answering from the function's existence is what used to
      // offer a Rename button that quietly did nothing.
      get canBeRenamed() {
        if (renameTo === undefined) return false
        return canRenameHere === undefined || canRenameHere(ref)
      },
      ...(settleLocation === undefined ? {} : { settledLocation: () => settleLocation(ref) }),
      ...(noteBackupLocation === undefined
        ? {}
        : { noteAsBackupLocation: () => noteBackupLocation(ref) }),
      // Asked again at the moment of use rather than captured, because renaming rebuilds
      // the writable and a captured one would be the file as it was called before.
      ...(canBeMarkedAsSeen(file)
        ? {
            markAsSeen: async () => {
              if (canBeMarkedAsSeen(file)) await file.markAsSeen()
            },
            markReadAsSeen: async () => {
              if (canBeMarkedAsSeen(file)) await file.markReadAsSeen()
            },
          }
        : {}),
      ...(renameTo === undefined
        ? {}
        : {
            renameTo: async (wanted: string): Promise<RenameOutcome> => {
              const given = await renameTo(ref, wanted)
              // Only after the place agreed to it, so a rename it refused leaves the
              // teacher looking at the name their gradebook still has. The reason it gave
              // is carried out rather than dropped, which is the whole point of asking.
              if (given.kind !== 'renamed') return given
              ref = given.ref
              // Rebuilt around the reference the place answered with, which on the desktop
              // is a new path. The name comes back through the file from here on, because
              // the place recorded it as part of agreeing to the rename.
              file = support.writableFor(ref)
              await support.remember(ref, given.name)
              return { kind: 'renamed', name: given.name }
            },
          }),
    }
  }

  const settleAvailable = support.settleAvailable
  const requestConsent = support.requestConsent
  const lastProblem = support.lastProblem
  const signOut = support.signOut

  return {
    kind,
    teacherChoosesTheFile: support.teacherChoosesTheFile,
    available: support.available,
    ...(settleAvailable === undefined ? {} : { settleAvailable }),
    ...(requestConsent === undefined ? {} : { requestConsent }),
    ...(lastProblem === undefined ? {} : { lastProblem }),
    pickNew: async (suggestedName, purpose) => {
      const ref = await support.pickNew(suggestedName, purpose)
      return ref === undefined ? undefined : bind(ref)
    },
    pickExisting: async (purpose) => {
      const ref = await support.pickExisting(purpose)
      return ref === undefined ? undefined : bind(ref)
    },
    readRemembered: async () => {
      const remembered = await support.readRemembered()
      // The name is not carried in. Each support seeds its own from what it remembered,
      // and answers with the fresher of that and anything it has since been told.
      return remembered === undefined ? undefined : bind(remembered.ref)
    },
    ...(defaultRef === undefined
      ? {}
      : {
          defaultFile: async (suggestedName: string) => {
            const ref = await defaultRef(suggestedName)
            return ref === undefined ? undefined : bind(ref)
          },
        }),
    forget: support.forget,
    ...(signOut === undefined ? {} : { signOut }),
  }
}

// What this app can do, in the order the teacher is offered them.
//
// Each branch calls placeFrom with one platform's support, so the reference type is
// settled separately in each and never has to be named here. Choosing between the two
// supports first and passing the result would make one type out of two that have nothing
// in common, which is what used to need a cast through unknown.
//
// Google Drive is offered on both platforms, reached two different ways. Google refuses
// to sign anyone in inside an application's own window, so the desktop app hands the
// teacher to their real browser and waits to be called back on a port of its own: see
// desktop-google-auth. Above this line neither difference is visible, because Drive is a
// FileSupport either way.
//
// Keeping a gradebook in Google Drive is the premium part of this app, and premium says
// whether this teacher has it. The gate is here, deciding whether the place is built at
// all, rather than in the available() the Drive support hands back. Both would keep it
// off the screen, but only this one keeps it out of the way entirely: building the
// support reads the browser's storage for a pointer to a file and opens a database of its
// own to hold what Drive last agreed to, so a teacher who has bought nothing would end up
// with the leavings of a feature they were never offered. It is also what the desktop
// branch above already does with the same feature, for the same reason.
//
// The answer is a plain boolean, read when the app builds its stores, because that is
// when the list is settled: the home store filters it once and keeps what it got. So
// flipping the testing switch takes hold when the app is next opened, which is what the
// switch says.
export function placesHere(
  premium: boolean,
  // Which gradebook is open, asked for each time rather than passed once because the
  // places are built before anything has been read. Only Drive has any use for it: a
  // disk answers "is there one already?" with a folder the teacher is looking at, while
  // Drive has to be asked, and asking by name would find last year's.
  // The license this computer holds, sent with each Drive refresh so the token service can
  // check it with the shop.
  options: {
    gradebookId?: () => string | undefined
    license?: () => LicenseProof | undefined
  } = {},
): readonly GradebookPlace[] {
  const gradebookId = options.gradebookId
  const withLicense = options.license === undefined ? {} : { license: options.license }
  const forGradebook = gradebookId === undefined ? {} : { gradebookId }

  if (runningInDesktopApp()) {
    const onThisComputer = placeFrom('deviceFile', desktopFileSupport)
    if (!premium) return [onThisComputer]
    // The same Drive, reached two different ways.
    //
    // Signing in has to go out to the teacher's own browser here, because Google will not
    // do it inside an application's own window: see desktop-google-auth. And every
    // request has to be made from Rust rather than from the window, because a page served
    // from the app's own protocol is a foreign origin to Google and would be subject to
    // whatever its servers say about sharing across origins.
    //
    // Neither of those is visible above this line. Drive is a FileSupport either way, so
    // everything that keeps a copy there is the same code on both platforms.
    const auth = createDesktopGoogleAuth(withLicense)
    return [
      onThisComputer,
      placeFrom(
        'drive',
        createDriveSupport({
          auth,
          api: createDriveApi({
            token: () => auth.silentToken().map((held) => held.value),
            onUnauthorized: () => {
              auth.forgetToken()
            },
            fetch: throughRust,
          }),
          ...forGradebook,
        }),
      ),
    ]
  }

  const onThisComputer = placeFrom('deviceFile', browserFileSupport)
  if (!premium) return [onThisComputer]
  return [
    onThisComputer,
    placeFrom(
      'drive',
      createDriveSupport({ ...forGradebook, auth: createGoogleAuth(withLicense) }),
    ),
  ]
}

// The places this teacher would have been given if they had the premium version.
//
// The same question placesHere answers with `if (!premium) return [onThisComputer]`, asked
// the other way round, and here rather than anywhere else so that which places are paid
// for is written down once.
//
// It exists because the gate above keeps Drive off the screen by never building it, and a
// place that was never built cannot be shown. Without this a teacher on the free version
// meets no Google Drive anywhere in the app and never learns that keeping a copy there is
// something it does. That is the opposite of what the same app already does with Google
// Classroom, which is drawn for everyone and simply does not work without the paid
// version.
//
// Nothing is constructed and no storage is read, which is the whole point: naming a place
// has to stay free of the side effects that building one has, for the reason recorded
// above. So the answer is a list of names, not of places.
export function paidOnlyPlacesHere(premium: boolean): readonly PlaceKind[] {
  if (premium) return []
  return ['drive']
}
