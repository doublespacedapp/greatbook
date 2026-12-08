'use client'

import * as React from 'react'
import { cn } from 'cn'
import { Tooltip as TooltipPrimitive } from 'radix-ui'

import { usePortalHome } from '../portal-home'

// The card never becomes the thing the pointer is on.
//
// Radix keeps a tooltip open while the pointer is over its content, which is for a card
// holding a link. Nothing here holds one: every card in this app is words to read. Left on,
// it made a hover sticky -- the card is drawn beside what it describes, so on a calendar it
// lands over the next block along, and moving from one block to the next put the pointer
// inside the first block's card instead of on the second. The first stayed open, the second
// never opened, and reading down a column meant swinging the pointer out and back between
// every pair.
//
// disableHoverableContent is the half of it that stops the card holding itself open; the
// pointer-events-none on the content below is the half that stops it swallowing the hover
// meant for whatever is underneath. Both, because either alone leaves one of the two.
function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      disableHoverableContent
      {...props}
    />
  )
}

function Tooltip({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

// A light bordered card, the same surface the grid's cell panel uses, rather than the dark
// inverted chip this came with.
//
// One look for everything the app says on hover. The chip was a second visual language for
// the same job, and it was the wrong one to keep: hover text here is often several lines of
// a teacher's own words -- an assignment title, its standards, a score and what was docked
// from it -- and a dark chip built for three words reads as a notification rather than as
// part of the page.
//
// No arrow. The popover it now matches has none, and on a light surface an arrow has to be
// bordered on two sides or it looks like a notch cut out of the card.
function TooltipContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  const home = usePortalHome()
  return (
    <TooltipPrimitive.Portal container={home}>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'animate-in bg-popover text-popover-foreground fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 pointer-events-none z-50 w-auto max-w-xs origin-(--radix-tooltip-content-transform-origin) rounded-md border p-2 text-xs shadow-md',
          className,
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
