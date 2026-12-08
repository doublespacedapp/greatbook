import { useState } from 'react'
import { Check } from 'lucide-react'

import { common, count, labeled, type PluralForms } from '@/copy'

import { type Anchor, anchor } from '../tour/anchors'
import { FilterTrigger } from './filter-trigger'
import { HoverHint } from './hover-hint'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

// Generic over the value, so a filter over branded ids hands back branded ids and a call
// site needs no cast to put them back in the store.
export type FilterOption<T extends string = string> = {
  value: T
  label: string
  // What the trigger says when this is the one thing chosen. Defaults to the label, and is
  // given where the label is longer than a trigger has room for: the standards list offers
  // a code and its text, and the trigger shows the code.
  short?: string | undefined
  // Nesting level, for a list that shows a tree.
  indent?: number | undefined
}

// A labeled filter that several things can be chosen in at once, and choosing several
// means any of them.
//
// A teacher comparing two children wants both, and asking them to open the picker twice
// would be asking them to look at one child at a time to answer a question about two. The
// Data table's column pickers have worked this way from the start; this is that behavior
// for the filters every other tab has.
//
// A popover over a command list rather than a Select, for two reasons. A Select is
// single-value by construction -- it closes on a choice and its ARIA says one of these --
// and its list cannot be searched, where a class has thirty children and a framework ninety
// standards. The trigger is FilterTrigger, so it sits beside the app's remaining Select
// filters without reading as a different kind of control.
export function FilterPicker<T extends string>({
  label,
  forms,
  chosen,
  onChange,
  options,
  emptyLabel,
  hover,
  tourAnchor,
}: {
  label: string
  // The word for the things being chosen, for the trigger's count. Plural forms rather
  // than a string, so "1 category" and "2 categories" are the catalog's business.
  forms: PluralForms
  // Empty means every, which is what an untouched filter holds. No sentinel: an empty list
  // is already the unnarrowed answer, and a value standing for "all" is a value a
  // predicate has to remember not to match.
  chosen: readonly T[]
  onChange: (next: readonly T[]) => void
  options: FilterOption<T>[]
  // What the trigger says, and the reset row offers, for the empty list. "All" for a
  // filter, which is what an empty narrowing means.
  //
  // Given only by a picker where the empty list means the other thing: the calendar's
  // overlay draws what is ticked rather than keeping it, so nothing ticked is nothing
  // drawn and the trigger has to say None or read as its own opposite.
  emptyLabel?: string | undefined
  // What the trigger shows on hover. Defaults to the label and what it is set to.
  hover?: string | undefined
  // Which tour stop, if any, points at this filter. Passed in rather than fixed here
  // because the same dropdown is used on several tabs, and given to each filter in a row
  // so a stop can spotlight the row without a wrapper element changing how it wraps.
  tourAnchor?: Anchor | undefined
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  // What the trigger says.
  //
  // The name while one thing is chosen, and the number and the word once several are:
  // three names do not fit in a trigger this wide, and one showing the first and hiding the
  // rest would be a narrowing a teacher cannot see. Nothing chosen reads "All", because the
  // trigger has already said which filter it is and "Every student" beside the word Student
  // says it twice.
  //
  // A single choice the gradebook no longer holds -- a subject deleted while the filter
  // remembered it -- reads as the empty word rather than as its own identifier.
  const empty = emptyLabel ?? common.all
  const one = chosen.length === 1 ? options.find((o) => o.value === chosen[0]) : undefined
  const shown =
    chosen.length === 0
      ? empty
      : chosen.length === 1
        ? (one?.short ?? one?.label ?? empty)
        : count(chosen.length, forms)

  // Kept in the order the options are offered in, so one narrowing has one shape wherever
  // it is read: the selectors are memoized on a key made by stringifying their arguments,
  // and the choice is written to disk. Ticking two subjects bottom-up and top-down is one
  // filter, and it should be one cache entry and one stored value.
  // A choice the options no longer offer keeps its place at the end rather than being
  // dropped: the behavior log offers the children on the roster, and a teacher who has
  // narrowed to a child who since left should not lose that by ticking a second one.
  const rank = (value: T) => {
    const at = options.findIndex((o) => o.value === value)
    return at === -1 ? options.length : at
  }
  const toggle = (value: T) => {
    const next = chosen.includes(value)
      ? chosen.filter((v) => v !== value)
      : [...chosen, value].sort((a, b) => rank(a) - rank(b))
    onChange(next)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      {/* The hover is outermost and the popover trigger is what it wraps, so the tooltip
          clones the popover trigger, which clones the button, and both sets of handlers
          land on the one element a teacher points at. */}
      <HoverHint hint={hover ?? labeled(label, shown)}>
        <PopoverTrigger asChild>
          <FilterTrigger
            label={label}
            shown={shown}
            className="max-w-64"
            {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
          />
        </PopoverTrigger>
      </HoverHint>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-56 p-0"
        align="start"
        side="bottom"
        collisionPadding={8}
      >
        <Command>
          <CommandInput placeholder={label} value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>{common.nothingMatches}</CommandEmpty>
            <CommandGroup>
              {/* The way back to the empty list, which is every record for a filter and
                  nothing drawn for the calendar's overlay -- the same row, saying whichever
                  the picker means. Present only once something has been chosen, so an
                  untouched picker offers no way to undo nothing. */}
              {chosen.length > 0 && (
                <CommandItem
                  value="__every"
                  onSelect={() => {
                    onChange([])
                  }}
                >
                  <span className="text-muted-foreground">{empty}</span>
                </CommandItem>
              )}
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  // Identified by its value and searched by what it says.
                  //
                  // Both, because the list underneath tracks the highlighted row by this
                  // value and labels are not unique -- two children can share a name, two
                  // classes can be called the same thing. Identified by the label, both
                  // rows highlighted at once and the keyboard toggled whichever came
                  // first. keywords is what keeps the teacher's typing matching the words
                  // they can see.
                  value={option.value}
                  keywords={[option.label]}
                  onSelect={() => {
                    toggle(option.value)
                  }}
                  style={{ paddingLeft: `${String(0.5 + (option.indent ?? 0))}rem` }}
                >
                  {/* Wraps rather than being cut short: an option is the thing being
                      chosen, inside a list that is already open. */}
                  <span>{option.label}</span>
                  {chosen.includes(option.value) && <Check className="ml-auto size-4 flex-none" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
