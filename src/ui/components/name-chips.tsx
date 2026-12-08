import { X } from 'lucide-react'

import { common } from '@/copy'

import { NamePicker } from './name-picker'

type Choice = { key: string; label: string; icon?: React.ReactNode }

type Props = {
  options: { id: string; name: string; icon?: React.ReactNode }[]
  values: string[]
  placeholder: string
  label: string
  onChange: (values: string[]) => void
  // The choice is what the picker's add row was pressed with, and is undefined for a list
  // whose names need no further question. A behavior cannot exist without a kind, so the
  // behavior field passes two choices and settles the kind as the name is added.
  //
  // Left out entirely for a list nothing can be added to from here, which is what NamePicker
  // already does with the same prop: a picker over the roster offers the children in the
  // class and no way to invent one, because a child is enrolled under Setup and nowhere
  // else. Without this the picker would show an add row that had to do nothing.
  onAdd?: ((name: string, choice?: string) => string | undefined) | undefined
  // Passed through to the picker underneath. See NamePicker: the Lists grid opens a cell
  // from a pencil, so the popover is already the answer to a press.
  autoOpen?: boolean
  addChoices?: Choice[]
}

// As many names as apply, from a list the teacher can add to while they are choosing.
//
// The picker underneath is the same one the behavior and the student use, held at nothing
// chosen: picking appends and the box goes back to its placeholder, ready for the next.
// Everything the popover knows how to do -- searching, offering to add what was typed --
// therefore works here without being written twice, and the only thing this adds is the
// row of what has been chosen and a way to take one back off.
//
// What is already chosen is kept out of the options rather than shown with a tick, because
// choosing it again would do nothing and a list that offers what it will ignore is a list
// a teacher stops trusting.
export function NameChips({
  options,
  values,
  placeholder,
  label,
  onChange,
  onAdd,
  addChoices,
  autoOpen = false,
}: Props) {
  const chosen = values
    .map((id) => options.find((o) => o.id === id))
    .filter((o): o is { id: string; name: string; icon?: React.ReactNode } => o !== undefined)

  return (
    <div className="flex flex-col gap-2">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {chosen.map((o) => (
            <li key={o.id}>
              <span className="bg-muted flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs">
                {o.icon}
                {o.name}
                <button
                  type="button"
                  aria-label={common.removeThing(o.name)}
                  className="hover:bg-background rounded-full p-0.5"
                  onClick={() => {
                    onChange(values.filter((id) => id !== o.id))
                  }}
                >
                  <X className="size-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <NamePicker
        placeholder={placeholder}
        label={label}
        options={options.filter((o) => !values.includes(o.id))}
        autoOpen={autoOpen}
        value={undefined}
        onPick={(id) => {
          if (id !== undefined && !values.includes(id)) onChange([...values, id])
        }}
        {...(addChoices === undefined ? {} : { addChoices })}
        {...(onAdd === undefined
          ? {}
          : {
              onAdd: (name: string, choice: string | undefined) => {
                const created = onAdd(name, choice)
                if (created !== undefined && !values.includes(created))
                  onChange([...values, created])
              },
            })}
      />
    </div>
  )
}
