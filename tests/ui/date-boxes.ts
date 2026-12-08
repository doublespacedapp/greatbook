import { within } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'

// Reading and writing a DateField, which is three boxes rather than one.
//
// Worth a helper rather than three queries at each call site: every test that touches a
// date would otherwise spell out the same three lines, and they would all have to change
// together if the field ever said dates in another order.

// What the three boxes add up to, as the stored "YYYY-MM-DD" a test wants to compare
// against. Empty boxes come back as the empty string, which is the field holding no date.
export function dateShown(scope: HTMLElement, what?: string): string {
  const box = (part: string) => within(scope).getByRole('textbox', { name: named(part, what) })
  const month = (box('Month') as HTMLInputElement).value
  const day = (box('Day') as HTMLInputElement).value
  const year = (box('Year') as HTMLInputElement).value
  if (month === '' || day === '' || year === '') return ''
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

// What a box is called. A screen holding several dates names each box for the date it
// belongs to -- "Quarter 1 ends year" -- because Month on its own would say six things on
// a row of grading periods. Matches dates.dateField.boxIn.
function named(part: string, what: string | undefined): string {
  return what === undefined ? part : `${what} ${part.toLowerCase()}`
}

// A date typed the way a teacher types one. Clearing each box first, because these fields
// are usually already showing a day when a test wants another.
//
// The native date input this replaced could not be typed into under jsdom at all -- it
// took a whole value in one change event or nothing -- so this is closer to what a teacher
// actually does than what these tests could do before.
// The scope may be given as a function, and has to be wherever the field's owner is
// remounted by the date changing -- the behaviors panel is keyed on the child and the day,
// so the moment three boxes make a date the panel a test is holding is a detached node and
// the remaining boxes cannot be typed into.
export async function typeDate(
  user: ReturnType<typeof userEvent.setup>,
  scope: HTMLElement | (() => HTMLElement),
  date: string,
  what?: string,
): Promise<void> {
  const [year, month, day] = date.split('-')
  const box = (part: string) =>
    within(typeof scope === 'function' ? scope() : scope).getByRole('textbox', {
      name: named(part, what),
    })
  for (const [name, text] of [
    ['Month', month],
    ['Day', day],
    ['Year', year],
  ] as const) {
    await user.clear(box(name))
    await user.type(box(name), text ?? '')
  }
}
