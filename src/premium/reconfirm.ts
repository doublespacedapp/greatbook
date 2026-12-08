import type { LicenseAuthority } from './authority'
import { hasExpired } from './license'
import { type Premium, type PremiumMode, heldLicense } from './mode'

// Asking the shop whether a license is still good, and what to do with each answer.
//
// The asymmetry here is the whole design, and it runs both ways on purpose.
//
// A refusal the app recognizes takes the license away at once. That is the path a refund
// travels, and it is also what bounds a license typed into localStorage by hand: the shop
// never sold it, so the first check that reaches the shop deletes it.
//
// Not being able to reach the shop takes nothing away, for two weeks. A school that
// blocks the shop, a bad wifi morning, a laptop that went home for the holidays -- none
// of those is a teacher doing anything wrong, and none should cost them what they bought.
//
// The grace period is where the two meet. Failing open forever would mean a machine kept
// offline keeps the paid features indefinitely; failing closed at once would punish the
// wrong people. Fourteen days is fair because of what the premium version actually is: both
// paid features are online ones, so a teacher who has not reached the internet in a
// that long has not backed anything up to Drive in that time either. The deadline
// cannot bite somebody who is using what they paid for.

const DAY = 24 * 60 * 60 * 1000

// How long between checks while everything is well.
export const CHECK_EVERY = DAY

// How long a license survives with the shop unreachable.
export const GRACE = 14 * DAY

// When the teacher starts being told. Half the grace, so there is a week of warning
// before anything is lost, and from here the check is tried on every launch rather than
// daily so that the first moment the machine is online it repairs itself.
export const WARN_AFTER = 7 * DAY

// What the interface needs to know, which is not "is it licensed" -- that is premiumOn --
// but whether to say something about it.
export type LicenseStanding =
  // Nothing to say. No license, or one the shop agreed to recently.
  | { kind: 'quiet' }
  // The shop has not been reached for a week. Says how long is left, so the banner can
  // count down rather than nag at one constant volume.
  | { kind: 'needsChecking'; daysLeft: number }

// Takes the license rather than the store, because it only reads and a caller that has
// the value should not have to find a store to ask.
export function standingOf(
  premium: Premium,
  now: number,
  windows: { warnAfter?: number; grace?: number } = {},
): LicenseStanding {
  const warnAfter = windows.warnAfter ?? WARN_AFTER
  const grace = windows.grace ?? GRACE
  const held = heldLicense(premium)
  if (held === undefined) return { kind: 'quiet' }

  const since = now - held.confirmedAt
  if (since < warnAfter) return { kind: 'quiet' }

  // Rounded up, so the last day reads "1 day left" rather than "0 days left" while the
  // features still work.
  const daysLeft = Math.max(0, Math.ceil((grace - since) / DAY))
  return { kind: 'needsChecking', daysLeft }
}

// All reconfirm needs of the premium store: read the license, and write one of the three
// changes. Narrower than the store's own type so that the sandbox's plain store and the
// app's persisted one both satisfy it, and so a test can pass either.
export type PremiumHolder = { getState: () => PremiumMode }

export type ReconfirmDeps = {
  clock?: () => number
  checkEvery?: number
  warnAfter?: number
  grace?: number
}

// Whether it is worth asking the shop at all right now.
//
// Once a day while all is well, and on every launch once the warning has started,
// because at that point reaching the shop is the one thing that puts it right and a
// teacher who has just got back online should not have to wait out the rest of the day.
function dueNow(since: number, checkEvery: number, warnAfter: number): boolean {
  if (since >= warnAfter) return true
  return since >= checkEvery
}

// Ask the shop about the license this computer holds, if it is time to.
//
// Never blocks anything and never throws: it is called in the background while the app
// starts, and everything it can do is either nothing or a write to the premium store.
export async function reconfirm(
  premium: PremiumHolder,
  authority: LicenseAuthority,
  deps: ReconfirmDeps = {},
): Promise<void> {
  const now = (deps.clock ?? (() => Date.now()))()
  const checkEvery = deps.checkEvery ?? CHECK_EVERY
  const warnAfter = deps.warnAfter ?? WARN_AFTER
  const grace = deps.grace ?? GRACE

  const held = heldLicense(premium.getState().premium)
  if (held === undefined) return
  if (!authority.offered()) return

  const since = now - held.confirmedAt

  // A license the shop itself put an end date on. Nothing needs asking: the date has
  // passed, and no answer would change that.
  if (hasExpired(held, now)) {
    premium.getState().clearLicense()
    return
  }

  if (!dueNow(since, checkEvery, warnAfter)) return

  const answer = await authority.validate(held)

  if (answer.isOk()) {
    if (answer.value.status === 'granted') {
      premium.getState().noteConfirmed(now)
      return
    }
    // Withdrawn or disabled at the shop, which is what a refund looks like from here.
    premium.getState().clearLicense()
    return
  }

  switch (answer.error.kind) {
    // The shop has never heard of it. A key that was deleted, or one that was never
    // sold -- a license written in by hand looks exactly like this.
    case 'unknown':
    case 'withdrawn':
      premium.getState().clearLicense()
      return

    // Nothing reached the shop. The license stands until the grace period is out, and the
    // interface starts saying so after a week: see standingOf.
    case 'unreachable':
      if (since >= grace) premium.getState().clearLicense()
      return

    // The four below are answers about redeeming a key rather than about one already
    // redeemed, so none of them should arrive here at all. They are named rather than
    // swept into a default so that a problem added later has to be thought about, and
    // every one of them leaves the license alone: a teacher never loses what they bought
    // to an answer this function did not expect.
    //
    // 'unreadable' would be a key that got past readKey when it was redeemed and does
    // not now; 'allUsedUp' is about activating, and this activation already exists;
    // 'notSignedIn' is asked before a key is redeemed and never after; 'notOffered' is a
    // build with no shop, which is already returned above.
    case 'unreadable':
    case 'allUsedUp':
    case 'notSignedIn':
    case 'notOffered':
      return

    default: {
      const never: never = answer.error
      throw new Error(`Unhandled license problem ${String(never)}`)
    }
  }
}
