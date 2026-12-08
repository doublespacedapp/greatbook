import { type Result, err, ok } from 'neverthrow'

import { NOT_BOUND } from './license'
import type { GoogleAccount, LicenseProblem } from './license'

// Where every other part of the app reads it from, because this is the file about
// binding. It lives in license because the stored shape has to admit it: see there.
export { NOT_BOUND }

// How tightly a key is tied to one Google account, in one place.
//
// 'required'. A key is activated against the Google account the teacher signs in with, and
// the token service hands back access to Drive only for that account: it reads the
// account from Google's own answer and sends it to the shop as the activation's condition,
// which the shop refuses for any other account. So a key and an activation copied off one
// computer do not reach Drive from another Google account.
//
// It was 'preferred' for a while, when tying a key to an account cost a second Google
// sign-in on top of Drive's and bought nothing the activation limit did not already do.
// Both changed together: the account and Drive are one sign-in now (GOOGLE_SCOPE), and the
// account is what the token service checks.
//
// A teacher handed somebody else's key can still activate it for their own account; that
// is one more activation, and the activation limit is what bounds it.
//
// Licenses activated while this was 'preferred' carry the NOT_BOUND sentinel. The shop
// does not compare an activation made without a condition, so those keep working.
export type BindingStrictness = 'required' | 'preferred'

export function accountBinding(): BindingStrictness {
  return 'required'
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
