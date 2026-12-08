import { common } from '@/copy'

import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'

// A destructive act held until it is agreed to, carrying what to say and what to do.
//
// The act is a closure rather than a description of one, so that agreeing to it does
// exactly what was on the screen when the question was asked, however long the teacher
// took to answer.
export type Erasure = { title: string; body: string; confirm: string; act: () => void }

// The one question the panels ask.
//
// This app does not ask before it destroys things: the act happens and the toast offers
// Undo, which is what src/ui/hooks/use-undo-toast.ts is for. That rule was written for
// losses a teacher can see -- an empty column, a row they can retype -- and this dialog is
// for the one loss they cannot: marking in a class they are not looking at, which goes
// with nothing on the screen to notice going.
//
// So it appears only when there is marking to lose. A class ticked by mistake this
// morning, with nothing recorded in it yet, is dropped without a word.
export function ConfirmErase({
  pending,
  onCancel,
}: {
  pending: Erasure | undefined
  onCancel: () => void
}) {
  return (
    <Dialog
      open={pending !== undefined}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{pending?.title ?? ''}</DialogTitle>
          <DialogDescription>{pending?.body ?? ''}</DialogDescription>
        </DialogHeader>
        <DialogFooter showCloseButton={false}>
          <Button variant="outline" onClick={onCancel}>
            {common.cancel}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              const going = pending
              onCancel()
              going?.act()
            }}
          >
            {pending?.confirm ?? ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
