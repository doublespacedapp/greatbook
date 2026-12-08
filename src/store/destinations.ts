import { type Result, err, ok } from 'neverthrow'
import { type StoreApi, createStore } from 'zustand/vanilla'

import { storage } from '@/copy'
import { canonicalJson } from '@/domain/canonical'
import { type CalendarDate, type Instant, now, todayLocal } from '@/domain/dates'
import { schoolYearLabel, schoolYearStartFor } from '@/domain/defaults'
import type { Question, Side } from '@/domain/bring-together'
import { bringOverWhatIsOnlyThere } from '@/domain/what-is-only-there'
import type { Gradebook } from '@/domain/schema'
import {
  type BaseDocumentStore,
  type Differences,
  type GradebookRepository,
  type WritableFile,
  GRADEBOOK_FILE_EXTENSION,
  PersistenceError,
  withGradebookExtension,
  canBeToldItWasSeen,
  canSayIfItChanged,
  createBaseDocumentStore,
  createFileRepository,
  deserializeGradebook,
  mustNotBeWrittenOver,
  onlyTheTeacherCanSettle,
  runningInDesktopApp,
} from '@/persistence'

import type { CopyState, Copies } from './copies'
import { type FileLocation, fileNameIn, plainName } from './file-support'
import type { GradebookStore } from './gradebook-store'
import { adoptComparedDocument, requireSavedWorkingCopy } from './document-coordinator'
import {
  type GradebookPlace,
  type OpenedFile,
  type PlaceKind,
  type RenameOutcome,
  placesHere,
} from './places'
import { withWhatWasTyped } from './typed-during-take'

// Where copies of the gradebook are kept, besides the working copy.
//
// There is one gradebook. It lives in this browser's own storage, which is what autosave
// writes and what every view reads, and that never changes. What this decides is which
// other places a copy of it is kept in: a file the teacher owns, their Google Drive, both,
// or neither.
//
// A teacher is never asked which copy to use. Copies are the same gradebook by
// definition, so the app settles a difference between them rather than presenting it as a
// choice, and the only difference it will not settle by itself is the one where both sides
// have moved on since they last agreed. That one stops and asks, because deciding it by
// timestamp would mean silently discarding an afternoon, and the stamps in a gradebook do
// not order it anyway.

export type Destination = {
  where: PlaceKind
  // Where the copy is, as far as the place will say. A path on this computer's app, a
  // folder path in Drive, a bare name in a browser.
  location: FileLocation
  // Where the copy stands, with when it fell behind and whether it has stopped catching
  // up by itself: see CopyStatus.
  status: CopyState & { behindSince?: Instant; stalled?: true }
  // Whether this copy will take the name the teacher typed. False only where the
  // platform cannot rename what it was given.
  canBeRenamed: boolean
  // Whether there is another file to choose here. False for Google Drive, which has no
  // dialog: see teacherChoosesTheFile on GradebookPlace.
  canBeChosen: boolean
  // Whether this copy can be signed in to again. True of Google Drive, whose token dies
  // with the session, and what lets a row saying "sign in to Google" carry a button that
  // does it.
  canSignInAgain: boolean
  // What happened the last time this copy was asked to take the gradebook's name, when it
  // did not simply take it. Absent until something has been asked of it.
  //
  // Here so the row that could not follow the name can say so beside the name it kept. It
  // used to be nowhere: the answer each place gave was thrown away, so a rename that
  // failed in a browser and succeeded in Google Drive left the two copies under different
  // names with nothing anywhere saying why.
  rename?: RenameOutcome
}

// A difference the app will not settle on its own.
export type Disagreement = {
  where: PlaceKind
  location: FileLocation
  // Two unrelated gradebooks rather than two copies of one, which is never settled by
  // combining or by taking the newer.
  differentGradebooks: boolean
  // The differences left after the two copies were brought together as far as they go.
  //
  // Nothing here is the old whole-document choice, and it means what it always meant: the
  // two could not be combined at all, so keeping one of them sets the other aside. Anything
  // here is the better offer -- these few things, each answered on its own, with everything
  // else already added up.
  differences: Differences | undefined
  // Which way each has been answered so far.
  //
  // Kept here rather than in the panel because it has to outlive it: an answer is carried
  // back into a fresh comparison, and a comparison that produces new questions has to keep
  // the answers that got it there. A teacher who closes the panel and opens it again finds
  // their answers where they left them.
  answered: ReadonlyMap<string, Side>
}

// A copy this app was keeping and can still name, but is no longer allowed to write to.
//
// Its own thing rather than a Destination with a bad status, because it is not being kept
// at all: nothing is written there and nothing was read from it, so it has no status to
// report. What it has instead is a way back, which is a click.
export type Waiting = {
  where: PlaceKind
  location: FileLocation
}

// What asking for a waiting copy back came to. Apart from each other because the teacher
// is owed different words for each: a sign-in that did not happen, and one that did while
// the copy still could not be brought in, used to read the same -- "Google did not sign
// you in" -- to a teacher who had just watched Google sign them in.
export type AllowedAgain =
  // Nothing was waiting there, so nothing was asked.
  | { kind: 'nothingWaiting' }
  // The browser, or Google, did not give permission back.
  | { kind: 'notGiven' }
  // Given, and the copy is taken up, or has become a question for the teacher.
  | { kind: 'broughtIn' }
  // Given, and the copy is still waiting: what was read could not be taken up, for the
  // reason here where there is one.
  | { kind: 'notBroughtIn'; problem: PersistenceError | undefined }

