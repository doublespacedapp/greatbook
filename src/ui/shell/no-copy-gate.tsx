import { useState } from 'react'

import { shell } from '@/copy'

import { useEarlierCopies } from '../app-context'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'

// What stops a replacement while a copy of the gradebook could not be kept before it.
//
// A restore, or work taken up from another computer, keeps a copy of what is here first.
// When that copy cannot be written -- the folder is full or gone, or the browser wants
// permission again -- the replacement waits here rather than going ahead with nothing
// behind it, which it used to do without a word. The copy was tried twice before this
// appears, so a folder busy for a moment never shows it.
//
// A dialog that cannot be dismissed rather than a screen in place of the app, because it
// can come from anywhere, including from inside another dialog: the restore in Settings
// is asked from one. Radix stacks a dialog opened over another one, where a plain overlay
// underneath the first would be a screen nobody could press.
export function NoCopyGate() {
  const noCopy = useEarlierCopies((s) => s.noCopy)
  const tryAgain = useEarlierCopies((s) => s.tryAgain)
  const goAheadAnyway = useEarlierCopies((s) => s.goAheadAnyway)
  const [busy, setBusy] = useState(false)

  return (
    <Dialog open={noCopy !== undefined}>
      <DialogContent
        showCloseButton={false}
        // Only the two answers end it: Escape or a click beside it would leave the
        // replacement waiting on a question nobody can see any more.
        onEscapeKeyDown={(e) => {
          e.preventDefault()
        }}
        onInteractOutside={(e) => {
          e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{shell.noCopyGate.heading}</DialogTitle>
          <DialogDescription>{shell.noCopyGate.body(noCopy?.message ?? '')}</DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">{shell.noCopyGate.ifYouGoOn}</p>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={goAheadAnyway}>
            {shell.noCopyGate.goAhead}
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void tryAgain().finally(() => {
                setBusy(false)
              })
            }}
          >
            {shell.noCopyGate.tryAgain}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
