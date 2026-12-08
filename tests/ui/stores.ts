import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository, serializeGradebook } from '@/persistence'
import type { Entitlement } from '@/premium/license'
import { type PremiumStore, createPremiumStore } from '@/premium/mode'
import {
  type Copies,
  type DestinationsStore,
  type EarlierCopiesStore,
  type GradebookStore,
  type PlaceKind,
  createCopies,
  createDestinationsStore,
  createEarlierCopiesStore,
} from '@/store'

import { aLicense } from '../premium/fixtures'
import { fakePlace } from '../store/fake-place'
import { memoryHistory } from '../store/memory-history'

// Nothing kept anywhere but this computer, which is what every view under test has: none
// of them is about the copies, and jsdom has neither file dialogs nor a Google sign-in.
export function testCopies(gradebook: GradebookStore): Copies {
  return createCopies({ gradebook })
}

export function testDestinations(
  gradebook: GradebookStore,
  desktop = false,
  // The places held back as paid, for a test about what a teacher on the free version
  // sees. Empty by default, so every other test looks exactly as it did.
  paidOnly: readonly PlaceKind[] = [],
): DestinationsStore {
  return createDestinationsStore({
    gradebook,
    shadow: createMemoryRepository(),
    copies: createCopies({ gradebook }),
    // jsdom is neither a browser that can use files nor the desktop app, unless a test is
    // specifically about the difference.
    desktop,
    places: [],
    paidOnly,
  })
}

// A platform that has somewhere to keep a gradebook, either already keeping one or
// merely able to.
//
// Needed because the banners are ranked: a gradebook kept nowhere but this browser has
// something more urgent to say than anything about backups or installing, so a test about
// either of those has to start from a gradebook that is properly kept. kept: false is the
// other half of that -- a browser that has a file dialog and has not been pointed at a
// file, which is what the offer to choose one is gated on and what places: [] cannot
// stand for. The working copy goes into the shadow first because start() loads it, and a
// shadow with nothing in it would take the test's gradebook back out again.
export async function testDestinationsWithAPlace(
  gradebook: GradebookStore,
  options: {
    kept?: boolean
    where?: PlaceKind
    desktop?: boolean
    // Whether choosing comes back with nothing, which is a teacher closing the dialog and
    // a school forbidding it by policy alike: from the app's side those are one answer.
    pickFails?: boolean
    // See testDestinations above.
    paidOnly?: readonly PlaceKind[]
    // Whether this place will take the name the teacher typed.
    canRename?: boolean
    // A file this app was given and is no longer allowed to write to, which is what every
    // reload of a browser tab looks like. The place is remembered and access is withheld,
    // so start() files it under needsPermission rather than keeping it.
    lapsed?: boolean
    // A place with a sign-in of its own that has run out: kept, and reporting that it needs
    // the teacher. Google Drive, whose token dies with the browser session.
    signedOut?: boolean
    // A gradebook that is in the place and has never been on this computer, which is the
    // second computer's case and the one thing the options above cannot say: they all seed
    // the place from the store, so the two sides start out agreeing and any test about
    // taking work up is answered before it begins.
    holding?: Gradebook
    // Whether looking for a gradebook that already exists finds one. False stands for a
    // Drive signed in to with the teacher's other Google account.
    nothingToOpen?: boolean
    // Whether this place belongs to an account the teacher can leave, which is what
    // decides whether the row offers to sign out. True stands for Google Drive.
    hasAnAccount?: boolean
  } = {},
): Promise<DestinationsStore> {
  const gb = gradebook.getState().gradebook
  const shadow = createMemoryRepository()
  if (gb !== null) await shadow.save(gb)
  const lapsed = options.lapsed ?? false
  const place = fakePlace(options.where ?? 'deviceFile', {
    remembered: lapsed || (options.kept ?? true),
    ...(lapsed ? { access: 'prompt' as const, grantOnRequest: false } : {}),
    ...(options.canRename === true ? { canRename: true } : {}),
    ...(options.pickFails === true ? { pickFails: true } : {}),
    // Given at all, the place has a sign-in step, which is what stands for Google Drive.
    ...(options.signedOut === true ? { consent: 'granted' as const } : {}),
    ...(options.nothingToOpen === true ? { nothingToOpen: true } : {}),
    ...(options.hasAnAccount === true ? { hasAnAccount: true } : {}),
    // What is in the place. `holding` wins, because it is the only way to say that the
    // place has something this computer does not.
    ...(options.holding !== undefined
      ? { text: serializeGradebook(options.holding) }
      : gb === null
        ? {}
        : { text: serializeGradebook(gb) }),
  })
  const store = createDestinationsStore({
    gradebook,
    shadow,
    copies: createCopies({ gradebook }),
    desktop: options.desktop ?? false,
    places: [place.place],
    paidOnly: options.paidOnly ?? [],
  })
  await store.getState().start()
  // The copy is kept and then found to need the teacher, which is what a token running
  // out mid-session looks like: the row reports it and, until there was a button, offered
  // nothing to do about it.
  if (options.signedOut === true) {
    // A mark made after the copy was taken up, so there is something to send: a place that
    // already holds what is on screen is not written to at all.
    gradebook.getState().commit((draft) => {
      const first = Object.values(draft.sections)[0]
      if (first !== undefined) first.name = `${first.name} again`
    })
    place.refuseNextWrite(new Error('Sign in to Google to keep a copy'))
    await store.getState().writeNow()
  }
  // start() reloads the working copy through the gradebook store's own repository, which
  // a test builds empty, so it takes back out whatever the test had replaced in. Where a
  // file is being kept, settling it puts the gradebook back and this does nothing; where
  // one is merely on offer, nothing else would.
  if (gb !== null && gradebook.getState().gradebook === null) gradebook.getState().replace(gb)
  return store
}

// The free app, which is what a teacher has until they buy something and so what every
// view under test should be rendering unless it says otherwise. The storage name is its
// own so that one test's license cannot be seen by the next.
//
// `paid` stands in for a key the shop accepted, because a view that draws a paid feature
// has no business knowing how the license was obtained -- only that there is one.
// The license is an argument because the two kinds read differently on screen: one names
// the Google account it is tied to and one cannot, since it is tied to none.
export function testPremiumStore(paid = false, license: Entitlement = aLicense()): PremiumStore {
  const store = createPremiumStore({ storageName: `test-${Math.random()}` })
  if (paid) store.getState().setLicensed(license)
  return store
}

// Where the earlier copies go, standing still. 'noFolderOffered' is a platform with no
// folder dialog at all, 'inThisBrowser' is one that has a dialog but has not been pointed
// at a folder yet, and 'inFolder' is a teacher who has already chosen.
export function testEarlierCopiesStore(
  gradebook: GradebookStore,
  where: 'inThisBrowser' | 'noFolderOffered' | 'inFolder' = 'noFolderOffered',
): EarlierCopiesStore {
  const folder = memoryHistory({ shownAs: 'C:\\Users\\Teacher\\Gradebook copies' })
  return createEarlierCopiesStore({
    gradebook,
    inThisBrowser: memoryHistory(),
    support: {
      canChooseFolder: () => where !== 'noFolderOffered',
      remembered: () => Promise.resolve(where === 'inFolder' ? folder : undefined),
      choose: () => Promise.resolve(folder),
      forget: () => Promise.resolve(),
    },
  })
}