export type DestinationsState = {
  // False until the app has worked out what is kept where. Nothing is shown before it.
  ready: boolean
  // Whether this is the Windows or macOS app rather than a browser. The interface needs
  // it for wording and cannot ask the platform itself.
  desktop: boolean
  // Which places could be used here at all, in the order to offer them.
  offered: readonly PlaceKind[]
  // Places this app has, and this teacher does not, because they are part of the paid
  // version. Shown on the screens that list places, switched off, so a teacher on the
  // free version learns the feature is there rather than never meeting it.
  //
  // Kept apart from offered, and disjoint from it by construction: a paid-only place was
  // never built, so it is not in the array start() filters, and nothing that walks offered
  // can reach one and try to turn it on.
  //
  // The two are not symmetrical, and honestly so. offered can shrink after start() when a
  // district turns out to have blocked Google Drive, while this list cannot learn that,
  // because finding out means asking with a support that was never built. That is the
  // right trade: the row is saying what buying gets you, not promising the network will
  // agree.
  paidOnly: readonly PlaceKind[]
  kept: readonly Destination[]
  // Copies this app remembers and may no longer write to, which a browser can decide at
  // any time between one opening and the next.
  //
  // Worth its own list because the alternative is what this used to do: pass over the
  // file in silence, leaving a teacher whose gradebook was in a file being told nothing
  // and kept nowhere but this browser.
  needsPermission: readonly Waiting[]
  // Set when a copy cannot be settled without the teacher. It blocks nothing: the
  // gradebook is open and editable throughout, and only that one copy waits.
  disagreement: Disagreement | undefined
  problem: PersistenceError | undefined

  start: () => Promise<void>
  // Asks for a lapsed permission back, and takes the copy up again where it is given.
  // Needs a click, like every other permission in a browser.
  allowAgain: (where: PlaceKind) => Promise<AllowedAgain>
  // Signs in again to a place whose sign-in ran out, and carries on keeping the copy
  // there. Not turnOn: that treats the place as new and forgets what the two copies last
  // agreed on, so a lapse with unsent marks on this computer came back as a choice between
  // two whole gradebooks. Needs a click.
  signInAgain: (where: PlaceKind) => Promise<void>
  // Sends what this place is owed and asks it what it holds, now rather than when each is
  // next due. What a banner about a copy that has stopped catching up offers.
  tryAgain: (where: PlaceKind) => Promise<void>
  // Both need a click. A browser opens a file dialog, or a Google sign-in, only while it
  // believes a person asked for one.
  turnOn: (where: PlaceKind) => Promise<void>
  // Taking up a gradebook that is already there, rather than putting this one somewhere.
  //
  // The same act as turnOn from the place's side -- permission, a file, settle, remember --
  // and the opposite from the teacher's: turnOn asks where this gradebook should go and
  // opens a save dialog, while this asks which gradebook to open and looks for one that
  // exists. A teacher arriving on a second computer has the second question, and until
  // this there was no way to ask it: the wizard made them build a gradebook they already
  // had.
  //
  // Answers whether a gradebook was found, because the screens that offer this have
  // something to say when none was -- an empty Drive reads as a teacher who signed in to
  // the wrong Google account, and saying nothing would look like a dead button.
  openExisting: (where: PlaceKind) => Promise<boolean>
  turnOff: (where: PlaceKind) => Promise<void>
  // Leaving the account a place belongs to, which is how a teacher changes which Google
  // account the app uses. Stops keeping the copy first, because a copy that is being kept
  // to an account nobody is signed in to is a copy that fails on the next change.
  //
  // Nothing is deleted anywhere but on this computer: the gradebook stays in the
  // teacher's Drive and signing in again finds it.
  //
  // Answers whether there was anything to sign out of, so a place without an account --
  // a folder on this computer -- is a no rather than a silent nothing.
  signOutOf: (where: PlaceKind) => Promise<boolean>
  // Whether that can be asked of this place at all, which is what decides if the button
  // is drawn. A place with no account has nothing to leave.
  canSignOutOf: (where: PlaceKind) => boolean
  // Moves the copy somewhere else. Stopping and starting rather than a move of its own,
  // because the old copy is the teacher's file and this app has no business deleting it,
  // and because what the two last agreed on describes the old pairing and would answer
  // wrongly about the new one.
  change: (where: PlaceKind) => Promise<void>
  // What the teacher calls their gradebook, applied to every copy being kept.
  //
  // One name rather than one per place. They are copies of one gradebook, so a teacher
  // who calls it Room 14 means Room 14 wherever it is, and two names for the same thing
  // is exactly the confusion the app is meant to spare them. A place that will not take
  // it is reported rather than holding the others back, and never passed over in silence.
  rename: (name: string) => Promise<void>
  // Asks the places that have to go and find out where their copy actually sits.
  //
  // Only Google Drive has anything to add, and only a folder chain: a file on a disk
  // already said the whole of where it is. Slow, allowed to come to nothing, and never
  // waited on -- every row is already showing what its place could say without asking, so
  // this only ever makes an answer fuller.
  settleLocations: () => Promise<void>
  // Writes every copy now rather than when it is next due, for the teacher who wants to
  // see it happen before closing the lid.
  writeNow: () => Promise<void>
  // Settling a disagreement, both of which need a click for the same reason.
  //
  // These two are the last resort now rather than the only offer: each sets a whole
  // afternoon aside, and they are what is left when the two copies could not be combined
  // at all. Where they could, answerDifference below settles the few things left over and
  // neither side is set aside.
  keepWhatIsHere: () => Promise<void>
  takeWhatIsThere: () => Promise<void>
  // Answers one of the differences left over from bringing two copies together.
  //
  // Recorded and nothing more: answering them one at a time against the document would
  // mean a half-merged gradebook on screen with the rest still to decide, and no way back
  // to the copy it started as. A teacher can change any answer, as often as they like,
  // until they say they are done.
  answerDifference: (key: string, side: Side) => void
  // Carries the whole set of answers back into a fresh comparison, and applies what comes
  // of it.
  //
  // Its own act rather than something the last answer sets off. Applying on the last click
  // meant a teacher choosing the third of three had the panel close under them and the
  // gradebook change, with no moment in between to look at what they had chosen -- and no
  // way to answer the last one first and then think again about the first.
  //
  // Does nothing while any of them is unanswered, so a stale press cannot half-apply a set.
  settleDifferences: () => Promise<void>
  // Writes a copy somewhere the teacher names, for backups, and reads one back.
  //
  // Here because this is where the file dialogs are. Never Google Drive, even when that
  // is the only place a copy is kept: a backup is a file the teacher puts where they
  // choose, and asking them to sign in to Google to take one would make the plainest
  // safeguard in the app depend on an account and a network. 'unsupported' means there is
  // no dialog to offer and the caller should fall back to an ordinary download, which
  // every browser can do.
  saveCopyAs: (
    suggestedName: string,
    text: string,
  ) => Promise<
    | { kind: 'saved'; name: string }
    | { kind: 'canceled' }
    | { kind: 'unsupported' }
    | { kind: 'failed'; message: string }
  >
  readCopyFrom: () => Promise<
    | { kind: 'read'; name: string; text: string }
    | { kind: 'canceled' }
    | { kind: 'unsupported' }
    | { kind: 'failed'; message: string }
  >
}

export type DestinationsStore = StoreApi<DestinationsState>

export type DestinationsDeps = {
  gradebook: GradebookStore
  // The working copy, in this browser's own storage. Every other copy is written after it
  // on every save, which is what makes a file that is locked or a network that is gone
  // mean "that copy is a moment behind" rather than "the work is gone".
  shadow: GradebookRepository
  copies: Copies
  places?: readonly GradebookPlace[]
  // Left out, nothing is paid-only and every screen looks as it did. Given, these names
  // are shown switched off. Not derived from places, because the whole point is that a
  // paid-only place is one that was never built.
  paidOnly?: readonly PlaceKind[]
  // What each place and this computer last agreed on, one record per place. Left out, a
  // copy that differs from the working one is always a disagreement.
  agreementFor?: (where: PlaceKind) => BaseDocumentStore
  today?: () => CalendarDate
  desktop?: boolean
  // Keeps a copy of the gradebook as it is right now, before it is replaced.
  //
  // A function rather than the store that does it, so this knows only that something is
  // kept and not where or how. It is what makes the sentence on the banner true: it has
  // always promised a copy is kept before either button acts, and nothing kept one.
  //
  // Left out, nothing is kept, which is what every test about choosing between two copies
  // wants -- and a failure here must never stop a teacher settling, so it is awaited and
  // then let go of.
  keepACopyFirst?: () => Promise<void>
}

// What to call a gradebook nobody has named, so one year's can be told from the next in a
// teacher's own folder. From the calendar rather than from the gradebook, because this is
// wanted before the gradebook has been read.
function suggestedName(today: CalendarDate): string {
  return storage.fileName.suggested(
    schoolYearLabel(schoolYearStartFor(today)),
    GRADEBOOK_FILE_EXTENSION,
  )
}

// What this gradebook is called: the name the teacher gave it, or the one its files
// already carry.
//
// Here rather than in the interface so that the fallback is the same sentence the file
// was named with. A gradebook nobody has named still has a name on screen, because its
// files do, and showing an empty box beside files called "Gradebook 2026-27" would be
// the app disowning a name it chose itself.
//
// From the gradebook's own school year rather than from today, which is what makes last
// year's gradebook go on being called last year's.
export function gradebookName(gb: Gradebook): string {
  return (
    gb.meta.name ?? plainName(storage.fileName.suggested(gb.schoolYear, GRADEBOOK_FILE_EXTENSION))
  )
}

