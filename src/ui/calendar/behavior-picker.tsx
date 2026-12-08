import { behaviors, calendar, common } from '@/copy'
import type { BehaviorKind } from '@/domain/schema'
import type { CalendarBehaviors } from '@/store'

import { FilterPicker } from '../components/filter-picker'

// Which behaviors are drawn over when the class meets.
//
// The two kinds, either or both, as the same picker every filter in the app uses. It was a
// dropdown over off, all, interfering and desired -- four answers for two facts -- and off
// and all were not answers of their own: with two kinds, both of them ticked is all of them
// and neither of them ticked is off. So the list of kinds says it, and there is one control
// answering one question rather than one control with two of its answers derived.
//
// A teacher usually comes to this screen one-sided -- what is going wrong on a Tuesday
// afternoon, or whether what they have been reinforcing is landing -- and that is still one
// tick. Both at once is now a second tick rather than a different answer.
//
// The empty list means nothing drawn, which is the opposite of what it means everywhere
// else, and the only place in the app where that is so: this chooses an overlay rather than
// narrowing what is already on screen. The trigger says None for it, so the difference is
// read rather than inferred -- see FilterPicker's emptyLabel.
//
// Absent, not disabled, for a class with the Behaviors tab off -- see calendar-view, which
// decides that rather than this. The same rule Other classes keeps for a teacher with one
// class: there is nothing to ask them, and a dead control here would advertise a tab this
// class does not have and offer no way to turn it on.
export function BehaviorPicker({
  value,
  onChange,
}: {
  value: CalendarBehaviors
  onChange: (value: CalendarBehaviors) => void
}) {
  return (
    <FilterPicker<BehaviorKind>
      label={calendar.behaviors.label}
      forms={common.counted.kinds}
      chosen={value}
      onChange={onChange}
      emptyLabel={calendar.behaviors.none}
      options={[
        { value: 'interfering', label: behaviors.kind.interfering },
        { value: 'desired', label: behaviors.kind.desired },
      ]}
      tourAnchor="calendar-behaviors"
    />
  )
}
