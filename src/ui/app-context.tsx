import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import type { StoreApi } from 'zustand/vanilla'

import type { Gradebook } from '@/domain/schema'
import type { PremiumMode } from '@/premium/mode'
import type {
  EarlierCopiesState,
  BusyStore,
  EarlierCopiesStore,
  Copies,
  DestinationsState,
  DestinationsStore,
  GradebookState,
  GradebookStore,
  UiPrefs,
} from '@/store'

export type AppStores = {
  gradebook: GradebookStore
  // Which places a copy of the gradebook is kept in, and how each is getting on.
  destinations: DestinationsStore
  // What actually writes those copies. Held here so a view can ask for one now.
  copies: Copies
  // Whether the premium parts of the app are on.
  //
  // What is actually built was decided from this when the stores were built, and that
  // stays true: nothing here can conjure a place to keep a copy in. The interface reads
  // it to decide what is offered and how it looks -- a paid control shown but not
  // working, and whether a key needs checking -- which is deliberately not the same thing
  // as deciding what a teacher may do to their gradebook.
  premium: StoreApi<PremiumMode>
  // The gradebook as it was earlier, where those copies are kept, and what is in the way.
  earlierCopies: EarlierCopiesStore
  prefs: StoreApi<UiPrefs>
  // Whether the teacher is in the middle of something the gradebook must not change
  // under. Written by the few views that hold work the app has not been given yet, and
  // read by the copies before they take anything up.
  //
  // Optional here and nowhere else. The running app always has one, and what actually
  // keeps a teacher's half-typed mark safe is that createAppStores hands this to the
  // copies -- which is not optional. This is the reporting end, so a view rendered on its
  // own in a test reports into nothing and behaves exactly as it did before, rather than
  // every test that renders a grid having to know what a pull is.
  busy?: BusyStore
}

export const StoresContext = createContext<AppStores | null>(null)

export function useStores(): AppStores {
  const stores = useContext(StoresContext)
  if (stores === null) throw new Error('StoresContext has no value')
  return stores
}

export function useGradebookState<T>(selector: (state: GradebookState) => T): T {
  return useStore(useStores().gradebook, selector)
}

// The loaded gradebook. Views that render only after loading may use this.
export function useGradebook(): Gradebook {
  const gb = useGradebookState((s) => s.gradebook)
  if (gb === null) throw new Error('No gradebook is loaded')
  return gb
}

export function useCommit(): GradebookState['commit'] {
  return useGradebookState((s) => s.commit)
}

export function usePrefs<T>(selector: (state: UiPrefs) => T): T {
  return useStore(useStores().prefs, selector)
}

// Where the gradebook is kept, and the ways a teacher can change that.
export function useDestinations<T>(selector: (state: DestinationsState) => T): T {
  return useStore(useStores().destinations, selector)
}

// Whether the premium parts of the app are on, and the license that says so.
export function usePremium<T>(selector: (state: PremiumMode) => T): T {
  return useStore(useStores().premium, selector)
}

// The gradebook as it was earlier, and where those copies are kept.
export function useEarlierCopies<T>(selector: (state: EarlierCopiesState) => T): T {
  return useStore(useStores().earlierCopies, selector)
}