export function createDestinationsStore(deps: DestinationsDeps): DestinationsStore {
  const { gradebook, copies } = deps
  const today = deps.today ?? (() => todayLocal())
  const desktop = deps.desktop ?? runningInDesktopApp()
  // Every place this app knows about here, and separately the ones that turn out to work.
  //
  // Filtered on the way in rather than once at the start, because a place reached over a
  // network cannot say whether it works until something has tried: available() answers
  // from a client id alone, so a district that has turned apps like this one off would
  // still have been offered a copy in Google Drive on every screen.
  const known = deps.places ?? placesHere(false)
  const places = known.filter((place) => place.available())
  const agreementFor = deps.agreementFor ?? ((where) => createBaseDocumentStore(where))
  // Whatever went wrong keeping a copy, it must not be the thing that stops a teacher
  // settling a disagreement: they would be left with the notice on screen, both buttons
  // doing nothing, and no way past it.
  const keepACopyFirst = async (): Promise<void> => {
    try {
      await deps.keepACopyFirst?.()
    } catch {
      // Nothing to say. The copy would have been a convenience; what follows is the thing
      // the teacher actually pressed.
    }
  }
  const placeNamed = (where: PlaceKind): GradebookPlace | undefined =>
    places.find((place) => place.kind === where)

  // A backup goes to this computer and never to Google Drive. Writing one there would put
  // a second gradebook in Drive that this app had marked as its own, and looking for the
  // gradebook later would then find two.
  const forBackups = placeNamed('deviceFile')

  return createStore<DestinationsState>()((set, get) => {
    // The opened file behind each kept copy, so that settling a disagreement later can
    // reach the same file without asking the platform for it again.
    const opened = new Map<PlaceKind, OpenedFile>()

    // The same, for a file this app remembers and is not allowed to write to. Held for
    // the same reason: asking for the permission back has to reach the file the teacher
    // already chose, and a browser will not hand it over a second time without a dialog.
    const waiting = new Map<PlaceKind, OpenedFile>()

    // The same again, for a file whose copy could not be settled without the teacher.
    //
    // Needed because a place that is stuck is by definition not being kept, so it is not
    // in `opened`, and the pointer on this computer is not a fallback either: turning a
    // place on records it only after settling succeeds, and moving one to a new file
    // deletes it before settling begins. Without this map, both buttons on the notice had
    // no file to act on and did nothing at all, which is exactly what a teacher reported.
    const stuck = new Map<PlaceKind, OpenedFile>()

    // What each place said the last time it was asked to take the gradebook's name --
    // whether the teacher asked for that name here, or gave it on another computer and it
    // arrived inside the gradebook.
    //
    // The second of those is newer, and it does widen what this means: a row can now
    // carry a sentence about something nobody in front of the app asked for. That is
    // deliberate. A copy that could not take the name is called something different from
    // every other copy, and a teacher looking at one odd name out is better served by the
    // reason than by silence.
    //
    // A map here rather than a field written onto a Destination, because describe()
    // rebuilds the whole of `kept` from scratch every time a copy reports its status,
    // which is every few seconds. Anything written onto one of those objects would be
    // gone before a teacher had finished reading it.
    const renameOutcome = new Map<PlaceKind, RenameOutcome>()

    // The folders a place turned out to sit in, once it was asked.
    //
    // Only the folders are kept, never the whole location, so that a rename afterwards
    // still shows the new name: the name comes from the place every time, and this only
    // ever adds the part it could not say without going and asking.
    const folderPath = new Map<PlaceKind, readonly string[]>()

    // Where a copy is, with the folders filled in if this place has since been asked.
    //
    // The name always comes from the place, so a rename shows at once; the folders are
    // only ever added. A place that says a whole path already said everything.
    const locationOf = (where: PlaceKind, file: OpenedFile): FileLocation => {
      const said = file.location()
      const folders = folderPath.get(where)
      if (said.kind !== 'nameOnly' || folders === undefined || folders.length === 0) return said
      return { kind: 'folderPath', folders, name: said.name }
    }

    // What to put in the box when a file dialog opens.
    //
    // The gradebook's own name, so choosing a different file offers the name the teacher
    // already gave their gradebook rather than the one the app made up from the school
    // year. Only a gradebook that has not been read yet falls back to the calendar, which
    // is the first run and nothing else.
    const nameToSuggest = (): string => {
      const gb = gradebook.getState().gradebook
      if (gb === null) return suggestedName(today())
      return withGradebookExtension(gradebookName(gb))
    }

    // Gives the gradebook a name here the only way a browser will: by writing it to a new
    // file the teacher names in the dialog.
    //
    // For a place that will not rename what it was handed. Chrome is the case that matters:
    // it defines move() and refuses it for any file that came from a picker, so a teacher
    // who names their gradebook would otherwise be told it cannot be done and left looking
    // at a file called something else.
    //
    // Nothing is given up until a file has actually been chosen. Stopping first and picking
    // afterwards -- which is what saving somewhere else does -- would leave a teacher who
    // closed the dialog keeping no file at all.
    // Brings the files into line with a name the teacher gave this gradebook somewhere
    // else.
    //
    // rename() below only ever reaches the copies on the computer where the name was
    // typed. The name itself travels, because it is part of the gradebook; the file names
    // do not. So a teacher who renamed their gradebook on the laptop opened the desktop
    // app to a file still called what it was called in August.
    //
    // Never a dialog. renameByChoosingAFile just below is how a browser that will not
    // rename a file the teacher picked gets there instead, and it opens a save dialog --
    // unbearable at launch, at a teacher who did nothing. So only a copy that says it can
    // be renamed is asked, and one that cannot keeps the name it has and says why.
    //
    // No rollback either, which is the other thing separating this from rename(). There, a
    // teacher typed one name and half a rename would be incoherent, so a canceled dialog
    // puts every copy back. Here nobody typed anything, so a copy that refuses is left
    // alone rather than dragging the others back to a name the gradebook no longer has.
    const followTheName = async (wanted: string): Promise<void> => {
      const fileName = plainName(withGradebookExtension(wanted))
      let anyChanged = false
      for (const [where, file] of [...opened.entries()]) {
        if (plainName(fileNameIn(file.location())) === fileName) continue
        if (!file.canBeRenamed) {
          // Recorded rather than passed over, so the row can say why this one is called
          // something else. The sentence for it already exists.
          renameOutcome.set(where, { kind: 'unsupported' })
          anyChanged = true
          continue
        }
        const said = await file.renameTo?.(wanted)
        if (said === undefined) continue
        renameOutcome.set(where, said)
        anyChanged = true
      }
      if (anyChanged) describe()
    }

    const renameByChoosingAFile = async (where: PlaceKind, fileName: string): Promise<boolean> => {
      const place = placeNamed(where)
      if (place === undefined) return false
      const chosen = await place.pickNew(fileName)
      // Closed the dialog. The file they had is still being kept, untouched, under the
      // name it already had.
      if (chosen === undefined) return false

      // Nothing the teacher already has is given up until the new file has been read and
      // agreed with.
      //
      // Stopping first and settling afterwards is what this used to do, and it is a way to
      // lose a gradebook's file: anything that failed in between -- a file that would not
      // open, a record that would not clear -- left the app keeping nothing at all, with
      // the old file forgotten and the new one never taken up. settle() puts the new file
      // in place itself when it succeeds, so there is nothing to undo when it does not.
      try {
        // Only the record of what the old pairing agreed on, which is about to describe a
        // file that is no longer the one. Cleared before reading, so the new file is not
        // judged against an agreement that was never about it.
        await agreementFor(where).clear()
        if (!(await settle(chosen))) return false
        waiting.delete(where)
        describeWaiting()
        await chosen.remember()
        await copies.writeAll('asked')
        return true
      } catch (cause) {
        settlingFailed(cause)
        return false
      }
    }

    const describeWaiting = (): void => {
      set({
        needsPermission: [...waiting.entries()].map(([where, file]) => ({
          where,
          location: file.location(),
        })),
      })
    }

    // The file this place writes to, asked for at the moment of use rather than captured.
    //
    // Renaming rebuilds the writable, because on the desktop the reference is a path and
    // giving the file another name gives it another reference. A repository built around
    // the writable as it was would go on writing to the old path for ever: every save
    // after a rename recreated the file under its old name, leaving two files and a
    // gradebook whose real copy had quietly stopped being updated.
    //
    // The same rule markAsSeen already follows in places.ts, for the same reason.
    const asItIsNow = (file: OpenedFile): WritableFile => ({
      get name() {
        return file.writable().name
      },
      read: () => file.writable().read(),
      write: (text: string) => file.writable().write(text),
      // Carried through rather than left behind. This wrapper is the only thing the
      // repository ever sees, so a capability missing from here is a capability the
      // repository does not have -- and a place that cannot be asked whether it moved on
      // is a place the app never goes and looks at. Decided from the writable as it is
      // now, and reached through the live one at the moment of use, the same way the two
      // above are.
      ...(canSayIfItChanged(file.writable())
        ? {
            changedSinceLastSeen: async () => {
              const writable = file.writable()
              return canSayIfItChanged(writable)
                ? await writable.changedSinceLastSeen()
                : { kind: 'unchanged' as const }
            },
          }
        : {}),
      // And the other way round: the repository is the only thing that knows when it has
      // resolved what a place holds, so it is the only thing that may say the place has
      // been seen. Left off this wrapper, it could not say it, and a Drive copy would go
      // back to refusing every write after the first read of a session.
      ...(canBeToldItWasSeen(file.writable())
        ? {
            markAsSeen: async () => {
              const writable = file.writable()
              if (canBeToldItWasSeen(writable)) await writable.markAsSeen()
            },
            markReadAsSeen: async () => {
              const writable = file.writable()
              if (!canBeToldItWasSeen(writable)) return
              if (writable.markReadAsSeen !== undefined) await writable.markReadAsSeen()
              else await writable.markAsSeen()
            },
          }
        : {}),
    })

    const repositoryFor = (file: OpenedFile): GradebookRepository =>
      createFileRepository({
        file: asItIsNow(file),
        shadow: deps.shadow,
        base: agreementFor(file.place),
        onWrote: () => {
          if (get().problem !== undefined) set({ problem: undefined })
        },
      })

    const describe = (): void => {
      const statuses = new Map(copies.statuses().map((s) => [s.where, s]))
      set({
        kept: [...opened.entries()].map(([where, file]) => {
          const said = renameOutcome.get(where)
          const place = placeNamed(where)
          return {
            where,
            location: locationOf(where, file),
            status: statuses.get(where) ?? { kind: 'behind', why: 'waiting' },
            canBeRenamed: file.canBeRenamed,
            canBeChosen: place?.teacherChoosesTheFile ?? false,
            // A place with a consent step of its own is one whose sign-in can lapse, which
            // is Google Drive and nothing else. Asked of the place rather than kept as a
            // second field on it, so there is one answer to the question.
            canSignInAgain: place?.requestConsent !== undefined,
            ...(said === undefined ? {} : { rename: said }),
          }
        }),
      })
    }

    // The copies are written on their own beat, so the only way the interface hears that
    // one went is to listen for it.
    //
    // Without this, the status on screen was whichever one was true the last time
    // something happened to call describe -- and for a place taken up on the way in, that
    // was the state it was created in. So a copy being written perfectly well every time
    // it came due said "Saving shortly" for ever, and the only thing that ever corrected
    // it was the teacher pressing a button that happened to redescribe.
    // Whether the name now being written onto the gradebook is one a teacher typed here.
    //
    // rename() below takes the copies through a longer road than this ever could: it
    // offers a new file where a browser will not rename one, and it puts every copy back
    // if the teacher closes that dialog. So what it recorded on each row is the better
    // answer, and this must not come along afterwards and overwrite it with a worse one.
    let renamingHere = false

    // A name that came from somewhere else.
    //
    // Every way a newer gradebook can arrive ends in the same place -- opening a copy on
    // the way in, the teacher choosing which of two copies wins, a copy that turned out to
    // have moved on while the app sat open -- so this listens for the name changing rather
    // than being remembered at each of them. It was three call sites and about to be four.
    //
    // On the gradebook's own name and never on what a file is called. meta.name is what
    // every copy is named after, so this is the app following its own rule; making a
    // file's name authoritative would quietly propagate a rename the teacher made in Drive
    // themselves, which places.ts forbids and which Settings expressly invites them to do.
    //
    // It cannot start a rename going back and forth between two computers. The flow is one
    // way, from the gradebook to the file names: nothing here touches meta or marks the
    // gradebook dirty, so no write follows, and Drive's own rename changes only the file's
    // metadata and so cannot move the revision that the write check and the new check both
    // measure. The local rename() passes through here too and finds nothing to do, because
    // it renames the files first on purpose.
    gradebook.subscribe((state, previous) => {
      if (renamingHere) return
      const wanted = state.gradebook?.meta.name
      // An unnamed gradebook must never become a rename to the name the app made up from
      // the school year: that fallback is not the teacher's and was never chosen.
      if (wanted === undefined || wanted === previous.gradebook?.meta.name) return
      void followTheName(wanted)
    })

    copies.subscribe((statuses) => {
      describe()
      const disagreement = get().disagreement
      if (
        disagreement !== undefined &&
        statuses.some((status) => status.where === disagreement.where && status.kind === 'upToDate')
      ) {
        stuck.delete(disagreement.where)
        set({ disagreement: undefined, problem: undefined })
      }

      // A copy can also be found to disagree long after the app opened: another computer
      // writes to the same file while a teacher is marking, and the next write here is
      // refused for exactly the reason settle() would have refused it.
      //
      // Raised here because nothing else can. Only settle() used to set this, and it runs
      // on the way in, so a divergence met mid-session became a status line in Settings
      // and nothing more -- the notice that offers the choice never appeared, and the
      // copy stayed stuck until the app was restarted.
      if (get().disagreement !== undefined) return
      for (const status of statuses) {
        if (status.kind !== 'needsYou') continue
        if (!onlyTheTeacherCanSettle(status.problem)) continue
        const file = opened.get(status.where)
        if (file === undefined) continue
        stuck.set(status.where, file)
        set({
          disagreement: {
            where: status.where,
            location: file.location(),
            differentGradebooks: status.problem.kind === 'differentGradebook',
            differences: status.differences,
            answered: new Map(),
          },
          problem: status.problem,
        })
        return
      }
    })

    // Brings one place into the set of copies being kept, having already read it.
    const nowKeeping = (
      file: OpenedFile,
      repository: GradebookRepository,
      holds?: Gradebook,
    ): void => {
      opened.set(file.place, file)
      // Whatever this place was stuck on has been answered by taking it up.
      stuck.delete(file.place)
      copies.keep(file.place, repository, holds)
      describe()
    }

    const stopKeeping = async (where: PlaceKind): Promise<void> => {
      opened.delete(where)
      stuck.delete(where)
      // Whatever this place said about a name it was asked to take is about a file that is
      // no longer being kept. Left behind, it would be shown against the next one.
      renameOutcome.delete(where)
      // A teacher turning a place off has answered the question the notice was asking, so
      // it goes with it rather than going on asking about a copy nobody wants kept.
      waiting.delete(where)
      describeWaiting()
      // And so does the notice offering a choice between two copies of it. Everything the
      // two buttons need was just cleared -- the file held back, the file being kept, the
      // pointer this computer remembered -- so leaving the notice up left a teacher looking
      // at a question about a gradebook they had stopped keeping, with both buttons doing
      // nothing at all and no way past it but reloading the app.
      if (get().disagreement?.where === where) set({ disagreement: undefined, problem: undefined })
      copies.keep(where, undefined)
      await placeNamed(where)?.forget()
      // The record describes a pairing that is being taken apart. Left behind, it would
      // make the next first meeting look like a settled one.
      await agreementFor(where).clear()
      describe()
    }

    // The file a disagreement is about, from wherever it is still to be had.
    //
    // Three sources because no one of them is always there. The file held back when the
    // place got stuck is the reliable one; a place that is being kept and diverged later
    // is in `opened`; and the pointer on this computer covers a session that has since
    // been reloaded.
    const fileToSettle = async (where: PlaceKind): Promise<OpenedFile | undefined> =>
      stuck.get(where) ?? opened.get(where) ?? (await placeNamed(where)?.readRemembered())

    // Puts the rows only the other copy has onto the one on this computer, before this
    // computer's is written over it.
    //
    // What keeping this computer ought to have meant all along. Nothing is settled here
    // and nothing is removed: see bringOverWhatIsOnlyThere, which does the work and says
    // what it will and will not do.
    //
    // Where it cannot work the answer is 'refuse', not 'carry on': the write that follows
    // this is what costs the rows, so falling through is not the neutral fallback it was
    // described as. "This can only ever save rows, never cost any" was true of the work
    // here and false of the button around it. The other button already refuses for the
    // same reason -- see takeWhatIsThere -- and the two are meant to be one promise from
    // opposite sides.
    //
    // 'nothing' is kept apart from 'refuse' because the cases really do differ: an empty
    // place and a place with nothing this computer lacks both mean the write is safe.
    const alsoBringOverWhatIsOnlyThere = async (
      file: OpenedFile,
    ): Promise<'brought' | 'nothing' | 'refuse'> => {
      const here = gradebook.getState().gradebook
      if (here === null) return 'nothing'
      const text = await file.writable().read()
      if (text === undefined) return 'nothing'
      const theirs = deserializeGradebook(text)
      // A copy this build cannot read is the one this must not write over. A document
      // from a newer version is the case with no way back -- see mustNotBeWrittenOver --
      // and it reaches here as a parse failure like any other, so it was being swallowed
      // by the same line. The settlement write is the one write path with no version
      // check of its own: nowKeeping builds a fresh Kept whose state is 'waiting', so
      // writeOne's guard never sees it.
      if (theirs.isErr()) return mustNotBeWrittenOver(theirs.error) ? 'refuse' : 'nothing'
      const came = bringOverWhatIsOnlyThere(here, theirs.value)
      if (came.kind === 'cannotBeDone') return 'refuse'
      if (came.broughtOver === 0) return 'nothing'
      gradebook.getState().replace(came.gradebook)
      // Said for the reason a merge landing from a pull is said: the numbers on screen
      // have just changed because the other computer had rows this one did not, and a
      // gradebook that changes with nothing on screen to explain it is the thing this
      // whole area exists to avoid.
      copies.sayWorkArrived('broughtTogether')
      return 'brought'
    }

    // A place that threw while it was being settled.
    //
    // The notice is deliberately left up. What was thrown is a reason the choice could not
    // be carried out -- offline, signed out, the file in the bin -- and not an answer to
    // the question it asks, so the teacher keeps both buttons and is told why the one they
    // pressed did not work. Saying nothing here is what made them look broken.
    const settlingFailed = (cause: unknown): void => {
      set({
        problem:
          cause instanceof PersistenceError
            ? cause
            : new PersistenceError(
                'writeFailed',
                cause instanceof Error ? cause.message : storage.destination.writeFailed,
              ),
      })
    }

    // Reads a place and settles it against the working copy.
    //
    // The reading and the settling are both the file repository's, which already knows how
    // to tell a copy that is behind from one that is ahead from a real disagreement, and
    // already refuses two different gradebooks outright. So this only has to act on what
    // it says.
    // What a place holds, taken up, with a copy of this computer's gradebook kept first
    // where the answer is a document the two copies add up to.
    //
    // Opening the laptop after an afternoon on the desktop is the commonest way a merge
    // happens, and it was the one path with no copy behind it: load() decides and carries
    // out in one step, so by the time anything knew a merge had happened the pre-merge
    // document had already been written over. Asking first is what makes room for the copy.
    //
    // A place that cannot say what it holds -- this browser's own storage, which has no
    // second copy to compare against -- goes the way it always did.
    // What the place holds, taken up if it is a document.
    //
    // The questions come back beside the answer rather than being read off the error,
    // because they are not a failure: the two copies were brought together as far as they
    // go, and these are what is left. A place that cannot be asked what it holds answers
    // the old way and has none.
    const takeUpWhatIsThere = async (
      repository: GradebookRepository,
      // Whether the teacher has typed since the comparison started. Asked for by a settle
      // that can happen while they work -- a sign-in coming back on a click -- where
      // carrying out a comparison made before their last mark would put a document on
      // screen that does not have it, and then record it as agreed.
      movedOnSince: () => boolean = () => false,
    ): Promise<{
      read: Result<Gradebook | null, PersistenceError>
      asked: Differences | undefined
      movedOn?: true
      published?: true
      acknowledgmentError?: PersistenceError
      // Whether the place holds exactly what was read back, once it is carried out: the
      // two agreed, or the place was the newer side, or it was just seeded from here.
      holdsIt?: true
    }> => {
      const expected = gradebook.getState().gradebook
      const look = repository.whatIsThere
      if (look === undefined) return { read: await repository.load(), asked: undefined }
      const found = await look()
      if (found.isErr()) return { read: err(found.error), asked: undefined }
      const holds = found.value.holds
      // Both of the answers that replace what is on screen, not only the merge. A document
      // taken up whole from the other computer leaves less behind than a merge does, not
      // more: a merge at least contains both sides, and this contains one.
      if (holds.kind === 'broughtTogether' || holds.kind === 'newerThere') await keepACopyFirst()
      // The last moment to change course: nothing has been written yet.
      if (movedOnSince()) return { read: ok(null), asked: undefined, movedOn: true }
      const asked = holds.kind === 'needsTheTeacher' ? holds.differences : undefined
      const holdsIt =
        holds.kind === 'theSame' || holds.kind === 'newerThere' || holds.kind === 'onlyHere'
      if (holds.kind === 'newerThere' || holds.kind === 'broughtTogether') {
        const committed = await adoptComparedDocument(gradebook, found.value, expected)
        return {
          read: committed.map((receipt) => receipt.document),
          asked,
          ...(committed.isOk() ? { published: true as const } : {}),
          ...(committed.isOk() && committed.value.acknowledgmentError !== undefined
            ? { acknowledgmentError: committed.value.acknowledgmentError }
            : {}),
          ...(holdsIt ? { holdsIt: true as const } : {}),
        }
      }
      return {
        read: await found.value.take(),
        asked,
        ...(holdsIt ? { holdsIt: true as const } : {}),
      }
    }

    // whileWorking says the teacher may be typing as this runs, which is true of a copy
    // taken up again after a sign-in came back on a click. The copy on this computer is
    // written out first, so the comparison sees their last mark, and a mark made during
    // the comparison abandons it rather than being written over: the place stays where it
    // was, and the caller tries again.
    const settle = async (
      file: OpenedFile,
      options: { whileWorking?: boolean } = {},
    ): Promise<boolean> => {
      const repository = repositoryFor(file)
      let movedOnSince = (): boolean => false
      let decidedFrom: Gradebook | null = null
      if (options.whileWorking === true) {
        await requireSavedWorkingCopy(gradebook)
        decidedFrom = gradebook.getState().gradebook
        movedOnSince = () =>
          gradebook.getState().replacementPending ||
          !gradebook.getState().unchangedSince(decidedFrom)
      }
      const { read, asked, movedOn, holdsIt, published, acknowledgmentError } =
        await takeUpWhatIsThere(repository, movedOnSince)
      if (movedOn === true) return false
      // Typed during take() itself, which wrote the copy on this computer and recorded what
      // came back as agreed and seen. Nothing after this would find the two apart, so the
      // write that follows would carry what is on screen over the other computer's work:
      // the typing is brought together with what was taken instead.
      if (published !== true && options.whileWorking === true && movedOnSince()) {
        if (gradebook.getState().replacementPending) return false
        const typed = gradebook.getState().gradebook
        const taken = read.isOk() ? read.value : null
        if (decidedFrom !== null && typed !== null && taken !== null) {
          const both = withWhatWasTyped(decidedFrom, typed, taken)
          // Where what came back was this computer's own copy -- the two agreed, or Drive was
          // behind or empty -- the result is only the typing, and replacing it would empty
          // the undo history for nothing.
          if (both !== undefined && canonicalJson(both) !== canonicalJson(typed))
            gradebook.getState().replace(both)
        }
        nowKeeping(file, repository)
        return true
      }

      if (read.isErr()) {
        const problem = read.error
        if (onlyTheTeacherCanSettle(problem)) {
          // Held onto, because settling this later has to reach this same file and
          // nothing else will still have it: the place is not being kept, so it never
          // reaches `opened`, and the pointer on this computer may not be written yet.
          stuck.set(file.place, file)
          // Keep startup conflicts under the same protected reconciliation lifecycle
          // as conflicts discovered later. They must not become write-eligible first.
          opened.set(file.place, file)
          copies.keep(file.place, repository, undefined, {
            kind: 'needsYou',
            problem,
            ...(asked === undefined ? {} : { differences: asked }),
          })
          set({
            disagreement: {
              where: file.place,
              location: file.location(),
              differentGradebooks: problem.kind === 'differentGradebook',
              differences: asked,
              answered: new Map(),
            },
            problem,
          })
          return false
        }
        set({ problem })
        return false
      }

      // The copy that came back is the gradebook, whichever side it came from. Nothing is
      // shown to the teacher about which won, because there is one gradebook and this was
      // never a choice.
      if (published !== true && read.value !== null) gradebook.getState().replace(read.value)
      if (acknowledgmentError !== undefined) {
        nowKeeping(file, repository)
        set({ problem: acknowledgmentError })
        return false
      }
      nowKeeping(file, repository, holdsIt === true && read.value !== null ? read.value : undefined)
      return true
    }

    // Taking a place up again once its access has come back: a sign-in the teacher
    // clicked for, or a permission given back. Nothing is asked of the teacher here and
    // nothing opens.
    //
    // One at a time per place, so that two clicks landing close together do not settle
    // the same file twice.
    const resuming = new Map<PlaceKind, Promise<void>>()
    const resume = (where: PlaceKind): Promise<void> => {
      const already = resuming.get(where)
      if (already !== undefined) return already
      const running = (async () => {
        const file = waiting.get(where)
        if (file !== undefined) {
          if ((await file.accessTo()) !== 'granted') return
          // No longer waiting on anyone, whatever settling finds. A disagreement is the
          // ordinary path through it, and is answered from its own notice.
          //
          // Said to the screen only once settling has an answer. Said first, the screen
          // before editing went while Drive was being read and came back when the read
          // failed -- a new screen, without the line saying what had happened -- and
          // between the two the teacher was looking at this computer's copy.
          waiting.delete(where)
          // The teacher is at work -- a click is what brought this on -- so a mark made
          // while the copy there is read abandons the read rather than being lost, and it
          // is simply tried again.
          try {
            const previousProblem = get().problem
            for (let attempt = 0; attempt < 3; attempt += 1) {
              if (await settle(file, { whileWorking: true })) {
                // A successful read may need no upload, so onWrote cannot be relied
                // on to clear the error from the failed startup/read.
                if (get().problem === previousProblem) set({ problem: undefined })
                describeWaiting()
                await copies.writeAll('asked')
                describe()
                return
              }
              if (get().disagreement !== undefined) {
                describeWaiting()
                return
              }
              // Kept after all, with something to say about it: the work was taken up here
              // and only telling the other copy so failed.
              if (opened.has(where)) {
                describeWaiting()
                return
              }
              // A read that failed -- a network that dropped, a Drive that was busy -- is
              // not an answer about where the gradebook lives. Put back, so the offer to
              // bring it in stays where it was, rather than leaving a teacher whose
              // gradebook is in Drive looking as though it is kept nowhere and asked to
              // choose somewhere new.
              if (get().problem !== undefined) break
            }
          } catch (cause) {
            // This computer's copy would not save, so nothing was compared. Still waiting.
            waiting.set(where, file)
            describeWaiting()
            throw cause
          }
          // Typed through every attempt, or the read failed. Put back, so the offer to
          // bring it in is still there to be taken.
          waiting.set(where, file)
          describeWaiting()
          return
        }
        if (!opened.has(where)) return
        // Kept, and stopped for want of a sign-in: written straight away, because a write
        // that goes through is the only thing that clears a copy that needs the teacher,
        // and asked about straight away, because every check since the lapse went
        // unanswered.
        await copies.writeAll('asked')
        await copies.pullAll('online')
        describe()
      })().finally(() => {
        resuming.delete(where)
      })
      resuming.set(where, running)
      return running
    }

    return {
      ready: false,
      desktop,
      offered: places.map((place) => place.kind),
      // Settled here and never revised. What is paid for is decided when the app builds
      // its stores, like the place list beside it, and start() has nothing to add.
      paidOnly: deps.paidOnly ?? [],
      kept: [],
      needsPermission: [],
      disagreement: undefined,
      problem: undefined,

      async start() {
        // The working copy first and always. Everything below is about other copies, and
        // a teacher can be typing before any of them has been reached.
        await gradebook.getState().load()

        // Which places really work here, now that something has asked them. Nothing is
        // opened and nobody is asked anything: a place that has to find out does so by
        // loading what it needs and no more.
        //
        // Every step below that reaches a place can throw: a folder that cannot be made,
        // a note about a file that will not parse, a shell command that rejects. None of
        // them may keep the app from opening, because `ready` is what takes the opening
        // screen down and the copy on this computer is already loaded. So what is thrown
        // is caught, said as the problem, and the app opens on the working copy.
        const thrown: unknown[] = []
        const caught = (cause: unknown): void => {
          thrown.push(cause)
          set({
            problem: new PersistenceError(
              'unavailable',
              storage.destination.couldNotLookForCopies,
              [cause instanceof Error ? cause.message : String(cause), storage.destination.asItWas],
            ),
          })
        }

        for (const place of places) {
          try {
            if (place.settleAvailable !== undefined) await place.settleAvailable()
          } catch (cause) {
            caught(cause)
          }
        }
        set({ offered: places.filter((place) => place.available()).map((place) => place.kind) })

        for (const place of places) {
          let remembered: OpenedFile | undefined
          try {
            remembered = await place.readRemembered()
            if (remembered === undefined) continue

            const access = await remembered.accessTo()
            if (access !== 'granted') {
              // Nothing is read and nothing is written, because neither is allowed yet.
              // Recorded rather than passed over: this is a teacher whose gradebook lives
              // in a file, and going quiet here would leave them keeping it nowhere but
              // this browser without ever being told so.
              waiting.set(remembered.place, remembered)
              continue
            }
            const settled = await settle(remembered)
            // A cached token can pass accessTo() and still be rejected by Drive, and a
            // connection can fail during the first read. Keep that file reachable for
            // retry/renewal instead of losing it from both active and waiting copies.
            if (!settled && !opened.has(remembered.place)) waiting.set(remembered.place, remembered)
          } catch (cause) {
            caught(cause)
            // The file is still the teacher's, so it waits to be taken up again rather
            // than being forgotten.
            if (remembered !== undefined && !opened.has(remembered.place))
              waiting.set(remembered.place, remembered)
          }
        }

        // Nowhere at all, which is worth defaulting on a platform that can answer for
        // itself. It is why the app on Windows and Mac asks nothing on the way in.
        //
        // Nowhere means nowhere, including nothing waiting on a permission: a file the
        // teacher chose and this app is merely not allowed to write to yet is still their
        // gradebook, and making a second one beside it would be the wrong answer to a
        // question that has only been deferred. And not after something above threw,
        // because then it is not known that there is nowhere.
        if (thrown.length === 0 && opened.size === 0 && waiting.size === 0) {
          try {
            const chooser = places.find((place) => place.defaultFile !== undefined)
            const byDefault = await chooser?.defaultFile?.(nameToSuggest())
            if (byDefault !== undefined && (await settle(byDefault))) await byDefault.remember()
          } catch (cause) {
            caught(cause)
          }
        }

        describeWaiting()
        set({ ready: true })
      },

      async allowAgain(where) {
        const file = waiting.get(where)
        if (file === undefined) return { kind: 'nothingWaiting' }

        const access = await file.requestAccess()
        // Declining leaves the offer where it was, so it can be taken up later. The same
        // answer earlierCopies gives to the same question about a backup folder.
        if (access !== 'granted') return { kind: 'notGiven' }

        // Only now is there anything to read. Settling can still find a disagreement, and
        // that is the ordinary path through it rather than a special case of this one.
        //
        // Through resume, which holds one settlement per place, so two clicks landing
        // close together do not take one file up twice.
        await resume(where)
        return waiting.has(where)
          ? { kind: 'notBroughtIn', problem: get().problem }
          : { kind: 'broughtIn' }
      },

      async signInAgain(where) {
        if (waiting.has(where)) {
          await get().allowAgain(where)
          return
        }
        const place = placeNamed(where)
        if (place?.requestConsent === undefined || !opened.has(where)) return
        const access = await place.requestConsent()
        if (access !== 'granted') {
          set({
            problem:
              place.lastProblem?.() ??
              new PersistenceError(
                access === 'offline' ? 'offline' : 'unavailable',
                access === 'offline'
                  ? storage.destination.offline
                  : storage.destination.signInUnfinished,
                [storage.destination.asItWas],
              ),
          })
          return
        }
        if (get().problem !== undefined) set({ problem: undefined })
        await resume(where)
      },

      tryAgain: (where) => resume(where),

      async turnOn(where) {
        const place = placeNamed(where)
        if (place === undefined) return

        // Permission before anything is looked for, where permission is a thing on its
        // own. Google Drive is the only such place, and turning it on used to do nothing
        // at all without this: looking for the gradebook there needs a token, so the
        // first thing that happened was a request Google refused, and the switch went
        // back to off with nothing said about why.
        if (place.requestConsent !== undefined) {
          const access = await place.requestConsent()
          if (access !== 'granted') {
            // What the place actually said, when it kept it. The four answers a place can
            // give about permission cannot express why it was refused, so a reason it
            // recorded is worth more than any of them.
            set({
              problem:
                place.lastProblem?.() ??
                new PersistenceError(
                  access === 'offline' ? 'offline' : 'unavailable',
                  access === 'offline'
                    ? storage.destination.offline
                    : storage.destination.signInUnfinished,
                  [storage.destination.asItWas],
                ),
            })
            return
          }
        }

        const chosen = await place.pickNew(nameToSuggest())
        if (chosen === undefined) {
          // A dialog closed without choosing is not a failure and wants no words. A place
          // that had already agreed and still came back with nothing did fail, and saying
          // nothing there is what made turning Drive on look like a dead button.
          if (place.requestConsent !== undefined) {
            // What the place actually said, where it kept it. Reporting only that it
            // "could not be reached" made every one of these look the same, which is
            // useless to a teacher and worse to anyone they report it to.
            set({
              problem:
                place.lastProblem?.() ??
                new PersistenceError('unavailable', storage.destination.unreachable, [
                  storage.destination.asItWas,
                ]),
            })
          }
          return
        }
        // The record of what some earlier pairing agreed on, cleared before the new file is
        // read. Renaming into a new file has always done this, and turning a place on is
        // the same act for the same reason: the record describes a file that is not this
        // one, and a chosen file judged against it is judged against a stranger.
        //
        // What that cost when it was missing: a record left over from a pairing that
        // outlived it -- a remembered file whose permission was never granted, a place that
        // got stuck and was pointed somewhere else -- and a chosen file holding an older
        // copy of the same gradebook. The record matched the copy on this computer, so the
        // older file read as the side that had moved on, and an afternoon was replaced by
        // last week with no disagreement raised, no notice, and no earlier copy kept.
        await agreementFor(where).clear()
        if (!(await settle(chosen))) return
        // Whatever was waiting on a permission for this place has been answered by
        // choosing a file for it, whether or not it is the same file.
        waiting.delete(where)
        describeWaiting()
        await chosen.remember()
        // Written at once rather than at the next due time, so that a teacher who just
        // turned a place on sees the copy appear there.
        await copies.writeAll('asked')
        describe()
      },

      async openExisting(where) {
        const place = placeNamed(where)
        if (place === undefined) return false

        // Permission first, for the same reason turnOn asks first: looking for a gradebook
        // in Drive needs a token, so without this the first thing that happens is a
        // request Google refuses.
        if (place.requestConsent !== undefined) {
          const access = await place.requestConsent()
          if (access !== 'granted') {
            set({
              problem:
                place.lastProblem?.() ??
                new PersistenceError(
                  access === 'offline' ? 'offline' : 'unavailable',
                  access === 'offline'
                    ? storage.destination.offline
                    : storage.destination.signInUnfinished,
                  [storage.destination.asItWas],
                ),
            })
            return false
          }
        }

        const found = await place.pickExisting()
        // Nothing to open. A closed dialog and an empty Drive arrive the same way and are
        // not the same thing, so this says which happened by answering false and leaving
        // the wording to the screen that asked: only it knows what the teacher was
        // looking for.
        if (found === undefined) return false

        // Cleared before the found file is read, exactly as turnOn does: any record of an
        // earlier pairing describes a different file, and judging this one against it
        // would be judging it against a stranger.
        await agreementFor(where).clear()
        if (!(await settle(found))) return false
        waiting.delete(where)
        describeWaiting()
        await found.remember()
        // No write here, unlike turnOn. Nothing about this gradebook has changed -- it was
        // read, not made -- and writing it back at once would put this computer's copy
        // over the one that was just taken up.
        describe()
        return true
      },

      turnOff: stopKeeping,

      canSignOutOf: (where) => placeNamed(where)?.signOut !== undefined,

      async signOutOf(where) {
        const place = placeNamed(where)
        if (place?.signOut === undefined) return false
        // The copy stops being kept first. Signing out with it still on would leave the
        // app writing every change to an account it no longer has a token for, which
        // surfaces as a copy that has started failing rather than as one turned off.
        // stopKeeping also drops what this computer remembered about the file.
        await stopKeeping(where)
        await place.signOut()
        describe()
        return true
      },

      async change(where) {
        await stopKeeping(where)
        await get().turnOn(where)
      },

      async rename(name) {
        const wanted = name.trim()
        // Emptying the box is not a way to unname a gradebook, and it must not reach the
        // files: this is the guard that stops a blank name being applied to every copy.
        if (wanted === '') return

        // The files first, the gradebook second, and the order is the point.
        //
        // Naming the gradebook marks it changed, and a file copy is written as soon as the
        // gradebook changes -- synchronously, before the first rename here could even be
        // awaited. On the desktop that write would go to the file this loop is about to
        // rename away. Renaming first means the document changes once, after every place
        // has settled, and the write that follows goes to the file's new name.
        renameOutcome.clear()
        // What a copy that took the name was called before it did, so that a rename the
        // teacher backs out of can be put back exactly as it was. Recorded as each one
        // succeeds rather than for every place up front, because it is read only on the
        // way back out.
        const wasCalled = new Map<PlaceKind, string>()
        for (const [where, file] of opened.entries()) {
          const before = plainName(fileNameIn(file.location()))
          // Nothing is written and nothing is re-read: it is the same file, holding the
          // same gradebook, under a name the teacher likes better.
          const said = (await file.renameTo?.(wanted)) ?? { kind: 'unsupported' as const }
          renameOutcome.set(where, said)
          if (said.kind === 'renamed') wasCalled.set(where, before)
        }

        // Places that will never rename what they were handed, but do have a dialog to
        // offer instead. Read off the answers rather than gathered in the loop above, so
        // that every place which could do it the quiet way has already done so before
        // anything opens a window.
        const needAFile = [...renameOutcome]
          .filter(
            ([where, said]) =>
              said.kind === 'unsupported' && placeNamed(where)?.teacherChoosesTheFile === true,
          )
          .map(([where]) => where)

        // Where the file itself would not take the name, ask for one that will.
        //
        // A teacher who names their gradebook means it, and being told a browser will not
        // do it leaves them looking at a file called something else. The dialog opens with
        // the name they typed already in it, so this is one click. The click that submitted
        // the form is what permits the window, and nothing before this point waits on a
        // network.
        // Guarded rather than concatenated: a teacher who types the whole file name into the
        // box would otherwise be offered Room 14.greatbook.json.greatbook.json.
        const fileName = withGradebookExtension(wanted)
        let canceled = false
        for (const where of needAFile) {
          if (await renameByChoosingAFile(where, fileName)) {
            renameOutcome.set(where, { kind: 'newFile', name: fileName })
          } else {
            canceled = true
          }
        }

        // Closing the dialog is a teacher saying no, and a rename that did not finish must
        // leave nothing behind. So the copies that did take the name are put back under the
        // one they had, and the gradebook is never named at all -- which is what lets the
        // box on screen go back to what it said before.
        //
        // The case this is really for is a teacher with a file and Google Drive: Drive
        // renames without asking anything, so without this, backing out of the dialog would
        // leave Drive called Room 14 and everything else called what it was. Half a rename
        // is the state this whole area exists to prevent.
        if (canceled) {
          for (const [where, before] of wasCalled) await opened.get(where)?.renameTo?.(before)
          renameOutcome.clear()
          describe()
          return
        }

        // The gradebook has the name whether or not every file could follow it. A copy that
        // would not take it is a fact about that copy, said on its row, and not a reason to
        // leave the teacher's gradebook called something they did not choose.
        // Held while the name goes onto the gradebook, so that the listener which follows
        // a name from another computer leaves the rows this just wrote alone.
        renamingHere = true
        try {
          gradebook.getState().rename(wanted)
        } finally {
          renamingHere = false
        }
        // Written through at once rather than at the next autosave.
        //
        // The next thing a teacher can do on this screen reads a copy back from disk, and a
        // working copy that had not caught up yet would hand back the gradebook as it was
        // called before, quietly undoing the rename they just watched happen.
        await requireSavedWorkingCopy(gradebook)
        describe()
      },

      async saveCopyAs(name, text) {
        if (forBackups === undefined) return { kind: 'unsupported' }
        const target = await forBackups.pickNew(name, 'backup')
        if (target === undefined) return { kind: 'canceled' }
        try {
          await target.writable().write(text)
        } catch (cause) {
          return {
            kind: 'failed',
            message: cause instanceof Error ? cause.message : storage.destination.writeFailed,
          }
        }
        // Remembered only after the write worked, so a folder that turned out to be
        // unwritable does not become the one every later dialog starts in.
        await target.noteAsBackupLocation?.().catch(() => undefined)
        return { kind: 'saved', name: target.name }
      },

      async readCopyFrom() {
        if (forBackups === undefined) return { kind: 'unsupported' }
        const source = await forBackups.pickExisting('backup')
        if (source === undefined) return { kind: 'canceled' }
        try {
          const text = await source.writable().read()
          if (text === undefined) return { kind: 'failed', message: storage.destination.fileEmpty }
          return { kind: 'read', name: source.name, text }
        } catch (cause) {
          return {
            kind: 'failed',
            message: cause instanceof Error ? cause.message : storage.destination.fileUnreadable,
          }
        }
      },

      async settleLocations() {
        for (const [where, file] of opened.entries()) {
          if (file.settledLocation === undefined) continue
          try {
            const settled = await file.settledLocation()
            if (settled.kind === 'folderPath') folderPath.set(where, settled.folders)
          } catch {
            // A folder is worth showing and worth nothing else. A place that will not say
            // simply goes on showing the name it already gave.
          }
        }
        describe()
      },

      async writeNow() {
        await copies.writeAll('asked')
        describe()
      },

      async keepWhatIsHere() {
        const which = get().disagreement
        if (which === undefined) return
        const file = await fileToSettle(which.where)
        if (file === undefined) return
        await keepACopyFirst()
        try {
          // Keeping this computer does not mean throwing away the other computer's rows.
          //
          // Two unrelated gradebooks are the one case where it has to: there is nothing to
          // combine, and the button is offered there to say which of two years of work
          // this place is for. Everywhere else the two are copies of one gradebook, and a
          // row only one of them has is almost never a disagreement -- it is a mark
          // entered on the other computer, and the teacher pressing this did not ask for
          // it to be deleted.
          //
          // Rows this computer is on record as having removed stay removed: see
          // bringOverWhatIsOnlyThere, and Removal for what makes that answerable at all.
          // Nothing here settles anything -- where both copies hold the same row, this
          // computer's value stands, which is what was pressed.
          if (!which.differentGradebooks) {
            const came = await alsoBringOverWhatIsOnlyThere(file)
            // Nothing is changed and the choice stands, which is what the other button
            // does when the two will not go together. Writing anyway would take every row
            // only that copy has, and silently.
            if (came === 'refuse') {
              set({
                problem: new PersistenceError('readFailed', storage.destination.cannotBeCombined),
              })
              return
            }
          }
          // Saying the copy there has been seen is what lets the next write replace it.
          // Settling a disagreement is that, rather than a write that skips its checks.
          //
          // The copy as it was read, which is the one the teacher chose over, and not
          // whatever is there by now: another computer writing in the seconds since would
          // be replaced by the write below without anybody having seen it. Marked as read,
          // that write is refused instead and the two are brought together.
          await (file.markReadAsSeen ?? file.markAsSeen)?.()
          nowKeeping(file, repositoryFor(file))
          // The notice stays up until the copy has actually been replaced. Clearing it
          // first meant a write that failed took the teacher's decision off the screen
          // with it and left them nothing to press.
          const written = await copies.writeAll('asked')
          const wrote = written.find((one) => one.where === which.where)
          if (wrote?.kind === 'needsYou') {
            set({ problem: wrote.problem })
            describe()
            return
          }
          // Remembered only now. Turning a place on records the pointer only after
          // settling succeeds, so a disagreement met on the way in would otherwise be
          // settled for this session and met again at the next opening.
          await file.remember()
          set({ disagreement: undefined, problem: undefined })
          describe()
        } catch (cause) {
          settlingFailed(cause)
        }
      },

      answerDifference(key, side) {
        const which = get().disagreement
        if (which === undefined) return
        // Only a question that is actually being asked, and only a way it can be answered.
        // The merge offers one side alone where the other would erase marking -- a child
        // removed on one computer with marks entered for her on this one can be kept, and
        // accepting the removal would take the marks with her -- and honoring a side it did
        // not offer would be exactly the loss that rule exists to prevent.
        const asking: readonly Question[] = which.differences?.questions ?? []
        const question = asking.find((one) => one.key === key)
        if (!question?.answers.includes(side)) return

        const answered = new Map(which.answered)
        answered.set(key, side)
        set({ disagreement: { ...which, answered } })
      },

      async settleDifferences() {
        const which = get().disagreement
        if (which === undefined) return
        const asking: readonly Question[] = which.differences?.questions ?? []
        // Nothing to settle, or something still unanswered. Both are a press that should do
        // nothing rather than apply half a set: the interface disables the button, and this
        // is what makes that true rather than merely shown.
        if (asking.length === 0) return
        const answered = which.answered
        if (asking.some((one) => !answered.has(one.key))) return

        const file = await fileToSettle(which.where)
        if (file === undefined) return
        const repository = repositoryFor(file)
        const look = repository.whatIsThere
        if (look === undefined) return

        await keepACopyFirst()
        try {
          // The same comparison as ever, with the answers carried into it: run against the
          // two copies as they are now rather than as they were when the questions were
          // asked. A teacher goes on marking while they decide, and a difference they
          // settled by hand in the meantime is simply gone from what comes back.
          const found = await look(answered)
          if (found.isErr()) {
            // Two copies that no longer add up to anything, which a teacher's own editing
            // can bring about. The answers are kept, and what is left is the choice between
            // the two copies -- the offer this whole thing exists to avoid, and still the
            // honest one when there is nothing better.
            set({
              disagreement: { ...which, answered, differences: undefined },
              problem: found.error,
            })
            return
          }
          const holds = found.value.holds
          // More to answer. Rare, and real: settling a removal can leave two rows that are
          // each fine and cannot both stand. The answers already given come along.
          if (holds.kind === 'needsTheTeacher') {
            set({ disagreement: { ...which, answered, differences: holds.differences } })
            return
          }

          const taken = await found.value.take()
          if (taken.isErr()) {
            set({ problem: taken.error })
            return
          }
          if (taken.value === null) return
          // The copy on this computer was written by the line above, so this says saved
          // rather than dirty. What is behind now is the place, and keeping it again is
          // what starts it being written.
          gradebook.getState().broughtTogether(taken.value, now())
          // Said once, the same as when a pull brings the two together on its own. The
          // panel has just closed; what the teacher is owed now is a word saying both
          // computers' work is in what is on screen, because most of what just changed is
          // the part they were never asked about.
          copies.sayWorkArrived('broughtTogether')
          nowKeeping(file, repository)
          await file.remember()
          set({ disagreement: undefined, problem: undefined })
          describe()
          // Carried out to the place at once rather than at the next beat, for the reason
          // pullAll gives: a document the two copies were brought together into is in
          // neither of them.
          await copies.writeAll('asked')
          describe()
        } catch (cause) {
          settlingFailed(cause)
        }
      },

      async takeWhatIsThere() {
        const which = get().disagreement
        if (which === undefined) return
        const file = await fileToSettle(which.where)
        if (file === undefined) return
        await keepACopyFirst()
        try {
          const text = await file.writable().read()
          // Nothing there to take. A real state rather than a reason to say nothing: a
          // Drive file of no length reads as this, and returning in silence was a button
          // that did nothing and explained nothing.
          if (text === undefined) {
            set({ problem: new PersistenceError('readFailed', storage.destination.fileEmpty) })
            return
          }
          // Read straight from the copy rather than through the repository again, which
          // would find the same disagreement and refuse for the same reason. It still goes
          // through the same reader every copy goes through, so a damaged one is refused
          // here exactly as it would be anywhere else.
          const theirs = deserializeGradebook(text)
          if (theirs.isErr()) {
            set({ problem: theirs.error })
            return
          }
          // The same rule the other button follows, the other way round: using what is
          // there does not mean throwing away rows only this computer has. See
          // bringOverWhatIsOnlyThere. Where both copies hold the same row, the copy
          // being taken up wins, which is what was pressed.
          const here = gradebook.getState().gradebook
          const combined =
            here === null || which.differentGradebooks
              ? undefined
              : bringOverWhatIsOnlyThere(theirs.value, here)

          if (combined?.kind === 'together' && combined.broughtOver > 0) {
            // A document neither place holds, so no agreement is recorded -- that would be
            // a claim the place holds this, and the next open would read the place as
            // merely behind and carry these rows away again. What settles it is the write
            // below, and the copy there is marked as seen so that write is allowed.
            gradebook.getState().replace(combined.gradebook)
            copies.sayWorkArrived('broughtTogether')
            // As it was read above, for the reason keepWhatIsHere gives.
            await (file.markReadAsSeen ?? file.markAsSeen)?.()
            nowKeeping(file, repositoryFor(file))
            const written = await copies.writeAll('asked')
            const wrote = written.find((one) => one.where === which.where)
            if (wrote?.kind === 'needsYou') {
              set({ problem: wrote.problem })
              describe()
              return
            }
            await file.remember()
            set({ disagreement: undefined, problem: undefined })
            describe()
            return
          }

          // The two would not go together, so nothing is changed.
          //
          // Falling through to the replacement below would use that file on its own and
          // take every row only this computer has with it -- silently, because the count
          // the teacher was shown came from the same walk that failed. The other button
          // cannot lose anything when it fails, since failing there means keeping this
          // copy unchanged, and these two are meant to be the same promise from opposite
          // sides. So this refuses in the same way: the disagreement stands and the choice
          // is the one it was before it was pressed.
          if (combined?.kind === 'cannotBeDone') {
            set({
              problem: new PersistenceError('readFailed', storage.destination.cannotBeCombined),
            })
            return
          }

          gradebook.getState().replace(theirs.value)
          // The two now agree on what came from there, which is what settles it: without
          // this the next open would find the same disagreement again.
          await agreementFor(file.place).write(theirs.value)
          nowKeeping(file, repositoryFor(file))
          await file.remember()
          set({ disagreement: undefined, problem: undefined })
          describe()
        } catch (cause) {
          settlingFailed(cause)
        }
      },
    }
  })
}
