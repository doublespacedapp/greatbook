import type { UpdateState } from './state'

// Where the current update state is kept, and how React hears about it changing.
//
// Not a zustand store, and not React state either. Both implementations discover things
// outside of any component -- a service worker parks a new build whenever it finishes
// fetching one, a download reports progress from a Rust callback -- so the state has to
// exist before and independently of anything rendering it. This is the smallest thing
// that can be read by useSyncExternalStore, which is what makes those outside events
// arrive in React without a store to register or a provider to thread through.

let current: UpdateState = { kind: 'idle' }
const listeners = new Set<() => void>()

export function updateState(): UpdateState {
  return current
}

export function setUpdateState(next: UpdateState): void {
  // Identity is the subscription's whole comparison, so an equal-but-new object would
  // re-render every subscriber for nothing. Only the states with no fields can be
  // compared this cheaply, and those are exactly the ones that repeat: a check that
  // finds nothing runs every hour for the life of the app.
  if (next.kind === current.kind && next.kind === 'idle') return
  current = next
  for (const listener of listeners) listener()
}

export function subscribeToUpdateState(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// For tests, which would otherwise carry one test's state into the next: this is module
// state, and a module is loaded once per file rather than once per test.
export function forgetUpdateState(): void {
  current = { kind: 'idle' }
  listeners.clear()
}
