import { useState } from 'react'

import { calendar } from '@/copy'
import type { AssignmentId } from '@/domain/ids'
import type { Assignment } from '@/domain/schema'

import { Button } from '../../components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../../components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { formatDate } from '../../lib/format'

// Naming work the class already has as having been set at this meeting.
//
// The other half of setting work from a lesson, and the commoner half once a year is under
// way: most of what a teacher wants to record against Tuesday's Math is a quiz that is
// already in the gradebook, entered from the Grades tab weeks ago. Without this the only
// way to record it was to make a second copy of it, which is the one outcome worth
// avoiding -- two rows for one quiz, each with half the marks.
//
// The same shape as the standard picker beside it: a popover, a search box, and a list.
// Built as its own component rather than by generalizing that one, because the two rows
// show different things -- a standard is a code and a name, and a piece of work is a title
// and the day it is due -- and a picker that took a render function for its row would be
// harder to read than two thirty-line files.

export function WorkPicker({
  options,
  onPick,
}: {
  // The class's work that is not already named here. Narrowed by the caller, so the list
  // never offers something that is on the lesson already.
  options: readonly Assignment[]
  onPick: (id: AssignmentId) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs" disabled={options.length === 0}>
          {calendar.plan.chooseWork}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder={calendar.plan.findWork} />
          <CommandList>
            <CommandEmpty>{calendar.plan.noWorkMatches}</CommandEmpty>
            <CommandGroup>
              {options.map((a) => (
                <CommandItem
                  key={a.id}
                  // Identified by the piece of work and searched by its title. The note
                  // below says a class has three things called "Quiz 2" over a year, and
                  // that is exactly why the title cannot be what identifies the row: the
                  // list underneath tracks the highlight by this value, so all three lit
                  // up at once and the keyboard attached whichever came first.
                  value={a.id}
                  keywords={[a.title, formatDate(a.dueDate)]}
                  onSelect={() => {
                    onPick(a.id)
                    setOpen(false)
                  }}
                >
                  <span className="truncate">{a.title}</span>
                  {/* The due date, because a class has three things called "Quiz 2" over a
                      year and the date is what tells them apart. */}
                  <span className="text-muted-foreground ml-auto flex-none text-xs tabular-nums">
                    {formatDate(a.dueDate)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
