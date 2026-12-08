import { common, shell } from '@/copy'

import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'

// Something about to throw away a tab the teacher left with work open on it, held until
// they have said what they want.
//
// A kept tab is off the screen, so what is open on it is the one thing in this app a
// teacher can lose without seeing it go. Two things throw a kept tab away -- changing
// class, and switching the tab off -- and each asks this first. Neither asks anything when
// no tab was left unfinished.
export type Leaving = {
  // The tab with the work on it, by the word the bar uses.
  tab: string
  // What doing it anyway costs, and the word for doing it.
  body: string
  confirm: string
  // Each a closure, so the answer does what was on the screen when the question was
  // asked.
  goBack: () => void
  act: () => void
}

export function AskBeforeLeaving({
  pending,
  onDone,
}: {
  pending: Leaving | undefined
  onDone: () => void
}) {
  const answer = (act: (() => void) | undefined) => () => {
    onDone()
    act?.()
  }
  return (
    <Dialog
      open={pending !== undefined}
      onOpenChange={(open) => {
        if (!open) onDone()
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {pending === undefined ? '' : shell.keptTab.leaving.title(pending.tab)}
          </DialogTitle>
          <DialogDescription>{pending?.body ?? ''}</DialogDescription>
        </DialogHeader>
        <DialogFooter showCloseButton={false}>
          <Button variant="outline" onClick={onDone}>
            {common.cancel}
          </Button>
          <Button variant="destructive" onClick={answer(pending?.act)}>
            {pending?.confirm ?? ''}
          </Button>
          {/* Last, and the plain one: going to look is the answer that loses nothing. */}
          <Button onClick={answer(pending?.goBack)}>
            {pending === undefined ? '' : shell.keptTab.leaving.goBack(pending.tab)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
