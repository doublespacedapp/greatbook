import { cn } from 'cn'
import { ChevronDown } from 'lucide-react'

// What opens a filter whose list is not a Select's.
//
// Dressed as the dropdown every tab filters with. Not a Button, whose outline is heavier
// and whose chevron points both ways: these sit beside the app's own Select triggers, and a
// control that is nearly the same as the one next to it reads as a mistake.
//
// Its own file because the classes are SelectTrigger's own, copied out of the vendored
// select.tsx -- a Popover trigger cannot be a Radix Select trigger, so the only way to look
// the same is to say the same thing. One copy that two controls share, rather than a copy
// per control: the Data table's column pickers and the tabs' filter pickers both open this
// way, and a third hand-copy tracking a vendored file is the one that would drift.
export function FilterTrigger({
  label,
  shown,
  className,
  ...props
}: React.ComponentProps<'button'> & {
  label: string
  // What the filter is currently set to. The dominant half; the label is the recessive
  // one, which is how every other filter in the app reads.
  shown: string
}) {
  return (
    <button
      type="button"
      data-size="sm"
      // The label alone, not the label and the value. A screen reader reads the button's
      // contents after its name, so carrying the value into the name says it twice.
      aria-label={label}
      className={cn(
        'border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50 flex h-8 w-fit items-center justify-between gap-1.5 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] [&_svg]:pointer-events-none',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="text-muted-foreground">{label}</span>
        {/* "All" is not dimmed for being the unnarrowed answer: it is still the answer. */}
        <span className="truncate">{shown}</span>
      </span>
      <ChevronDown className="size-4 flex-none opacity-50" aria-hidden />
    </button>
  )
}
