import type { SectionId } from '@/domain/ids'
import type { Gradebook, TabKey } from '@/domain/schema'
import { somethingGone } from '@/domain/what-is-gone'

// Which tabs the shell is keeping, so that a teacher who leaves one finds it as they left
// it: scrolled where it was, the same cell chosen, the same panel open.
//
// A tab is kept from the first time it is shown. Before that it has nothing to keep, and
// mounting every tab at the start would load nine screens to show one.
export type Kept = {
  // The class the kept tabs were drawn for. A kept tab is a screen about one class, so
  // none of them outlives a change of class except the one being looked at, which was
  // never unmounted by a class change and still is not.
  sectionId: SectionId | undefined
  // In the order they were first shown, which is not the order of the bar and does not
  // need to be: only one of them is ever on the screen.
  keys: readonly TabKey[]
}

export const nothingKept: Kept = { sectionId: undefined, keys: [] }

// What is kept after this render, given what was kept before it.
//
// `shown` is the tab on the screen, or undefined when the screen is one of the two that
// are not tabs -- Settings, and adding a class. Those are not kept, and showing one drops
// nothing: a teacher back from Settings finds every tab where it was.
//
// `drawn` is the tabs the class has in its bar. A tab switched off in Setup is dropped
// here, which is the only place it needs saying; what is shown instead is still decided
// by viewFor.
//
// Answers with the very object it was given when nothing changed, so the shell can tell
// by identity and an ordinary render sets no state.
export function keepStep(
  kept: Kept,
  sectionId: SectionId | undefined,
  shown: TabKey | undefined,
  drawn: readonly TabKey[],
): Kept {
  const carried = kept.sectionId === sectionId ? kept.keys.filter((k) => drawn.includes(k)) : []
  const keys = shown === undefined || carried.includes(shown) ? carried : [...carried, shown]
  const same =
    kept.sectionId === sectionId &&
    keys.length === kept.keys.length &&
    keys.every((k, i) => k === kept.keys[i])
  return same ? kept : { sectionId, keys }
}

// What a tab is drawn from, as far as coming back to it is concerned. Compared by
// identity: each of these is replaced, never changed in place, when it changes.
export type Showing = {
  // Null only while no gradebook is open, when there are no tabs to keep either.
  gradebook: Gradebook | null
  // The dates every tab shares.
  range: unknown
  // The tab's own filters, for the tabs that have some.
  filters: unknown
}

// One kept tab's history of being left and returned to.
export type Visits = {
  shown: boolean
  // What it was drawn from when the teacher left it, while they are away.
  left: Showing | undefined
  // Goes up when the tab has to be built again from nothing. It is the tab's key.
  build: number
  // Goes up when the tab comes back to find things changed. See MovedAway.
  moved: number
  // Goes up when building it again closed something that was open on it, which is the
  // one case the teacher has to be told about.
  lost: number
}

export const firstVisit: Visits = { shown: true, left: undefined, build: 0, moved: 0, lost: 0 }

// A tab leaving the screen or coming back to it.
//
// Leaving, what it was drawn from is written down. Coming back, that is read against what
// there is now, and one of three things is true.
//
// Nothing changed: the teacher went to look something up, and the tab is exactly as it
// was, ring and all.
//
// Something changed and nothing was removed: the tab keeps its scroll, its panels and
// its choices, and lets go of the chosen cell, which may now be a different child.
//
// Something the gradebook had is gone: the tab is built again from nothing, which is
// what every change of tab did before tabs were kept. A panel left open may have been
// about the thing that went, or may have chosen it in a form, and there is no telling
// which from here -- so none of it is trusted. See somethingGone.
export function visit(was: Visits, shown: boolean, now: Showing, unfinished: boolean): Visits {
  if (was.shown === shown) return was
  if (!shown) return { ...was, shown, left: now }
  const left = was.left
  if (left === undefined) return { ...was, shown }
  const gone =
    left.gradebook !== null &&
    now.gradebook !== null &&
    somethingGone(left.gradebook, now.gradebook)
  const changed =
    left.gradebook !== now.gradebook || left.range !== now.range || left.filters !== now.filters
  return {
    shown,
    left: undefined,
    build: was.build + (gone ? 1 : 0),
    moved: was.moved + (changed && !gone ? 1 : 0),
    lost: was.lost + (gone && unfinished ? 1 : 0),
  }
}
