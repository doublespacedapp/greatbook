import { createContext, useContext } from 'react'

import type { SandboxStores } from '@/store'

import type { View } from '@/store'

import type { StopId } from './steps'

// Which of a tour's stops to walk.
//
// Both narrow the same list and both are optional, so the plain call -- Settings' "Take
// the tour" -- still means every stop this class can show. Narrowing here rather than
// starting the whole tour at an offset is what makes the count honest: the runner is
// handed a list and says "Step 1 of 6" of that list, so a tab's own six stops are
// numbered one to six rather than seven to twelve of eighteen.
export type StartOptions = {
  // One tab's stops, for the question mark on that tab. A teacher asking what the tab in
  // front of them is for is not asking to be walked through the six tabs after it.
  view?: View
  // These stops and no others, for the offer. What it counted as new is what it shows.
  only?: readonly StopId[]
  // The stores of a sample class the teacher is already looking at, where they are. The
  // tour then runs against that gradebook and over the sample that is already on screen.
  // See OpenSampleContext.
  inSample?: SandboxStores | undefined
}

// Starting a tour, from wherever the teacher asked: the offer under the top bar, the
// button in Settings, or the question mark on a tab.
//
// Apart from the provider so that file exports only components, which is what lets an
// edit to the tour refresh in place while it is being worked on.
export type TourControls = {
  start: (tourId: string, options?: StartOptions) => void
  // Whether one is on screen now. The offer and the question marks take themselves off
  // while it is, rather than sitting under the dimming offering a second one.
  running: boolean
}

export const TourContext = createContext<TourControls | null>(null)

export function useTour(): TourControls {
  const controls = useContext(TourContext)
  if (controls === null) throw new Error('TourContext has no value')
  return controls
}
