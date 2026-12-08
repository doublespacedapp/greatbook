import { Label } from './ui/label'

// A label above a control. Pass htmlFor when the control has an id, so clicking the
// label focuses it.
//
// `action` is a control that acts on the field, put at the top right opposite the label.
// It belongs there rather than under the box: underneath, it joined the run of controls
// going down the panel and read as the next thing to fill in, where up here it reads as
// something the box itself offers. Over the box it cannot go -- a textarea's first line of
// text would run under it.
export function Field({
  label,
  htmlFor,
  action,
  children,
}: {
  label: string
  htmlFor?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {action === undefined ? (
        <Label htmlFor={htmlFor}>{label}</Label>
      ) : (
        // min-h so a row with a button in it is no taller than one without, which keeps
        // fields beside each other in a grid on the same lines.
        <div className="flex min-h-6 items-center justify-between gap-2">
          <Label htmlFor={htmlFor}>{label}</Label>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}
