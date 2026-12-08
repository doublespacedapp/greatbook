import { useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'

import { common } from '@/copy'

import { Button } from './ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

// icon is whatever the caller wants shown beside the name -- a behavior's kind dot, and
// nothing at all for an antecedent or a contact method. A node rather than a kind, so this
// control knows nothing about behaviors and cannot grow to know about contacts either.
export type NameOption = { id: string; name: string; icon?: React.ReactNode }

// What the add rows offer when more than one kind of thing can be added under the typed
// name. A behavior needs its kind before it can exist, so it passes two; everything else
// passes none and gets the single plain row.
export type AddChoice = { key: string; label: string; icon?: React.ReactNode }

type Props = {
  options: NameOption[]
  value: string | undefined
  placeholder: string
  // What the control is called, where the placeholder does not say it. The field's label
  // sits above the trigger and cannot be tied to it the way a label is tied to an input,
  // so a panel holding several of these names each one here. Left out where the
  // placeholder already reads as the name of the thing.
  label?: string | undefined
  onPick: (id: string | undefined) => void
  // The typed name, and which add row was chosen where the caller offered a choice.
  //
  // Absent for a list nothing can be added to from here: the roster is set up under Setup,
  // so a picker over it offers what the class has and no way to invent a child. That
  // picker shows no add row at all rather than one that does nothing.
  onAdd?: ((name: string, choice: string | undefined) => void) | undefined
  addChoices?: AddChoice[]
  // A field the record does not have to fill in offers a way back to none. A field it does
  // is not clearable, because there would be nothing to save.
  clearable?: boolean
  // Open as soon as it is drawn, for a caller that is already an answer to "the teacher
  // asked to change this". The Lists grid draws a cell's value as text with a pencil beside
  // it, so by the time this exists the teacher has pressed the pencil -- and a picker that
  // then had to be pressed again would make every edit two clicks.
  //
  // Off everywhere else, where the picker is a field sitting in a panel and opening itself
  // would be a popover nobody asked for.
  autoOpen?: boolean
  // Called every time the popover shuts, however it shut: a pick, Escape, a press outside,
  // or the focus going elsewhere. For a caller that put this picker where a value used to
  // be, closing is the end of the edit, and a pick is only one of the ways that happens.
  onClose?: (() => void) | undefined
}

// One control for "choose from the list" and "add a new one", because the teacher filling
// this in cannot be asked which they meant before they have started typing.
//
// The add row appears only once what has been typed matches nothing, and it repeats the
// text back, so adding is something a teacher does on purpose rather than something that
// happens to them when they misspell a name they already have.
export function NamePicker({
  options,
  value,
  placeholder,
  label,
  onPick,
  onAdd,
  addChoices,
  clearable = false,
  autoOpen = false,
  onClose,
}: Props) {
  const [open, setOpen] = useState(autoOpen)
  const [search, setSearch] = useState('')

  const chosen = options.find((o) => o.id === value)
  const typed = search.trim()
  const matches = options.some((o) => o.name.toLocaleLowerCase() === typed.toLocaleLowerCase())
  const canAdd = typed !== '' && !matches && onAdd !== undefined

  const close = () => {
    setOpen(false)
    setSearch('')
    onClose?.()
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setSearch('')
          // Every way out, not only a pick: Escape, a press outside, or the focus going
          // somewhere else. A caller that swapped a value for this picker -- the Lists grid
          // does, on a pencil -- has to hear about all of them, or a teacher who changed
          // their mind is left with the control still sitting where the answer was.
          onClose?.()
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={label} className="w-full justify-between font-normal">
          <span className="flex min-w-0 items-center gap-2">
            {chosen?.icon}
            <span className={'truncate ' + (chosen === undefined ? 'text-muted-foreground' : '')}>
              {chosen?.name ?? placeholder}
            </span>
          </span>
          <ChevronsUpDown className="text-muted-foreground size-4 flex-none" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder={placeholder} value={search} onValueChange={setSearch} />
          <CommandList>
            {/* What an empty list says, which depends on whether the picker takes additions.
                One that does not -- the subjects a class teaches, the children on its
                roster -- has no add row, so it says what every other search says when it
                finds nothing. One that does says to type. */}
            {!canAdd && (
              <CommandEmpty>
                {onAdd === undefined ? common.nothingMatches : common.picker.typeToAdd}
              </CommandEmpty>
            )}
            <CommandGroup>
              {clearable && chosen !== undefined && (
                <CommandItem
                  value="__none"
                  onSelect={() => {
                    onPick(undefined)
                    close()
                  }}
                >
                  <span className="text-muted-foreground">{common.none}</span>
                </CommandItem>
              )}
              {options.map((o) => (
                // Identified by its id and searched by its name.
                //
                // The list underneath tracks which row is highlighted by this value, and
                // names are not unique: two children in a class can share a last and first
                // name, which is what the roster picker in the behaviors panel offers. Both
                // rows were then highlighted at once and the keyboard activated whichever
                // came first, so a teacher who arrowed onto the second and pressed Enter
                // wrote the record against the other child.
                //
                // An id also cannot collide with the values below, which is what "__none"
                // and the "__add-" prefix were guarding against.
                <CommandItem
                  key={o.id}
                  value={o.id}
                  keywords={[o.name]}
                  onSelect={() => {
                    onPick(o.id)
                    close()
                  }}
                >
                  {o.icon}
                  <span className="truncate">{o.name}</span>
                  {o.id === value && <Check className="ml-auto size-4" />}
                </CommandItem>
              ))}
            </CommandGroup>
            {canAdd && (
              <CommandGroup heading={common.picker.addTyped(typed)}>
                {addChoices === undefined ? (
                  <CommandItem
                    value={`__add-${typed}`}
                    onSelect={() => {
                      onAdd(typed, undefined)
                      close()
                    }}
                  >
                    {common.add}
                  </CommandItem>
                ) : (
                  addChoices.map((choice) => (
                    <CommandItem
                      key={choice.key}
                      value={`__add-${choice.key}-${typed}`}
                      onSelect={() => {
                        onAdd(typed, choice.key)
                        close()
                      }}
                    >
                      {choice.icon}
                      {choice.label}
                    </CommandItem>
                  ))
                )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
