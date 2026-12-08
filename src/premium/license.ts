import { type Result, err, ok } from 'neverthrow'
import { z } from 'zod'

// What a teacher bought, and every way buying can fail to take effect.
//
// Nothing in this file reaches the network or reads storage. It holds the shapes the
// shop's answers are turned into and the two readings that have to be right before
// anything else runs: what counts as a key at all, and what counts as a license this
// computer already holds.

// A key that has been read off something a teacher pasted, rather than one that was
// handed straight from a text field to the network.
//
// Branded so the compiler can tell the two apart. Anything that asks the shop about a
// key takes this type, so the cleaning and the length check in readKey below cannot be
// skipped by a caller that happens to have a string.
export type LicenseKey = string & { readonly __licenseKey: unique symbol }

// Stands in for an account when binding is only preferred, which is what it is.
//
// A license still needs something to record, and recording a real account that was not
// checked would be a lie. This is visibly not an account, which is what the Settings
// panel reads to decide whether to name one.
//
// Here rather than in binding, where it was, because it is part of the shape a stored
// license may have rather than part of the policy that decides whether to use it: the
// schema below has to admit it, and a schema that imported it from the policy would be
// the shape depending on the decision instead of the other way round. Re-exported from
// binding, so nothing that reads it had to move.
export const NOT_BOUND = { sub: 'not-bound', email: '' } as const

// An account Google vouched for, with an address to show a teacher.
const BoundAccount = z.object({
  // Google's own identifier for the account. What a license is actually bound to,
  // because it survives a teacher changing the address on the account, which the
  // address by definition does not.
  sub: z.string().min(1).max(64),
  // Shown to a teacher so they can see which of their accounts this is, and never
  // compared against anything. A license that matched on address would come apart the
  // day a school changed its domain.
  email: z.string().min(3).max(160),
})

// The sentinel, spelled out exactly, and nothing else that happens to have no address.
const UnboundAccount = z.object({
  sub: z.literal(NOT_BOUND.sub),
  email: z.literal(NOT_BOUND.email),
})

// The Google account a license is tied to, or the visible absence of one.
//
// A union rather than an address the schema lets be empty. Binding is 'preferred', so
// every license this app writes today carries the sentinel, and a schema that rejected it
// threw away a teacher's license the next time the app opened -- which is what it did,
// silently, for the whole of 0.9.0. Widening the address instead would have fixed that
// and given up the thing the length check is for, which is that an address that is there
// is a real one. This admits exactly the one shape the app writes and nothing near it.
export const GoogleAccount = z.union([UnboundAccount, BoundAccount])
export type GoogleAccount = z.infer<typeof GoogleAccount>

// A license as this computer holds it.
//
// Every field is here because something needs it later rather than for the record: the
// key and the activation to ask the shop again, the account to say whose it is, and the
// two times to decide whether asking is due and whether it has been too long.
export const Entitlement = z.object({
  v: z.literal(1),
  key: z.string().min(8).max(120),
  // What the shop gave back when this computer was activated. Needed for every later
  // question about the key, and to hand the slot back when a teacher removes it.
  activationId: z.string().min(1).max(64),
  boundTo: GoogleAccount,
  activatedAt: z.number().int().nonnegative(),
  // The last time the shop agreed this key was still good. Nothing expires on the
  // strength of it alone: what it decides is when to ask again, and when two weeks of
  // never reaching the shop has run out.
  confirmedAt: z.number().int().nonnegative(),
  // Only present if the shop said so. A one-time purchase has none, so this is absent
  // for every key the app sells today and is read anyway, because a shop setting is not
  // something the app should have to be rebuilt to follow.
  expiresAt: z.number().int().nonnegative().optional(),
})
export type Entitlement = z.infer<typeof Entitlement>

