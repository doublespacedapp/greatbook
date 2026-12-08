import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'

import { useStores } from '../app-context'

// Which tab a hold is being made on, said once by the shell around each tab it keeps, so
// none of the places that hold has to know where it is. Outside a tab there is nothing to
// say and the hold is simply a hold.
export const BusyScope = createContext<string | undefined>(undefined)

// Says the teacher is in the middle of something, for as long as they are.
//
// The app goes and looks at the copies it keeps every minute or so and takes up work
// another computer did. Anything holding work the app has not been given yet -- a mark
// half typed into a cell, a panel half filled in -- has to say so, or that work is what
// gets replaced.
//
// Given the condition rather than called in pairs, because the release has to happen on
// every way out of the state including the ones nobody wrote: a panel closed by the
// teacher, a grid that unmounted because the class changed, a tab that went away. An
// effect cleans up on all of them; two calls would be a matched pair somebody eventually
// fails to match.
//
// One of those ways out is the teacher going to another tab. The tab is kept, with the
// panel still open on it, and its effects are stopped until it is back -- so the hold is
// let go while they are away and made again when they return. That is on purpose: see
// BusyState.
export function useHoldWhileBusy(busy: boolean): void {
  const stores = useStores()
  const scope = useContext(BusyScope)
  useEffect(() => {
    if (!busy) return
    // Nothing to report into when a view is rendered on its own in a test, where there is
    // nothing going and looking at copies either. See AppStores.busy.
    return stores.busy?.getState().hold(scope)
  }, [busy, stores, scope])
}

const nothing: Readonly<Record<string, number>> = {}
const never = () => () => undefined

// The tabs left with something open on them, for the bar to mark and for anything about
// to throw a tab away to ask about first.
export function useUnfinished(): Readonly<Record<string, number>> {
  const busy = useStores().busy
  return useSyncExternalStore(
    busy?.subscribe ?? never,
    () => busy?.getState().unfinished ?? nothing,
  )
}
