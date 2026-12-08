import type { StoreApi } from 'zustand/vanilla'

import { FIXTURE_TIME, buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import type { PremiumMode } from '@/premium/mode'

import { type Copies, createCopies } from './copies'
import { type DestinationsStore, createDestinationsStore } from './destinations'
import {
  type CopyHistory,
  type EarlierCopiesStore,
  createEarlierCopiesStore,
} from './earlier-copies'
import { type GradebookStore, createGradebookStore } from './gradebook-store'
import { createUiPrefsStore } from './ui-prefs-store'

// The stores behind a tour of the sample class.
//
// Beside createAppStores rather than up in the interface, because this is the same job:
// putting a set of stores together, which is the one thing that is allowed to know how
// the gradebook is kept. What is different is that none of it is kept anywhere.
//
// A gradebook a teacher has only just set up has almost nothing to point at: with no
// assignments the spreadsheet is replaced by a notice, report cards list no subjects, and
// Trends says there is nothing to chart. So a tour of a gradebook in that state runs
// against Room 14 instead, which has students, work, standards, screeners and scores in
// it, and the teacher's own gradebook is left alone entirely.
//
// This is now the only way to reach Room 14. There used to be a second, loadSampleClass,
// which replaced the open gradebook, wiped its undo history and marked it dirty so
// autosave wrote the sample over the teacher's file. It was justified by being reached
// from first run, where there was nothing to lose -- but it meant a teacher who asked to
// look at a sample got one they would then be marking in, and the screen asking where a
// gradebook should be kept had to carry an exception for it. Both went.

// Somewhere earlier copies could go, that goes nowhere.
//
// The sandbox is asked for one because the store that keeps them takes one, and is given
// this because a demo has nothing worth keeping. Nothing calls any of it: start() is
// never run on that store, so it stays in its 'deciding' state and the line about backups
// stays quiet, which is what it should do while the screen is describing itself.
const nowhere: CopyHistory = {
  shownAs: undefined,
  survivesTheBrowser: false,
  accessTo: () => Promise.resolve('granted'),
  requestAccess: () => Promise.resolve('granted'),
  write: () => Promise.resolve(),
  list: () => Promise.resolve([]),
  read: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(),
}

export type SandboxStores = {
  gradebook: GradebookStore
  destinations: DestinationsStore
  copies: Copies
  premium: StoreApi<PremiumMode>
  earlierCopies: EarlierCopiesStore
  prefs: ReturnType<typeof createUiPrefsStore>
}

// premium is handed in rather than built, so that a stop about a paid feature is eligible
// inside the sample class exactly when it is eligible outside it. Taken as the plain store
// rather than the persisted one, because all this does with it is read: what a teacher has
// paid for is not something a demo writes to.
//
// Everything else is new and goes nowhere.
export function createSandboxStores(premium: StoreApi<PremiumMode>): SandboxStores {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  // replace() marks the gradebook as needing saving, and nothing here ever saves it, so
  // the top bar would read "Unsaved changes" for the whole tour -- inside a demo whose
  // own strip says nothing is saved, which reads as a fault rather than as a demo. Said
  // to be saved instead, which is what a real gradebook says while a teacher works.
  gradebook.getState().markSaved(FIXTURE_TIME)
  const copies = createCopies({ gradebook })

  return {
    gradebook,
    copies,
    premium,
    earlierCopies: createEarlierCopiesStore({
      gradebook,
      inThisBrowser: nowhere,
      support: {
        canChooseFolder: () => false,
        remembered: () => Promise.resolve(undefined),
        choose: () => Promise.resolve(undefined),
        forget: () => Promise.resolve(),
      },
    }),
    destinations: createDestinationsStore({
      gradebook,
      shadow: createMemoryRepository(),
      copies,
      // Nowhere to keep a copy, which is also why the Backup button in the top bar has
      // nothing it could do if the blocker over the screen let it be pressed.
      places: [],
    }),
    // Its own name in localStorage, so driving the tabs through a tour does not disturb
    // the tab, the filters or the layouts the teacher left their own gradebook on. It is
    // also what makes leaving the tour free: the provider is unmounted, and their own
    // preferences were never touched.
    //
    // The two lists of which tour stops have been seen are the exception and stay on the
    // real store, because those are about the teacher rather than about whichever
    // gradebook was toured.
    prefs: createUiPrefsStore('greatbook-tour'),
  }
}
