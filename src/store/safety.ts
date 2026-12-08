import type { PlaceKind } from './places'

// Whether a gradebook is kept anywhere other than this browser, and how bad it is when
// it is not.
//
// Three parts of the app each know a piece of this and none of them knows the answer.
// destinations knows which copies are being kept and which have lost permission,
// earlierCopies knows whether the backups would outlive this browser, and the browser's
// own storage manager knows whether it has promised not to throw our data away. Asked
// separately they produce three half-warnings, which is how the app came to say "this is
// the only copy" in a settings page nobody had opened while the top bar said "Saved".
//
// Kept apart from durability.ts on purpose. That file answers the narrow question the
// browser can answer -- will this storage be evicted -- and is one of the three inputs
// here. This answers the question a teacher actually has.

export type Safety =
  // Kept in a file, or Drive, or both. Nothing to say.
  | { kind: 'keptOutside'; where: readonly PlaceKind[] }
  // Nothing is being kept, but a file the teacher already chose is one click away.
  | { kind: 'needsPermission'; where: PlaceKind }
  // No copy of the gradebook itself, but the backups land somewhere that outlives this
  // browser. A real copy of the teacher's work, taken on a beat rather than on every
  // edit, so this is quieter than the next one and not silent.
  | { kind: 'onlyBackups' }
  // This browser and nowhere else.
  | { kind: 'onlyThisBrowser'; persisted: boolean }

export type WhatIsKept = {
  kept: readonly PlaceKind[]
  needsPermission: readonly PlaceKind[]
  // Whether the earlier copies go somewhere that is not this browser's own storage.
  backupsSurviveTheBrowser: boolean
  // Whether this browser has promised not to evict the app's storage under pressure.
  // Only read when nothing else is keeping the gradebook, because it is the difference
  // between bad and worse rather than between safe and unsafe.
  storagePersisted: boolean
}

// The order is the whole content of this function.
//
// A copy being kept settles it, and settles it even when another place has lost its
// permission: the work is outside this browser, which is the question. A file whose
// permission lapsed comes next because it is the one case with a way back that takes a
// single click, so it is worth saying ahead of a state the teacher can only fix by
// choosing something new.
export function safetyOf(known: WhatIsKept): Safety {
  if (known.kept.length > 0) return { kind: 'keptOutside', where: known.kept }

  const waiting = known.needsPermission[0]
  if (waiting !== undefined) return { kind: 'needsPermission', where: waiting }

  if (known.backupsSurviveTheBrowser) return { kind: 'onlyBackups' }

  return { kind: 'onlyThisBrowser', persisted: known.storagePersisted }
}

// Whether this is worth interrupting a teacher about, which is every answer but the
// first. Here rather than in the interface so that the banner and the settings page
// cannot drift apart about it.
export function worthSaying(safety: Safety): boolean {
  return safety.kind !== 'keptOutside'
}

export type PlaceQuestion = {
  // The Windows and macOS app has its own file already and is never asked.
  desktop: boolean
  kept: readonly PlaceKind[]
  needsPermission: readonly PlaceKind[]
  // Whether the teacher has already been let past without answering, because the dialog
  // would not open for them. See carriedOnWithoutAFile in ui-prefs-store.
  carriedOnWithoutAFile: boolean
}

// Whether to stop a teacher and ask where their gradebook should be kept.
//
// The one screen in the app that blocks, so what it does not fire on matters as much as
// what it does. Not for a lapsed permission, which is one click in a banner and would be
// insulting as a screen. Not on the desktop app at all.
//
// The sample class is not a case here, and deliberately not: it is held in memory in its
// own set of stores and never becomes the open gradebook, so there is nothing to ask
// about. It used to be, and needing an exception for it was the sign that replacing a
// teacher's gradebook with Room 14 to show it to them was the wrong shape.
//
// Pure, and here beside the rest of the answer about safety, because it is the same
// question asked at the one moment something can still be done about it before any
// marking exists.
export function needsAPlace(question: PlaceQuestion): boolean {
  if (question.desktop) return false
  if (question.kept.length > 0) return false
  if (question.needsPermission.length > 0) return false
  // Asked and not answered, because it could not be. Never asked as a screen again: the
  // banner asks instead, from inside the app, where the teacher can also reach Settings
  // and everything else. A wall that cannot be climbed is not a safeguard.
  if (question.carriedOnWithoutAFile) return false
  return true
}
