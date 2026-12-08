import type { WritableFile } from '@/persistence'
import type { GradebookPlace, OpenedFile, PlaceAccess, PlaceKind, RenameOutcome } from '@/store'

// A place a copy of the gradebook is kept, standing still in memory.
//
// Every real place is the same handful of questions -- can this be reached, what is in
// it, write this -- so a string and a couple of flags answer all of them, and the rules
// that decide what happens when two copies disagree are tested without a file dialog, a
// disk or a Google sign-in. jsdom has none of those, so without this the paths that can
// lose a teacher's year could only be exercised by hand.

export type FakePlaceOptions = {
  // What is in the file already. Nothing means an empty file, which is what one the
  // teacher has just created looks like.
  text?: string
  // Whether the teacher has already told the app to keep a copy here.
  remembered?: boolean
  // What the file is called to begin with. Only matters for a test about names: whether a
  // copy followed one given on another computer, and whether a copy the teacher renamed
  // themselves was left alone.
  fileName?: string
  // What the platform says about reaching it. 'prompt' is a browser wanting asking again.
  access?: PlaceAccess
  // Whether asking for permission actually gets it. Defaults to yes; false stands for a
  // teacher who closes the browser's dialog, which leaves the place exactly as it was.
  grantOnRequest?: boolean
  // Whether this place can answer for itself with no dialog, which only the desktop
  // app's own folder does.
  hasDefault?: boolean
  // Set to make the next write fail.
  writeFails?: Error
  // Set to make saying the copy has been seen throw, which is what Google Drive does
  // when it cannot be reached, the teacher has been signed out, or the file is in the
  // bin. Thrown rather than answered, exactly as the real one throws.
  seeingFails?: Error
  // Whether this place turns out to work here once something asks. false stands for a
  // district that has turned apps like this one off: available() says yes until asked,
  // exactly as Google Drive's does before its script has been tried.
  worksHere?: boolean
  // Whether this place will take the name the teacher typed. false stands for a browser
  // that will not rename a file it was given, and says so before being asked.
  canRename?: boolean
  // Set to make renaming say no. The place still reports that it can rename, which is the
  // case worth having on its own: a name already taken in the folder, or a Drive that
  // could not be reached, is about this attempt rather than about the place.
  renameRefusedBecause?: string
  // Whether renaming makes a genuinely different reference, which is what the desktop app
  // does: there the reference is a path, so giving the file another name gives it another
  // path, and a writable built around the old one goes on writing to the old file.
  //
  // Left out, renaming keeps one reference that follows the name, which is what a browser
  // handle and a Google Drive id both do -- move() and a rename in Drive both leave the
  // reference pointing at the same file.
  renameRebindsFile?: boolean
  // What this place says when asked for permission before there is a file to ask about.
  // Given at all, the place has a consent step, which stands for Google Drive; left out,
  // it does not, which stands for a file on a disk where the dialog is the permission.
  consent?: PlaceAccess
  // Set to make picking come back with nothing even after consent was given, which is
  // what a network failure looks like from here.
  pickFails?: boolean
  // Whether looking for a gradebook that already exists finds one.
  nothingToOpen?: boolean
  // Whether the teacher picks the file in a dialog they drive. false stands for Google
  // Drive, which has no dialog: it finds the gradebook it made or makes one.
  teacherChoosesTheFile?: boolean
  // Whether this place belongs to an account that can be left. true stands for Google
  // Drive; a folder on this computer is not an account and has no sign-out.
  hasAnAccount?: boolean
  checkable?: boolean
}

export type FakePlace = {
  place: GradebookPlace
  // What is in the file now, so a test can read what was written to it.
  contents: () => string | undefined
  // What is in a file this place used to be called, so a test can tell a copy that
  // followed a rename from one that went on writing to the file as it was called.
  contentsOf: (fileName: string) => string | undefined
  // Somebody else's computer wrote to the same file.
  changedElsewhere: (text: string) => void
  // Make the next write fail, after this place has already been taken up. The option of
  // the same name only covers a place that fails from the start, and a copy found to
  // disagree while the app is open is the case that has to be set up afterwards.
  refuseNextWrite: (problem: Error) => void
  writes: () => number
  // How many times the file itself was read, which is what a place being asked what it
  // holds costs: for Google Drive that is the whole gradebook over the network.
  reads: () => number
  // Writes that landed on a file this place used to be called.
  writesTo: (fileName: string) => number
  seen: () => number
  // Of those, how many marked what the last read downloaded.
  seenAsRead: () => number
  remembered: () => boolean
  // How many times the teacher signed out of the account this place belongs to.
  signedOut: () => number
  // What was asked of this place, in order. The order is the point: permission has to be
  // asked for before the gradebook is looked for, because looking for it needs the
  // permission.
  asked: () => readonly string[]
  // The name the last file dialog was told to offer.
  suggested: () => string | undefined
}

