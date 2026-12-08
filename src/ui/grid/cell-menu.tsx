import { useState } from 'react'

import { common, grid } from '@/copy'
import type { AssignmentId, StudentId } from '@/domain/ids'
import type { Score } from '@/domain/schema'
import { actions } from '@/store'

import { useCommit } from '../app-context'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu'
import { Textarea } from '../components/ui/textarea'

export type CellMenuTarget = {
  studentId: StudentId
  assignmentId: AssignmentId
  studentName: string
  assignmentTitle: string
  score: Score | undefined
  x: number
  y: number
}

type Props = {
  target: CellMenuTarget | null
  onClose: () => void
  // Asked to write a comment on the cell. The dialog is CommentDialog below, opened by
  // whoever holds the menu, so the toolbar's Comment button opens the same one.
  onComment: (target: CellMenuTarget) => void
}

// Right-click on a cell: late, missing, excused, clear, and a comment. Everything the
// keyboard shortcuts do, for the mouse.
//
// The menu is anchored to a zero-size element parked at the click point, so Radix has
// a real trigger to position against and to return focus to. It is deliberately not
// modal: a modal menu takes pointer events away from the rest of the page, and any
// hiccup closing it leaves the app unclickable.
export function CellMenu({ target, onClose, onComment }: Props) {
  const commit = useCommit()

  const mark = (t: CellMenuTarget, status: Score['status'] | 'clear') => {
    commit((d, at) => {
      actions.applyScoreInput(
        d,
        t.studentId,
        t.assignmentId,
        status === 'clear' ? { kind: 'clear' } : { kind: 'set', status },
        at,
      )
    })
  }

  return (
    <>
      <DropdownMenu
        open={target !== null}
        modal={false}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <DropdownMenuTrigger asChild>
          <span
            aria-hidden="true"
            tabIndex={-1}
            className="pointer-events-none fixed block size-0"
            style={{ left: target?.x ?? 0, top: target?.y ?? 0 }}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {target !== null && (
            <>
              <div className="text-muted-foreground truncate px-2 py-1.5 text-xs">
                {grid.cellMenu.target(target.studentName, target.assignmentTitle)}
              </div>
              <DropdownMenuCheckboxItem
                checked={target.score?.late ?? false}
                onCheckedChange={(on) => {
                  commit((d, at) => {
                    actions.setLate(d, target.studentId, target.assignmentId, on, at)
                  })
                }}
              >
                {grid.cellMenu.late}
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  mark(target, { kind: 'missing' })
                }}
              >
                {grid.cellMenu.missing}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  mark(target, { kind: 'excused' })
                }}
              >
                {grid.cellMenu.excused}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  mark(target, 'clear')
                }}
              >
                {grid.cellMenu.clear}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {/* Offered only where there is a mark to hang it on.

                  A comment lives on the score row, so an empty cell has nowhere to put
                  one -- and the dialog opened all the same, took what the teacher typed
                  and dropped it: setLate(false) declines to make a row, so
                  setScoreComment finds none and returns, and the dialog closes with no
                  toast and nothing written. Not even an undo step, since neither action
                  reaches touch.

                  Disabled rather than making the row, because the only statuses a row can
                  have are scored, missing and excused. Writing missing to hold a comment
                  would send the cell through normalizeMissing and move the child's grade,
                  which is a worse answer than the one it replaces. */}
              <DropdownMenuItem
                disabled={target.score === undefined}
                onSelect={() => {
                  if (target.score === undefined) return
                  onComment(target)
                }}
              >
                {target.score?.comment === undefined
                  ? grid.cellMenu.addComment
                  : grid.cellMenu.editComment}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

// The comment on one score, in a dialog. Opened from the cell menu and from the Comment
// button in the toolbar.
//
// Mounted only while it is open, and keyed by its cell by the caller, so the box starts
// from the comment that cell has now.
export function CommentDialog({
  target,
  onClose,
}: {
  target: CellMenuTarget
  onClose: () => void
}) {
  const commit = useCommit()
  const [comment, setComment] = useState(target.score?.comment ?? '')
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {grid.cellMenu.commentTitle(target.studentName, target.assignmentTitle)}
          </DialogTitle>
        </DialogHeader>
        <Textarea
          value={comment}
          autoFocus
          className="min-h-24"
          onChange={(e) => {
            setComment(e.target.value)
          }}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common.cancel}
          </Button>
          <Button
            onClick={() => {
              // The dialog is only reachable for a cell that has a mark, so the row is
              // there to write to.
              commit((d, at) => {
                actions.setScoreComment(d, target.studentId, target.assignmentId, comment, at)
              })
              onClose()
            }}
          >
            {common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
