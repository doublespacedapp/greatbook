import { useCallback, useMemo, useRef, useState } from 'react'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { type SandboxStores, createSandboxStores } from '@/store'

import { useGradebookState, usePremium, useStores } from '../app-context'
import { TourSandbox } from './sandbox'
import { TourHost } from './tour-host'
import {
  type Stop,
  type StopContext,
  type StopId,
  type Tour,
  chooseSource,
  satisfiableStops,
  tourSection,
  walkingStops,
} from './steps'
import { tourById } from './tours'
import { TourContext, type StartOptions, type TourControls } from './use-tour'

// What a tour is running against: the teacher's own gradebook, or a sample class held in
// memory beside it.
//
// Transient, and React state rather than a store, because which stop is showing dies with
// the session and nothing outside the tour asks about it. The only part that outlives a
// tour is which stops have been seen, and that is in the preferences store where it
// belongs.
//
// Which stops the tour has is settled here, when it starts, rather than worked out again
// as it runs. Two things depend on that: the count in "Step 4 of 12" cannot move under
// the teacher, and leaving early can say exactly which stops were never reached. It also
// leaves the runner with nothing to decide -- it is handed a list and walks it, the same
// code whichever gradebook is underneath.
type Running =
  | { kind: 'idle' }
  | { kind: 'ownGradebook'; stops: readonly Stop[] }
  | { kind: 'sampleClass'; stops: readonly Stop[]; stores: SandboxStores }
  // A sample the teacher opened themselves, which is already on screen: the tour adds its
  // wall and its card and nothing else. See OpenSampleContext.
  | { kind: 'inOpenSample'; stops: readonly Stop[]; stores: SandboxStores }

