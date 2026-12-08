import { calendar, common } from '@/copy'

import { Button } from '../components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '../components/ui/popover'
import type { DropHow } from './bulk-delete'

// What to do with the blocks a teacher has picked out, asked at the blocks themselves.
//
// There is nothing else on screen about a selection: no bar, no count, no buttons. It had
// all three for a while, over the top of the week, and they were furniture in front of the
// thing being read -- a strip that appeared and pushed the grid down the moment a teacher
// swept, to tell them in words what the rings on the blocks were already telling them.
//
// So the selection shows as rings and the verbs are the two a teacher already has: the
// Delete key and the right-click. Both end here, and both give this menu a point to open
// at -- the pointer for one, the first picked block for the other. A question about a block
// is asked on the block; asked from the corner of the screen it is a question about nothing
// the eye is on.
export function BlockMenu({
  at,
  count,
  asks,
  onClose,
  onDrop,
}: {
  // Where to open, and whether to open at all: null is closed.
  at: { readonly x: number; readonly y: number } | null
  count: number
  // Whether the four answers are worth asking for: they are about which turns of a
  // repeating block are meant, so a selection of one-offs is deleted outright.
  asks: boolean
  onClose: () => void
  onDrop: (how: DropHow) => void
}) {
  return (
    <Popover
      open={at !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      {/* A zero-size span parked at the point, which is how the grades grid puts a menu
          where the pointer is -- see cell-menu. An anchor rather than a trigger, because
          nothing here is pressable: the key and the block open it. */}
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed block size-0"
          style={{ left: at?.x ?? 0, top: at?.y ?? 0 }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="flex w-72 flex-col items-stretch gap-1 p-2"
        // The pointer is over a block when this opens, and letting the focus go to the first
        // row would scroll the week to it.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
        }}
      >
        <p className="text-muted-foreground px-1 pb-1 text-xs">
          {calendar.panel.removeChosen(count)}
        </p>
        {(asks
          ? ([
              ['skipIt', calendar.panel.justThisOne],
              ['moveTheRest', calendar.panel.moveTheRest],
              ['endItHere', calendar.panel.endItHere],
              ['allOfIt', calendar.panel.allOfIt],
            ] as const)
          : // Nothing in the selection repeats, so the four readings are four doors into one
            // room. One row, saying the one thing they would all have done.
            ([['skipIt', common.delete]] as const)
        ).map(([how, said]) => (
          <Button
            key={how}
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={() => {
              onDrop(how)
            }}
          >
            {said}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
