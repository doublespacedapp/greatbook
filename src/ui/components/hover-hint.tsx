import { cn } from 'cn'

import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

// What the app says on hover, everywhere.
//
// This exists because the same job was being done three ways: a native `title` attribute in
// fifty-one places, the Radix tooltip in two, and the grid's own panel. The native ones are
// what forced the change -- the browser draws them, so nothing about their size, color,
// delay or wrapping is the app's to decide, and they never appear on a touchscreen at all.
//
// One or several lines. A hover that has to say more than one thing says it on more than one
// line rather than running the parts together with separators, which is what a native title
// left the app doing: the assignment header joined six facts with newlines and hoped, and
// the score cell joined its parts with middots because a title cannot break a line.
export function HoverHint({
  hint,
  body,
  wrapper = false,
  wrapperClassName,
  side,
  children,
}: {
  // Undefined renders the child alone, with no hover and no wrapper. Most of these are
  // conditional -- a cell with no comment, an assignment with no standards -- and a card
  // holding nothing is worse than no card.
  hint: string | readonly string[] | undefined
  // For the one hover whose content is figures rather than sentences: a score, which the
  // grid's panel also draws and has to match. Wins over `hint` when both are given; pass
  // `hint` for everything else, because words are what a hover usually carries and a
  // component that took only nodes would invite markup into every call site.
  body?: React.ReactNode
  // Renders a span around the child to catch the pointer, for a control that may be
  // disabled. A disabled button or input has `disabled:pointer-events-none`, so it never
  // reports a hover and the card would never open.
  //
  // Only for a hover that names the control, like the arrow on Undo. Where the hover is
  // the explanation of *why* the control is off, the sentence belongs on the screen -- see
  // PaidOnly, which says why.
  wrapper?: boolean
  // Classes for that wrapper span, for the one thing the child cannot decide for itself:
  // where it sits in the layout around it. The span is what the grid or the flex row
  // actually holds, so a placement left on the child inside it lands on nothing -- which
  // is how a column of row actions came to sit off-center in the track reserved for it.
  //
  // The child keeps its own copy of the class, because a hint that is conditional renders
  // the child alone and then the child is the item being placed.
  wrapperClassName?: string | undefined
  side?: 'top' | 'right' | 'bottom' | 'left'
  children: React.ReactNode
}) {
  const lines = typeof hint === 'string' ? [hint] : hint
  if (body === undefined && (lines === undefined || lines.length === 0)) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {wrapper ? (
          <span className={cn('inline-flex', wrapperClassName)}>{children}</span>
        ) : (
          children
        )}
      </TooltipTrigger>
      <TooltipContent {...(side === undefined ? {} : { side })}>
        {/* One element per line, rather than one string with breaks in it, so a line is a
            decision about what belongs together rather than wherever the width ran out.
            The same reasoning as the grid panel's rows.

            break-words because the card is capped at max-w-xs and a file path is one long
            token with nothing to break at: a Windows path ran straight out through the
            border. The lines that are sentences are unaffected, having spaces of their
            own to wrap at. */}
        {body ?? (
          <div className="flex flex-col gap-1 break-words">
            {(lines ?? []).map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  )
}
