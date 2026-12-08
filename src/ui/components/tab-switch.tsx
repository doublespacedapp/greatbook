import { Label } from './ui/label'
import { Switch } from './ui/switch'

// One optional tab: its name and the switch.
//
// Three names and three switches, with nothing said about any of them. A teacher reading
// "Benchmarks" either wants the tab or does not, and a line of explanation under each was
// three lines of reading to get to three words.
//
// Here rather than in the Class panel, because the first-run wizard asks the same three
// questions before that panel exists and has to ask them the same way.
export function TabSwitch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id}>{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
