import { license } from '@/copy'
import type { LicenseStanding } from '@/premium/reconfirm'

// The premium version needs the internet once in a while, and has not had it.
//
// There is no button, and that is deliberate rather than an omission: the one thing that
// puts this right is the computer being online, which the app checks for by itself on
// every launch once this appears. A button saying "check now" would do nothing a teacher
// could not do by connecting, and would imply the app was waiting to be told.
//
// It counts down instead of repeating one sentence, because a week of the same words is
// a week of being ignored, and the last few days are when it matters.
export function LicenseCheckingBanner({ standing }: { standing: LicenseStanding }) {
  if (standing.kind === 'quiet') return null

  return (
    <div
      className="bg-accent flex h-9 flex-none items-center gap-3 border-b px-4 text-sm print:hidden"
      role="status"
    >
      <span>{license.needsChecking.inDays(standing.daysLeft)}</span>
      <span className="text-muted-foreground">{license.needsChecking.willReconnect}</span>
    </div>
  )
}
