import { Pencil, Plus, Trash2 } from 'lucide-react'

import { common } from '@/copy'

import { HoverHint } from './hover-hint'
import { Button } from './ui/button'

// The two things a row offers: change it, or take it away. Every list in the app has
// them, and before this they were a word on some screens and a picture on others, so the
// behaviors list and the benchmarks list — the same shape of screen — disagreed.
//
// A picture, because these sit at the end of a row that is already full of the teacher's
// own words, and a word here competes with the name of the thing it acts on. The name is
// on the label a screen reader reads and on the hover, so nothing is lost by not
// printing it.
//
// The hover carries a wrapper, because a button that is switched off reports no hover of
// its own and these do switch off. Where the button is off for good -- the last row of a
// list that has to keep one -- there is nothing to say and no hover is offered.

export function EditAction({
  label,
  onClick,
  className,
  tabIndex,
}: {
  // What is being edited, as the teacher would say it: "Quarter 1", "Left the room".
  label: string
  onClick: () => void
  className?: string
  // Left alone everywhere but the lists grid, where the whole table is one stop on the way
  // through the page and the cells are walked with the arrow keys instead. A pencil inside
  // such a grid that kept its own stop would put a class's worth of them between the table
  // and whatever follows it. Passed in rather than decided here, because every other list
  // in the app reaches its pencil by Tab and should go on doing so.
  tabIndex?: number
}) {
  return (
    <HoverHint hint={common.editThing(label)}>
      <Button
        variant="ghost"
        size="icon-sm"
        className={className}
        aria-label={common.editThing(label)}
        tabIndex={tabIndex}
        onClick={onClick}
      >
        <Pencil />
      </Button>
    </HoverHint>
  )
}

// Adding something beneath the row, rather than to the list the row is in. Only the
// standards tree has this, but it belongs with the other two: it sits in the same strip
// at the end of the same row and would otherwise be the one word among pictures.
export function AddUnderAction({
  label,
  onClick,
  className,
}: {
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <HoverHint hint={common.addStandardUnder(label)}>
      <Button
        variant="ghost"
        size="icon-sm"
        className={className}
        aria-label={common.addStandardUnder(label)}
        onClick={onClick}
      >
        <Plus />
      </Button>
    </HoverHint>
  )
}

export function RemoveAction({
  label,
  blocked,
  disabled = false,
  onClick,
  className,
}: {
  label: string
  // Why this one will not go, when it will not. A row holding work keeps its button and
  // says what is in the way, rather than showing nothing to press.
  blocked?: string
  // For the last row of a list that has to keep one. There is nothing to explain and
  // nothing to press.
  disabled?: boolean
  onClick: () => void
  className?: string
}) {
  const name = blocked ?? common.removeThing(label)
  return (
    // Nothing on hover once the button is off for good: by the rule above, a disabled one
    // has nothing to explain, and a card that opened over it would be saying "Remove
    // Quarter 1" about a button that will not.
    <HoverHint hint={disabled ? undefined : name} wrapper wrapperClassName={className}>
      <Button
        variant="ghost"
        size="icon-sm"
        className={className}
        aria-label={name}
        disabled={disabled}
        onClick={onClick}
      >
        {/* A blocked button is still pressable and still says why, so it is dimmed here to
            look different from one that will act. A disabled one is dimmed already. */}
        <Trash2 className={blocked !== undefined && !disabled ? 'opacity-40' : undefined} />
      </Button>
    </HoverHint>
  )
}