export function fakePlace(kind: PlaceKind, options: FakePlaceOptions = {}): FakePlace {
  const state = {
    access: options.access ?? 'granted',
    remembered: options.remembered ?? false,
    seen: 0,
    seenAsRead: 0,
    reads: 0,
    writeFails: options.writeFails,
    signedOut: 0,
  }

  let fileName = options.fileName ?? `gradebook-in-${kind}.greatbook.json`

  // Every file this place has been called, by name.
  //
  // More than one only ever matters after a rename, and then only where renaming makes a
  // new reference. It is what lets a test say that a copy followed its file rather than
  // going on writing to the name the file used to have.
  const files = new Map<string, { text: string | undefined; writes: number }>()
  const fileAt = (name: string): { text: string | undefined; writes: number } => {
    const found = files.get(name)
    if (found !== undefined) return found
    const made = { text: undefined as string | undefined, writes: 0 }
    files.set(name, made)
    return made
  }
  fileAt(fileName).text = options.text

  const writableFor = (nameNow: () => string): WritableFile => ({
    ...(options.checkable === true
      ? {
          changedSinceLastSeen: () => Promise.resolve({ kind: 'unchanged' as const }),
        }
      : {}),
    get name() {
      return nameNow()
    },
    read: () => {
      state.reads += 1
      return Promise.resolve(fileAt(nameNow()).text)
    },
    write: (text) => {
      const problem = state.writeFails
      if (problem !== undefined) {
        state.writeFails = undefined
        return Promise.reject(problem)
      }
      const held = fileAt(nameNow())
      held.text = text
      held.writes += 1
      return Promise.resolve()
    },
  })

  // A reference that follows the name, which is a browser handle and a Drive id.
  const following = writableFor(() => fileName)

  const canRename = options.canRename ?? false
  const rebinds = options.renameRebindsFile ?? false

  const opened: OpenedFile = {
    place: kind,
    get name() {
      return fileName
    },
    accessTo: () => Promise.resolve(state.access),
    requestAccess: () => {
      if (options.grantOnRequest !== false) state.access = 'granted'
      return Promise.resolve(state.access)
    },
    // A place that rebinds hands out a reference bound to the name it has right now, so
    // one taken before a rename goes on writing where it was pointed. One that follows
    // hands out the same reference every time.
    writable: () => {
      if (!rebinds) return following
      const boundTo = fileName
      return writableFor(() => boundTo)
    },
    remember: () => {
      state.remembered = true
      return Promise.resolve()
    },
    location: () => ({ kind: 'nameOnly', name: fileName }),
    canBeRenamed: canRename,
    // Only a place that can tell one computer's copy from another's has anything to be
    // told, so this stands for Google Drive rather than for a file on a disk.
    markAsSeen: () => {
      if (options.seeingFails !== undefined) return Promise.reject(options.seeingFails)
      state.seen += 1
      return Promise.resolve()
    },
    // Counted with the one above, and apart from it too: which of the two a settlement
    // used is the difference between marking what it read and marking whatever is there
    // by now.
    markReadAsSeen: () => {
      if (options.seeingFails !== undefined) return Promise.reject(options.seeingFails)
      state.seen += 1
      state.seenAsRead += 1
      return Promise.resolve()
    },
    ...(canRename
      ? {
          renameTo: (wanted: string): Promise<RenameOutcome> => {
            const why = options.renameRefusedBecause
            if (why !== undefined) return Promise.resolve({ kind: 'refused', why })
            const was = fileName
            fileName = wanted.endsWith('.greatbook.json') ? wanted : `${wanted}.greatbook.json`
            // The file moves with its name, which is what every real place does: nothing
            // is written and nothing is re-read, it is the same gradebook under another
            // name.
            if (fileName !== was) {
              fileAt(fileName).text = fileAt(was).text
              files.delete(was)
            }
            return Promise.resolve({ kind: 'renamed', name: fileName })
          },
        }
      : {}),
  }

  let works = true
  // The name the last dialog was told to offer, which is what a teacher sees in the box.
  let suggested: string | undefined
  const asked: string[] = []

  const place: GradebookPlace = {
    kind,
    available: () => works,
    ...(options.consent === undefined
      ? {}
      : {
          requestConsent: () => {
            asked.push('consent')
            return Promise.resolve(options.consent ?? 'granted')
          },
        }),
    ...(options.worksHere === undefined
      ? {}
      : {
          settleAvailable: () => {
            works = options.worksHere ?? true
            return Promise.resolve(works)
          },
        }),
    pickNew: (suggestedName) => {
      asked.push('pick')
      suggested = suggestedName
      return Promise.resolve(options.pickFails === true ? undefined : opened)
    },
    teacherChoosesTheFile: options.teacherChoosesTheFile ?? true,
    // Nothing to open, which is a real answer rather than a failure: a Drive signed in to
    // with the teacher's other Google account holds none of their gradebooks, and looking
    // in it succeeds and finds nothing.
    pickExisting: () => Promise.resolve(options.nothingToOpen === true ? undefined : opened),
    readRemembered: () => Promise.resolve(state.remembered ? opened : undefined),
    ...(options.hasDefault === true ? { defaultFile: () => Promise.resolve(opened) } : {}),
    forget: () => {
      state.remembered = false
      return Promise.resolve()
    },
    ...(options.hasAnAccount === true
      ? {
          signOut: () => {
            state.signedOut += 1
            // Deliberately nothing else. The file this place stands for is in an account
            // somewhere and signing out does not reach it, which is the thing the app
            // promises the teacher.
            return Promise.resolve()
          },
        }
      : {}),
  }

  return {
    place,
    contents: () => fileAt(fileName).text,
    contentsOf: (name) => files.get(name)?.text,
    changedElsewhere: (text) => {
      fileAt(fileName).text = text
    },
    refuseNextWrite: (problem) => {
      state.writeFails = problem
    },
    writes: () => fileAt(fileName).writes,
    writesTo: (name) => files.get(name)?.writes ?? 0,
    seen: () => state.seen,
    seenAsRead: () => state.seenAsRead,
    reads: () => state.reads,
    remembered: () => state.remembered,
    signedOut: () => state.signedOut,
    asked: () => asked,
    suggested: () => suggested,
  }
}
