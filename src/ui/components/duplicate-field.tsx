import { Button } from './ui/button'
import { Field } from './field'

type Props = {
  // The field's name: "Duplicate".
  label: string
  // The two copies on offer, each a whole sentence about what the copy carries.
  empty: string
  full: string
  onDuplicate: (full: boolean) => void
}

// Making a second one of whatever a panel is editing: the bare thing, or the thing with
// what the class has recorded in it. The same two buttons a list's editor has, so the
// choice reads the same on an assignment, a benchmark and a session.
//
// Stacked rather than side by side: at a panel's width two sentences in a row either wrap
// raggedly or squeeze each other, and each is a whole decision about what the copy
// carries.
export function DuplicateField({ label, empty, full, onDuplicate }: Props) {
  return (
    <Field label={label}>
      <div className="flex flex-col items-start gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onDuplicate(false)
          }}
        >
          {empty}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onDuplicate(true)
          }}
        >
          {full}
        </Button>
      </div>
    </Field>
  )
}
