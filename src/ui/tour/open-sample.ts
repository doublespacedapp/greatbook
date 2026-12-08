import { createContext } from 'react'

import type { SandboxStores } from '@/store'

// The stores of a sample class that is already on screen, for whatever is inside it.
//
// The tour's provider sits above this, so it cannot see the sample from where it is: a
// question mark pressed inside one asked the provider to start a tour, and the provider
// looked at the teacher's own gradebook -- which in first run is no gradebook at all, so
// nothing opened, on every tab. The button is the only way to a tab's own stops, and the
// sample is exactly where somebody deciding about the app is pressing it.
//
// So the press carries the stores with it: TourHelp reads them here and hands them to
// start, which runs the tour against them and over the sample already on screen rather
// than building a second one under a second wall.
export const OpenSampleContext = createContext<SandboxStores | null>(null)
