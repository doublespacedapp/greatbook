import { createIndexedDbRepository, readUnreadableRecord } from '@/persistence'
import { type PremiumStore, createPremiumStore, licenseProof, premiumOn } from '@/premium/mode'

import { type BusyStore, createBusyStore } from './busy-store'
import { type Copies, createCopies } from './copies'
import { type DestinationsStore, createDestinationsStore } from './destinations'
import { type EarlierCopiesStore, createEarlierCopiesStore } from './earlier-copies'
import { type GradebookStore, createGradebookStore } from './gradebook-store'
import { paidOnlyPlacesHere, placesHere } from './places'
import { createUiPrefsStore } from './ui-prefs-store'

// The stores the running app uses. The interface gets these from here and never touches
// persistence.
//
// The gradebook is held in this browser's own storage and nowhere else, and that does not
// change while the app is running. Copies kept in a file the teacher owns or in their
// Google Drive are written beside it on their own schedules, which is why the repository
// handed to the gradebook store is fixed rather than swapped: a slow or absent network can
// then never be mistaken for a gradebook that would not save.
export function createAppStores(): {
  gradebook: GradebookStore
  destinations: DestinationsStore
  copies: Copies
  premium: PremiumStore
  earlierCopies: EarlierCopiesStore
  prefs: ReturnType<typeof createUiPrefsStore>
  busy: BusyStore
} {
  const shadow = createIndexedDbRepository()
  const gradebook = createGradebookStore({ repository: shadow })
  // What the interface says about the teacher being mid-something, handed to the copies so
  // that nothing is taken up from another computer while a mark is half typed. The copies
  // ask a question; they are told nothing about what is open.
  const busy = createBusyStore()
  // The gradebook as it was earlier today, and on the days before. Kept in a folder on
  // disk wherever the platform will give one and in this browser's own storage only where
  // it will not, and never in Drive: see earlier-copies.
  //
  // Built before the two things that ask it for a copy, which is the only reason it is up
  // here rather than with the rest of them below.
  const earlierCopies = createEarlierCopiesStore({ gradebook, unreadable: readUnreadableRecord })
  // Handed to both of the things that replace the gradebook wholesale -- settling a
  // disagreement either way, and taking up what two copies add up to -- so that the
  // sentence the banner has always shown about a copy being kept first is true. When no
  // copy can be kept it waits for the teacher to say what to do: see keepBeforeReplacing.
  const keepACopyFirst = () => earlierCopies.getState().keepBeforeReplacing()
  const copies = createCopies({
    gradebook,
    busy: () => busy.getState().busy(),
    keepACopyFirst,
  })
  // Read here and nowhere else, because this is the one place that puts the app together
  // and so the one place that can hand the same answer to everything that needs it.
  // Google Drive is the premium part of the app, so whether it is offered at all is settled
  // from this before the store that would offer it exists.
  const premium = createPremiumStore()
  // Asked once, so the places built and the places named but withheld cannot disagree
  // about what this teacher has.
  const paid = premiumOn(premium.getState().premium)
  return {
    gradebook,
    copies,
    premium,
    earlierCopies,
    destinations: createDestinationsStore({
      gradebook,
      shadow,
      copies,
      places: placesHere(paid, {
        gradebookId: () => gradebook.getState().gradebook?.meta.documentId,
        license: () => licenseProof(premium.getState().premium),
      }),
      paidOnly: paidOnlyPlacesHere(paid),
      keepACopyFirst,
    }),
    prefs: createUiPrefsStore(),
    busy,
  }
}
