import { useRef, useState } from 'react'

import type { CalendarDate } from '@/domain/dates'

import { DateField } from './date-field'

type Props = {
  // The date as it is stored. A refused change goes back to this.
  value: CalendarDate | undefined
  label: string
  // Whether the change was taken. Returning false puts the field back to value, and the
  // caller is expected to have said why -- these refusals are rules a teacher can break by
  // accident, so the refusal is a toast rather than a silence.
  onPropose: (next: CalendarDate | undefined) => boolean
  size?: 'sm' | 'default'
}

// A date whose owner may say no.
//
// The grading period rows are the case: a period may not end before it starts and two may
// not cover the same day, and neither rule can be checked until the whole date is there.
// So the field proposes and the owner answers, rather than the field asking permission
// keystroke by keystroke.
//
// A refused date is put back by remounting the field, which is the same trick the native
// boxes used with a key on the stored date -- the difference being that the old ones had
// to be reverted by writing to the DOM node, because a date input reports half-typed
// dates and could not be held in state at all.
export function ProposedDate({ value, label, onPropose, size }: Props) {
  const [attempts, setAttempts] = useState(0)
  // A typed date that has not been put to the owner yet. See the focusout below.
  const waiting = useRef<CalendarDate | undefined>(undefined)

  const propose = (next: CalendarDate | undefined) => {
    waiting.current = undefined
    if (next === value) return
    if (!onPropose(next)) setAttempts((n) => n + 1)
  }

  return (
    // Typing is put to the owner once, when the teacher leaves the field, rather than as
    // each box fills.
    //
    // Changing an end date from 30 October to 6 November is typed a box at a time, and the
    // 6 arrives after the November: for one keystroke the date reads 30 November, which
    // may well be a day another period already covers. Asked then, the owner refuses a
    // date the teacher never meant and never saw, and says so in a toast over a field they
    // are still typing into.
    //
    // A date picked from the calendar is not typed through anything, so it goes straight
    // over -- which also covers the pick moving focus out of this element, where waiting
    // for the focusout would mean waiting forever.
    <div
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return
        if (waiting.current !== undefined) propose(waiting.current)
      }}
    >
      <DateField
        key={attempts}
        label={label}
        value={value}
        {...(size === undefined ? {} : { size })}
        onChange={(next, how) => {
          if (how === 'picked') {
            propose(next)
            return
          }
          waiting.current = next
        }}
      />
    </div>
  )
}
