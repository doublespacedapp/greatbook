import type { StudentId } from '@/domain/ids'

// Who is being read, held for the whole Trends tab rather than by each source.
//
// A teacher who has picked a child on Grades and switches to Behaviors is still asking about
// that child, exactly as the shared date range assumes they are still asking about the same
// fortnight. Each source used to keep its own pair of "One student / Whole class" and its own
// dropdown, so every switch of source threw the answer away and asked again.
//
// Not in UiPrefs beside the date range, which is deliberate: that object is shared by every
// tab, and its own comment draws the line at the range because a name typed on Behaviors must
// not narrow Contacts. This is one tab's own state, so it lives where that tab does.
export type TrendScope = {
  // Null means the teacher has not chosen yet, and each source opens the way it always has:
  // grades and benchmarks on one student, behaviors and time on the whole class. The same
  // convention the shared date range uses, and for the same reason -- one shared field cannot
  // carry four sensible defaults, and overwriting them to get stickiness would change what
  // every teacher sees on arrival to buy a thing only some of them asked for.
  mode: 'student' | 'class' | null
  // Undefined means no child picked, and every source falls back to the first on its roster
  // -- so switching class never lands on a name that is not in the room.
  studentId: StudentId | undefined
}

export type ScopeProps = {
  scope: TrendScope
  onScope: (next: TrendScope) => void
}

export const unchosen: TrendScope = { mode: null, studentId: undefined }

// What a source shows when nothing has been chosen yet.
export function modeOf(scope: TrendScope, fallback: 'student' | 'class'): 'student' | 'class' {
  return scope.mode ?? fallback
}