// The sample class's gradebook, built once for the life of the tab.
//
// Deterministic -- see the seeded rng in domain/fixtures/build.ts -- and only ever read
// here, so a second one would be identical. It is the same document the sandbox stores are
// built around, which is what makes comparing a stop list against it honest.
let sampleDoc: Gradebook | undefined
function sampleGradebook(): Gradebook {
  sampleDoc ??= buildElementaryGradebook()
  return sampleDoc
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const stores = useStores()
  const gb = useGradebookState((s) => s.gradebook)
  const premium = usePremium((p) => p.premium)
  const [running, setRunning] = useState<Running>({ kind: 'idle' })

  // What has actually been in front of the teacher this run, which is not the same as the
  // stops up to wherever they have got to: Back does not unshow one.
  const shown = useRef(new Set<StopId>())

  // Which of a tour's stops a run holds: the ones this gradebook can show, narrowed by
  // whatever the caller asked for. Both narrowings are by id and by tab, so they apply
  // the same way whichever gradebook is underneath.
  //
  // A tab's details come in only when that tab is what was asked about. Asking to be
  // shown around, or being offered what is new, is not asking to be walked through every
  // control on seven tabs; asking what this tab is for, with it in front of you, is.
  const chosen = useCallback((tour: Tour, ctx: StopContext, options: StartOptions) => {
    const from = options.view === undefined ? walkingStops(tour, ctx) : satisfiableStops(tour, ctx)
    return from.filter(
      (s) =>
        (options.view === undefined || s.view === options.view) &&
        (options.only === undefined || options.only.includes(s.id)),
    )
  }, [])

  const start = useCallback<TourControls['start']>(
    (tourId, options = {}) => {
      const tour = tourById(tourId)
      // No tour by that name is a mistake in a step list rather than something to tell a
      // teacher about.
      if (tour === undefined) return
      shown.current = new Set()

      // Asked from inside a sample the teacher opened themselves: run against that, over
      // what is already on screen.
      //
      // Before anything else, and before the check for a gradebook of their own, because
      // in first run there is no gradebook of their own -- which is why this used to open
      // nothing at all.
      const sample = options.inSample
      if (sample !== undefined) {
        const gbSample = sample.gradebook.getState().gradebook
        if (gbSample === null) return
        const stops = chosen(
          tour,
          {
            gb: gbSample,
            sectionId: tourSection(gbSample, sample.prefs.getState().sectionId),
            premium,
            source: 'sampleClass',
          },
          options,
        )
        if (stops.length === 0) return
        setRunning({ kind: 'inOpenSample', stops, stores: sample })
        return
      }

      // Nothing else to tour before a gradebook is open.
      if (gb === null) return

      const own: StopContext = {
        source: 'ownGradebook',
        gb,
        sectionId: tourSection(gb, stores.prefs.getState().sectionId),
        premium,
      }
      const ownStops = chosen(tour, own, options)

      // What the sample class would show, from its gradebook alone.
      //
      // The document rather than the stores, because comparing two stop lists needs only a
      // gradebook to test the predicates against. Building the stores here as well put a
      // full in-memory gradebook, four store constructions and a localStorage read in front
      // of every tour -- including the walk through the whole app, which never reads this.
      //
      // Room 14 has everything, so its list is this tour at its fullest.
      const sampleStops = (): readonly Stop[] => {
        const gbSample = sampleGradebook()
        return chosen(
          tour,
          {
            gb: gbSample,
            sectionId: tourSection(gbSample, null),
            premium,
            source: 'sampleClass',
          },
          options,
        )
      }

      // Which gradebook this run walks.
      //
      // Asking what one tab is for is answered on that tab's own data wherever there is
      // any, because one tab is one source either way and there is nothing to swap. It
      // used to be pinned to the spreadsheet whichever tab was asked about, so a teacher
      // with a full address book and no assignments who pointed at Contacts was answered
      // with Room 14's.
      //
      // "Any" is measured against Room 14 rather than counted: their tab wins unless the
      // sample would show strictly more of this tour, which is exactly the case where
      // their own tab is missing something a stop wanted to point at. Counting stops
      // instead would have called a tab furnished on the strength of its toolbar, which
      // is there whether or not a single score has been typed.
      //
      // The walk through the whole app stays all-or-nothing -- see chooseSource. Swapping
      // between their class and Room 14 between one tab and the next is harder to follow
      // than either source on its own.
      const onOwn =
        options.view === undefined
          ? chooseSource(own) === 'ownGradebook'
          : ownStops.length >= sampleStops().length

      // Nothing to walk, so nothing is opened. Reachable when a question mark is on a tab
      // whose every stop has gone dormant, which is a step list to fix rather than an
      // empty dimmed screen to show a teacher.
      if (onOwn) {
        if (ownStops.length === 0) return
        setRunning({ kind: 'ownGradebook', stops: ownStops })
        return
      }

      // Only now are the stores worth building. The premium store is shared rather than
      // rebuilt, so a stop about a paid feature is shown inside the sample class exactly
      // when it would be shown outside it.
      const sandbox = createSandboxStores(stores.premium)
      const stops = sampleStops()
      if (stops.length === 0) return
      setRunning({ kind: 'sampleClass', stops, stores: sandbox })
    },
    [chosen, gb, premium, stores.prefs, stores.premium],
  )

  // One way out, however it is reached: Done, Skip, Escape, or the button on the strip
  // above the sample class.
  const end = useCallback(() => {
    setRunning((was) => {
      if (was.kind !== 'idle') {
        // Leaving before the end says something about the stops that were not reached,
        // and the honest reading is the one the Skip button means: not now. Recorded the
        // same way the offer's own "Not now" records it, so the banner does not come
        // straight back announcing the rest of the tour that was just left.
        const unshown = was.stops.filter((s) => !shown.current.has(s.id)).map((s) => s.id)
        if (unshown.length > 0) stores.prefs.getState().noteTourStopsDeclined(unshown)
      }
      // The sandbox goes with it. Nothing else holds a reference, and none of its stores
      // were ever started, so there is nothing to unwind.
      return { kind: 'idle' }
    })
  }, [stores.prefs])

  const noteSeen = useCallback(
    (id: StopId) => {
      shown.current.add(id)
      // Always the teacher's own preferences, even while the sample class is what is on
      // screen: what they have been shown is about them, not about the gradebook it
      // happened to be shown on.
      stores.prefs.getState().noteTourStopsSeen([id])
    },
    [stores.prefs],
  )

  const controls = useMemo<TourControls>(
    () => ({ start, running: running.kind !== 'idle' }),
    [running.kind, start],
  )

  return (
    <TourContext.Provider value={controls}>
      {children}
      {running.kind === 'ownGradebook' && (
        <TourHost stops={running.stops} prefs={stores.prefs} onSeen={noteSeen} onEnd={end} />
      )}
      {running.kind === 'inOpenSample' && (
        <TourHost
          stops={running.stops}
          prefs={running.stores.prefs}
          onSeen={noteSeen}
          onEnd={end}
        />
      )}
      {running.kind === 'sampleClass' && (
        <>
          <TourSandbox stores={running.stores} onLeave={end} />
          <TourHost
            stops={running.stops}
            prefs={running.stores.prefs}
            onSeen={noteSeen}
            onEnd={end}
          />
        </>
      )}
    </TourContext.Provider>
  )
}
