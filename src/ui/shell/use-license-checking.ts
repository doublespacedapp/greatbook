import { useState } from 'react'

import { type LicenseStanding, standingOf } from '@/premium/reconfirm'

import { usePremium } from '../app-context'

// Whether a license has gone long enough without being checked to say so, and how long
// is left. Apart from the banner that shows it because only one banner is ever shown, and
// banners.tsx has to know whether this has anything to say before it renders anything.
//
// Says nothing for the first week, which is the point: a teacher offline for a few days
// is an ordinary week, not a problem, and a banner that appeared every time somebody
// worked at home would be wallpaper by the time it mattered.
export function useLicenseChecking(clock?: () => number): LicenseStanding | undefined {
  const premium = usePremium((p) => p.premium)

  // Read once, when the app opens, rather than on every render.
  //
  // Not only because reading a clock while rendering is impure: the number is a countdown
  // in days, and a value that moved between renders could show a different number of days
  // left each time something unrelated redrew the shell. Once a launch is the right
  // granularity for two weeks, and the check that would change the answer only runs at
  // launch anyway.
  const [now] = useState(() => (clock ?? Date.now)())

  const standing = standingOf(premium, now)
  return standing.kind === 'quiet' ? undefined : standing
}
