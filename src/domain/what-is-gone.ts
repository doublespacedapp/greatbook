import { ENTITY_MAPS, type EntityMapName, type Gradebook } from './schema'

// The maps whose rows are cells rather than things: a mark, a result, an answer, a day's
// plan. Each is keyed by what it is about -- this student and that assignment -- and not by
// a name of its own, so nothing on a screen holds on to one. Clearing a mark takes a row
// out of `scores`, and that is a teacher marking, not something going missing.
const CELLS: readonly EntityMapName[] = ['scores', 'benchmarkResults', 'listEntries', 'lessons']

// Whether anything the gradebook had then is no longer in it now.
//
// Asked when a tab comes back onto the screen after the teacher has been elsewhere. A tab
// that was kept is still holding what it held: the assignment a panel was changing, the
// category a half-filled form had chosen, the student a chart was drawn for. If any of
// those has since been removed -- on another tab, or on another computer -- the tab is
// holding a name for something that is not there, and a form saved in that state writes
// the name into the gradebook.
//
// Anything at all, rather than only what the tab was using, because nothing here knows
// what a tab was using and a list of it kept by hand would be wrong the first time a
// panel gained a field.
//
// Cheap where it matters: the gradebook is never changed in place, so a map nothing
// touched is the very same object and is passed over without being read.
export function somethingGone(then: Gradebook, now: Gradebook): boolean {
  if (then === now) return false
  for (const map of ENTITY_MAPS) {
    if (CELLS.includes(map)) continue
    const was: Readonly<Record<string, unknown>> = then[map]
    const is: Readonly<Record<string, unknown>> = now[map]
    if (was === is) continue
    for (const key of Object.keys(was)) if (!(key in is)) return true
  }
  return false
}
