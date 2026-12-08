import { useState } from 'react'

import { shell } from '@/copy'
import type { AllowedAgain } from '@/store'

import { useDestinations, useGradebook } from '../app-context'
import { Button } from '../components/ui/button'

// The screen before editing, while the copy in Google Drive has not been brought in.
//
// A teacher opening the browser app used to land straight in their gradebook with Drive
// quietly parked for want of a sign-in, looking at this computer's copy as though it were
// the latest. When it was not, they marked into it for an afternoon and met a merge, or a
// choice between two gradebooks, the next time the two copies met.
//
// Shown only when there is something to be done about it: Drive is waiting on a sign-in
// and the computer is online. Offline, a sign-in cannot happen, so the banner under the top
// bar says what is going on instead. And not on an ordinary launch: a refresh token kept
// from the last sign-in gets Drive silently, so this appears only with none kept, or one
// Google has stopped accepting.
//
// The click on the button leaves this page for Google's sign-in and comes back to it, and
// the sign-in finishes on the way back: see finishBrowserSignIn. The way past it lasts
// until the app is next opened, the same as every other "for now" in the app.

function when(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime())
    ? at
    : date.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })
}

// What to say after a press that left the screen up. Nothing when the copy was brought
// in, because then the screen goes by itself.
function afterTrying(outcome: AllowedAgain): { line: string; why?: string } | undefined {
  switch (outcome.kind) {
    case 'notGiven':
      return { line: shell.driveGate.didNotSignIn }
    case 'notBroughtIn':
      return {
        line: shell.driveGate.notBroughtIn,
        ...(outcome.problem === undefined ? {} : { why: outcome.problem.message }),
      }
    case 'broughtIn':
    case 'nothingWaiting':
      return undefined
    default: {
      const never: never = outcome
      throw new Error(`Unhandled outcome ${String(never)}`)
    }
  }
}

export function DriveGate({ onUseThisCopy }: { onUseThisCopy: () => void }) {
  const allowAgain = useDestinations((s) => s.allowAgain)
  const gradebook = useGradebook()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ line: string; why?: string } | undefined>(undefined)

  const bringIn = () => {
    setBusy(true)
    setSaid(undefined)
    void allowAgain('drive')
      .then((outcome) => {
        setSaid(afterTrying(outcome))
      })
      .finally(() => {
        setBusy(false)
      })
  }

  return (
    <div className="bg-background text-foreground h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="bg-card w-full max-w-2xl rounded border p-7" role="alertdialog">
          <h1 className="text-lg font-medium">{shell.driveGate.heading}</h1>
          <p className="text-muted-foreground mt-3 text-sm">
            {shell.driveGate.body(when(gradebook.meta.updatedAt))}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button disabled={busy} onClick={bringIn}>
              {shell.driveGate.bringIn}
            </Button>
            <Button variant="outline" disabled={busy} onClick={onUseThisCopy}>
              {shell.driveGate.workHere}
            </Button>
          </div>
          {said !== undefined && !busy && (
            <div className="text-muted-foreground mt-4 text-sm" role="status">
              <p>{said.line}</p>
              {said.why !== undefined && <p className="mt-1">{said.why}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
