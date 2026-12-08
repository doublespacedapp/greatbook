import { useState } from 'react'

import { shell } from '@/copy'

import { useDestinations, usePrefs } from '../app-context'
import { Button } from '../components/ui/button'
import type { KeptOnlyHereNotice } from './use-kept-only-here'

// The one thing the app cannot put right by itself: the gradebook is not being kept
// anywhere except this browser.
//
// Not the same as the reminder about backups, which is about the copies of it. This is
// about the gradebook, it is the reason the app asks for a file before a teacher starts,
// and it exists because that question can come undone afterwards -- a browser can
// withdraw permission to a file between one opening and the next, and a teacher can turn
// a place off. Either way what is on screen goes on saying "Saved", truthfully, about a
// copy that only this browser holds.
export function KeptOnlyHereBanner({ notice }: { notice: KeptOnlyHereNotice }) {
  const allowAgain = useDestinations((s) => s.allowAgain)
  const turnOn = useDestinations((s) => s.turnOn)
  const offered = useDestinations((s) => s.offered)
  const setNoticeDismissed = usePrefs((p) => p.setKeptOnlyHereNoticeDismissed)
  const [dismissed, setDismissed] = useState(false)

  if (dismissed) return null

  const wave = () => {
    setDismissed(true)
    if (notice.forGood) setNoticeDismissed(true)
  }

  const asking = notice.allowAgainFor

  return (
    <div
      className="bg-accent flex h-9 flex-none items-center gap-3 border-b px-4 text-sm print:hidden"
      role="status"
    >
      <span>{notice.text}</span>
      {asking !== undefined ? (
        <Button
          size="xs"
          onClick={() => {
            void allowAgain(asking)
          }}
        >
          {shell.keptOnlyHere.allowAgain}
        </Button>
      ) : (
        offered.includes('deviceFile') && (
          <Button
            size="xs"
            onClick={() => {
              void turnOn('deviceFile')
            }}
          >
            {shell.keptOnlyHere.chooseAFile}
          </Button>
        )
      )}
      <Button size="xs" variant="ghost" onClick={wave}>
        {shell.later}
      </Button>
    </div>
  )
}
