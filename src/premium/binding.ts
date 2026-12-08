import { type Result, err, ok } from 'neverthrow'

import { NOT_BOUND } from './license'
import type { GoogleAccount, LicenseProblem } from './license'

// Where every other part of the app reads it from, because this is the file about
// binding. It lives in license because the stored shape has to admit it: see there.
export { NOT_BOUND }

// How tightly a key is tied to one Google account, in one place.
//
// 'preferred', which is to say not tied at all. It was 'required' first, on the argument
// that binding a key to an account is what stops one being passed round a staff room.
// That argument was wrong, and it is worth writing down why so it is not made again.
//
// The shop registers a condition per activation, not per key. So a teacher who is handed
// somebody else's key activates it against their own account, which the shop accepts and
// counts as one more activation. Nothing is refused, and the account the key was first
// bound to never enters into it. What actually limits a shared key is the activation
// limit, which does the whole of that job whether a key is bound or not.
//
// So binding bought a label -- the panel could say which account a key belonged to -- and
// charged a second Google consent screen for it, on top of the one Drive already asks
// for, since 'openid email' and drive.file are separate grants. A teacher buying the
// premium version signed in twice to be told something about themselves they already knew.
//
// Unbound, a key is checked with the shop exactly as before and is simply not registered
// against an account. The word here is the whole of the difference, and 'required' is one
// edit away if a reason to tie a key to a person ever appears.
export type BindingStrictness = 'required' | 'preferred'

export function accountBinding(): BindingStrictness {
  return 'preferred'
}

export function isBound(account: GoogleAccount): boolean {
  return account.sub !== NOT_BOUND.sub
}

// Whether a key may be redeemed with the account we have, which may be none.
//
// The Settings panel asks this and renders whichever branch it gets, so relaxing the
// policy above relaxes the interface with it rather than leaving a screen that still
// insists on a sign-in nothing needs any more.
export function bindingSatisfied(
  account: GoogleAccount | undefined,
  strictness: BindingStrictness = accountBinding(),
): Result<GoogleAccount, LicenseProblem> {
  if (account !== undefined) return ok(account)
  if (strictness === 'preferred') return ok(NOT_BOUND)
  return err({ kind: 'notSignedIn' })
}
