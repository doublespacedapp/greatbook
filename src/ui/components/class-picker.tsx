import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

import { common, copies } from '@/copy'
import type { SectionId } from '@/domain/ids'
import type { Section } from '@/domain/schema'

import { Field } from './field'
import { Command, CommandGroup, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

export type ClassOption = {
  section: Section
  // Why this class cannot hold the work, as a phrase to show beside its name. Absent when
  // it can. Worked out by the panel, which knows what is in the form; see
  // src/domain/copies.ts.
  unavailable?: string | undefined
}

type Props = {
  options: readonly ClassOption[]
  chosen: readonly SectionId[]
  onChange: (ids: SectionId[]) => void
  // What the field above the control is called. The shared noun by default, and a phrase
  // where the noun alone would be ambiguous -- see schedule.nothing.inClasses.
  label?: string | undefined
}

// Which classes hold one piece of work, under the name in the panel that describes it.
//
// A dropdown rather than a row of checkboxes, and not the Select the rest of the panel
// uses, because a Select holds one value. This is a Popover over a Command list, which is
// the shape the standard picker already uses. Two things differ from that one: it stays
// open, because choosing three classes should not be three trips; and the trigger reads as
// the field's value rather than as a button, so it sits in the column of dropdowns above
// and below it without looking like a different kind of control.
//
// Absent entirely for a teacher with one class. There is no question to ask them, and a
// control that can only say one thing is worse than no control.
export function ClassPicker({ options, chosen, onChange, label = common.classes }: Props) {
  const [open, setOpen] = useState(false)
  if (options.length < 2) return null

  const names = options.filter((o) => chosen.includes(o.section.id)).map((o) => o.section.name)
  const toggle = (id: SectionId) => {
    if (!chosen.includes(id)) {
      onChange([...chosen, id])
      return
    }
    // The last one stays. Work in no class at all is not something this app can hold, and
    // the row says so rather than the press doing nothing unexplained.
    if (chosen.length === 1) return
    onChange(chosen.filter((x) => x !== id))
  }

  return (
    <Field label={label}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="border-input dark:bg-input/30 dark:hover:bg-input/50 focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px]"
          >
            <span className="truncate">{copies.chosen(names)}</span>
            <ChevronDown className="size-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0" align="start">
          <Command>
            <CommandList>
              <CommandGroup>
                {/* Only past a few classes, and only All: None is not on offer, because the
                  last class cannot come out. */}
                {options.length > 3 && (
                  <CommandItem
                    // A sentinel rather than the word, so a class actually called "All
                    // classes" cannot share this row's identity. See the class rows below.
                    value="__all"
                    keywords={[common.all]}
                    onSelect={() => {
                      onChange(
                        options.filter((o) => o.unavailable === undefined).map((o) => o.section.id),
                      )
                    }}
                  >
                    <Check className="opacity-0" />
                    {common.all}
                  </CommandItem>
                )}
                {options.map(({ section, unavailable }) => {
                  const on = chosen.includes(section.id)
                  // The last class stays, and the row is simply not pressable. It used to say
                  // why underneath, which spent a line of every class list on a rule a
                  // teacher meets once and cannot break by accident: the only way to reach it
                  // is to press the one row already ticked, and nothing happens.
                  const held = on && chosen.length === 1
                  const reason = unavailable
                  return (
                    <CommandItem
                      key={section.id}
                      // Identified by the class and searched by its name: two classes can
                      // be called the same thing, and identified by the name both rows
                      // highlighted at once and the keyboard toggled whichever came first.
                      value={section.id}
                      keywords={[section.name]}
                      disabled={held || reason !== undefined}
                      onSelect={() => {
                        toggle(section.id)
                      }}
                    >
                      <Check className={on ? 'opacity-100' : 'opacity-0'} />
                      {/* The reason under the name, not beside it. Side by side, a class
                          named anything real and a reason of any length were both cut off
                          and neither could be read. */}
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{section.name}</span>
                        {reason !== undefined && (
                          <span className="text-muted-foreground text-xs">{reason}</span>
                        )}
                      </span>
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </Field>
  )
}
