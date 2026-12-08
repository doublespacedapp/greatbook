import { type StoreApi, createStore } from 'zustand/vanilla'

// Whether the teacher is in the middle of something the gradebook must not change under.
//
// The app goes and looks at the copies it keeps every minute or so, and takes up work
// another computer did. That is exactly what a teacher wants while they are reading their
// marks, and exactly what they do not want while they are typing one: the row they are
// marking could move, a panel they half filled in could be about to save field values
// from a document that is no longer there. So the few places that hold work the app has
// not been given yet say so here, and nothing is taken up while any of them is open.
//
// A count rather than a flag, because more than one of them can be open at once and the
// last one to close is the only one that can say the teacher is done.
//
// Deliberately not a list of what is open. Nothing needs to know which thing it was, and
// a flag per kind would be one more thing to keep in step with the interface.
//
// It does know which tab, and only that. A tab the teacher has left is kept with whatever
// was open on it, off the screen, and it stops holding: work from another computer is
// taken up while they are elsewhere, which is what they asked for. What is remembered
// about it is that it was left unfinished, so the bar can say so and so nothing throws
// the tab away without asking.

export type BusyState = {
  open: number
  // The same count, by the tab each hold was made on. A hold made outside any tab is in
  // `open` and not here.
  held: Readonly<Record<string, number>>
  // How many things were open on each tab at the moment it was left. A tab with nothing
  // open has no entry, so the keys are the tabs left unfinished.
  unfinished: Readonly<Record<string, number>>
  // Whether anything at all is open. Asked by the copies, which have no business knowing
  // what a panel is. A tab left unfinished does not count: see above.
  busy: () => boolean
  // Says the teacher has started something, and answers with the way to say they have
  // finished. Shaped for an effect, where the release is the cleanup.
  hold: (scope?: string) => () => void
  // A tab is leaving the screen. Called before its holds are let go, so what is counted
  // is what was open.
  setAside: (scope: string) => void
  // A tab is back on the screen. It is no longer something left unfinished: what is open
  // on it holds for itself again. Its parts that are still off the screen stay remembered.
  cameBack: (scope: string) => void
  // A tab is gone for good, or has been built again from nothing, and every part of it
  // with it. Nothing of it is left to be unfinished.
  forget: (scope: string) => void
}

// A tab can be kept in parts -- the spreadsheet and the list of the same tab -- and a part
// is named for its tab: `grid:list`. Whether a name is that tab or one of its parts.
export function isWithin(where: string, scope: string): boolean {
  return where === scope || where.startsWith(`${scope}:`)
}

// Whether a tab, or any part of it, was left with something open on it.
export function leftUnfinished(
  unfinished: Readonly<Record<string, number>>,
  scope: string,
): boolean {
  return Object.keys(unfinished).some((where) => isWithin(where, scope))
}

export type BusyStore = StoreApi<BusyState>

const without = (
  counts: Readonly<Record<string, number>>,
  scope: string,
): Readonly<Record<string, number>> => {
  if (!(scope in counts)) return counts
  const rest = { ...counts }
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete rest[scope]
  return rest
}

export function createBusyStore(): BusyStore {
  return createStore<BusyState>()((set, get) => ({
    open: 0,
    held: {},
    unfinished: {},

    busy: () => get().open > 0,

    hold: (scope) => {
      const { open, held } = get()
      set({
        open: open + 1,
        held: scope === undefined ? held : { ...held, [scope]: (held[scope] ?? 0) + 1 },
      })
      let released = false
      return () => {
        // Once only. An effect that cleans up twice -- which React in development does by
        // mounting, unmounting and mounting again -- would otherwise leave the count below
        // zero and the app believing a teacher was never busy again.
        if (released) return
        released = true
        const now = get()
        const left = scope === undefined ? 0 : Math.max(0, (now.held[scope] ?? 0) - 1)
        set({
          open: Math.max(0, now.open - 1),
          held:
            scope === undefined
              ? now.held
              : left === 0
                ? without(now.held, scope)
                : { ...now.held, [scope]: left },
        })
      }
    },

    setAside: (scope) => {
      const { held, unfinished } = get()
      // Everything open on it, including what is open on a part of it that is itself on
      // the screen. A part already off the screen holds nothing and is remembered under
      // its own name.
      const count = Object.entries(held).reduce(
        (sum, [where, n]) => (isWithin(where, scope) ? sum + n : sum),
        0,
      )
      if (count === (unfinished[scope] ?? 0)) return
      set({
        unfinished: count === 0 ? without(unfinished, scope) : { ...unfinished, [scope]: count },
      })
    },

    cameBack: (scope) => {
      const { unfinished } = get()
      if (scope in unfinished) set({ unfinished: without(unfinished, scope) })
    },

    forget: (scope) => {
      const { unfinished } = get()
      const kept = Object.entries(unfinished).filter(([where]) => !isWithin(where, scope))
      if (kept.length !== Object.keys(unfinished).length)
        set({ unfinished: Object.fromEntries(kept) })
    },
  }))
}
