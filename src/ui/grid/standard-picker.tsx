import { useState } from 'react'

import { grid } from '@/copy'
import type { StandardId } from '@/domain/ids'

import { Button } from '../components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'

export function StandardPicker({
  options,
  onPick,
  disabled,
}: {
  // indent is how deep the standard sits, so one that holds others reads as the heading of
  // what is under it. Any of them can be picked, whichever level it is at.
  options: { id: StandardId; code?: string | undefined; label: string; indent?: number }[]
  onPick: (id: StandardId) => void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const anyCode = options.some((o) => o.code !== undefined)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs" disabled={disabled || options.length === 0}>
          {grid.standardPicker.add}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder={grid.standardPicker.search} />
          <CommandList>
            <CommandEmpty>{grid.standardPicker.none}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.id}
                  // Identified by the standard and searched by its code and its words. A
                  // framework re-imported under codes it already had is two rows reading
                  // the same, and identified by the text both would highlight at once.
                  value={o.id}
                  keywords={o.code === undefined ? [o.label] : [o.code, o.label]}
                  onSelect={() => {
                    onPick(o.id)
                    setOpen(false)
                  }}
                >
                  {/* The column for codes is there when any standard on offer has one, so
                      the names line up, and gone when none does. */}
                  {anyCode ? (
                    <span
                      className="text-muted-foreground w-24 flex-none text-xs tabular-nums"
                      style={{ marginLeft: (o.indent ?? 0) * 12 }}
                    >
                      {o.code}
                    </span>
                  ) : (
                    <span className="flex-none" style={{ width: (o.indent ?? 0) * 12 }} />
                  )}
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
