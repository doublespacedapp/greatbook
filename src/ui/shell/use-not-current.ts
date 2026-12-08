import { settings, shell } from '@/copy'
import type { Destination, PlaceKind } from '@/store'

import { useDestinations } from '../app-context'

// Whether a copy kept somewhere else has stopped being current, and what to say about it.
//
// Apart from the banner that shows it for the reason every banner has a hook: banners.tsx
// has to know whether this has anything to say before it renders anything.
//
// This is the banner that did not exist. A copy that was behind said "Saving shortly" in
// Settings for as long as it stayed behind, which could be all afternoon, and a copy whose
// sign-in had run out said two red words in the top bar that faded in and out. Teachers
// did not see either, marked all day into one computer, and found none of it on the other.

export type NotCurrentNotice = {
  where: PlaceKind
  text: string
  // What the button does, which follows from why the copy stopped.
  action: 'signIn' | 'allowAgain' | 'tryAgain' | 'update' | undefined
}

// The same shape as the time in the messages Drive's own refusals give.
function when(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime())
    ? at
    : date.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })
}

export function notCurrentFor(
  kept: readonly Destination[],
  waiting: readonly { where: PlaceKind }[],
): NotCurrentNotice | undefined {
  // A place not being kept at all for want of a sign-in. Said even while another copy is
  // being kept, which the banner about the gradebook being only in this browser does not.
  for (const one of waiting) {
    if (one.where !== 'drive') continue
    return {
      where: one.where,
      text: shell.notCurrent.signIn(settings.copies.placeName(one.where)),
      action: 'allowAgain',
    }
  }

  for (const one of kept) {
    const place = settings.copies.placeName(one.where)
    const status = one.status
    if (status.kind === 'needsYou') {
      // Settled by the notice that offers the choice, which is ranked above this.
      if (status.problem.kind === 'conflict' || status.problem.kind === 'differentGradebook') {
        continue
      }
      if (status.problem.kind === 'newerVersion') {
        return { where: one.where, text: shell.notCurrent.newerVersion(place), action: 'update' }
      }
      const since =
        status.behindSince === undefined
          ? shell.notCurrent.latest(place)
          : shell.notCurrent.since(place, when(status.behindSince))
      return {
        where: one.where,
        text: `${since} ${status.problem.message}`,
        action: status.problem.kind === 'unavailable' && one.canSignInAgain ? 'signIn' : 'tryAgain',
      }
    }
    if (status.stalled !== true) continue
    if (status.kind === 'upToDate') {
      return { where: one.where, text: shell.notCurrent.cannotCheck(place), action: 'tryAgain' }
    }
    const since = status.behindSince
    if (status.why === 'offline') {
      return {
        where: one.where,
        text:
          since === undefined
            ? shell.notCurrent.latest(place)
            : shell.notCurrent.offline(place, when(since)),
        action: undefined,
      }
    }
    return {
      where: one.where,
      text:
        since === undefined
          ? shell.notCurrent.latest(place)
          : shell.notCurrent.since(place, when(since)),
      // Not a sign-in, because nothing here says one ran out. If one did, trying again
      // refreshes it from the refresh token without a sign-in: see google-auth.
      action: 'tryAgain',
    }
  }
  return undefined
}

export function useNotCurrent(): NotCurrentNotice | undefined {
  const kept = useDestinations((s) => s.kept)
  const waiting = useDestinations((s) => s.needsPermission)
  return notCurrentFor(kept, waiting)
}