// Every way a key can fail to turn the paid features on.
//
// One member per sentence a teacher can be shown, so a problem added later stops the
// copy switch from compiling instead of shipping wordless. They are not interchangeable
// and the differences matter: three of them are the teacher's to fix, two are the
// owner's, and one is nobody's fault and only ever a reason to wait.
export type LicenseProblem =
  // Not a key at all. A truncated paste, an empty field, a line of an email that was
  // not the key. Said before anything is asked of the shop, so that a half-copied key
  // is not answered with "we have never heard of that", which reads as an accusation.
  | { kind: 'unreadable' }
  // A key this shop did not sell. Also what a forged license looks like from here.
  | { kind: 'unknown' }
  // Sold, then refunded or withdrawn.
  | { kind: 'withdrawn' }
  // Every computer this key allows is already using it. Which includes a key somebody
  // else has already unlocked on their own Google account, because that is one of its
  // computers: the shop counts activations and does not care whose they are. The limit
  // is absent when the shop refused without saying what it is.
  | { kind: 'allUsedUp'; limit: number | undefined }
  // No Google account to tie a key to, and the binding policy says one is required.
  | { kind: 'notSignedIn' }
  // The shop could not be reached. Never a reason to take anything away on its own:
  // see reconfirm.
  | { kind: 'unreachable'; detail: string }
  // This build has no shop, or the shop answered in a shape this app does not know.
  // Deliberately not folded into 'unreachable': waiting will not fix it.
  | { kind: 'notOffered' }

// Which characters a key may be made of once it has been cleaned up.
//
// Deliberately generous. The shop decides what its keys look like and may change the
// prefix or the grouping without telling this app, so this asks only that what is left
// after cleaning could be a key rather than a sentence: letters, digits, and the dashes
// and underscores that group them.
//
// The underscore is not decoration. The shop's own default prefix is of the form
// GREATBOOK_<uuid>, so leaving it out rejected every real key this app will ever be
// given, and rejected it before asking the shop -- which is the one failure a teacher
// cannot work around, because the sentence tells them their key is not a key.
const KEY_SHAPE = /^[A-Z0-9][A-Z0-9_-]{6,118}[A-Z0-9]$/

// What a teacher pasted, read as a key.
//
// Teachers paste out of an email, and an email gives them whatever it feels like:
// wrapped lines, a trailing space, the smart quotes a mail client put round it, and on
// a phone a capital letter it decided to add. All of that is a key and is treated as
// one. What is not a key is said so here rather than being sent to the shop, because
// the shop can only answer "never heard of it" and a teacher reading that about a key
// they are holding in their other hand concludes the app is broken or they were cheated.
export function readKey(pasted: string): Result<LicenseKey, LicenseProblem> {
  const cleaned = pasted
    // The line breaks and tabs a wrapped email puts through the middle of a key.
    //
    // Spaces are deliberately not in this list. Stripping those too would turn "thanks
    // for your order" into eighteen letters that look exactly like a key, and the teacher
    // would then be told the shop had never heard of it rather than that they had copied
    // the wrong line -- which is the one thing this function exists to prevent.
    .replace(/[\r\n\t]+/gu, '')
    // Straight and smart quotes at either end, which a mail client adds and a teacher
    // cannot see the difference between. Trimmed before and after, because the quote may
    // be inside the spaces or outside them.
    .trim()
    .replace(/^["'‘’“”]+/u, '')
    .replace(/["'‘’“”]+$/u, '')
    .trim()
    .toUpperCase()

  if (!KEY_SHAPE.test(cleaned)) return err({ kind: 'unreadable' })
  return ok(cleaned as LicenseKey)
}

// A license this computer claims to hold, read back off storage.
//
// Anything this rejects is treated as no license at all. Failing closed is the only safe
// direction here: the alternative is a half-read entitlement being carried forward, and
// a license that is missing the activation it needs to ask the shop anything can never
// be confirmed and never be taken away, which is the one state with no way out of it.
export function parseEntitlement(raw: unknown): Result<Entitlement, LicenseProblem> {
  const parsed = Entitlement.safeParse(raw)
  if (!parsed.success) return err({ kind: 'unreadable' })
  return ok(parsed.data)
}

// Whether the shop said this license has run out.
//
// Separate from the parse because it is a question about now rather than about shape,
// and the answer changes while the app is open.
export function hasExpired(entitlement: Entitlement, now: number): boolean {
  return entitlement.expiresAt !== undefined && entitlement.expiresAt <= now
}
