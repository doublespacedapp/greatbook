import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { dates as datesCopy } from '@/copy'
import { timeOfDay } from '@/domain/dates'
import type { TimeOfDay } from '@/domain/dates'
import { TimeField } from '@/ui/components/time-field'

// The two boxes themselves, rather than compose and readWholeTime, which are covered as
// functions in time-field.test.ts. What is asserted here is what a teacher meets: a box
// that says what it wants while it is empty, and one that hands over what is in it.
function boxes(value: TimeOfDay | undefined) {
  const held: (TimeOfDay | undefined)[] = []
  render(
    <TimeField
      value={value}
      onChange={(next) => {
        held.push(next)
      }}
    />,
  )
  return {
    hour: screen.getByLabelText(datesCopy.clockField.hour),
    minute: screen.getByLabelText(datesCopy.clockField.minute),
    held,
  }
}

describe('an empty clock box', () => {
  it('says what it is waiting for', () => {
    const { hour, minute } = boxes(undefined)
    expect(hour).toHaveAttribute('placeholder', datesCopy.clockField.hourHint)
    expect(minute).toHaveAttribute('placeholder', datesCopy.clockField.minuteHint)
  })

  // The rule this box had before the hint was added, and the reason the minute box has two
  // placeholders rather than one: with an hour in front of it an empty minute box is a
  // stored zero, and showing "mm" there would be the field disagreeing with what it holds.
  it('shows the stored zero once there is an hour in front of it', () => {
    const { hour, minute } = boxes(timeOfDay('09:00'))
    expect(hour).toHaveValue('9')
    expect(minute).toHaveValue('00')
    expect(minute).not.toHaveAttribute('placeholder', datesCopy.clockField.minuteHint)
  })
})

describe('landing in a clock box', () => {
  it('selects what is there, so the next keystroke replaces it', async () => {
    const user = userEvent.setup()
    const { hour } = boxes(timeOfDay('09:00'))

    await user.click(hour)

    expect((hour as HTMLInputElement).selectionStart).toBe(0)
    expect((hour as HTMLInputElement).selectionEnd).toBe(1)
  })

  // The whole point of the selection, and the thing a teacher does most: a block drawn on
  // the grid or opened from the toolbar arrives holding a time, and changing it must not
  // begin with deleting one.
  it('leaves a typed hour in place of the one that was there', async () => {
    const user = userEvent.setup()
    const { hour, held } = boxes(timeOfDay('09:00'))

    await user.click(hour)
    await user.keyboard('2')

    expect(held.at(-1)).toBe(timeOfDay('02:00'))
  })
})
