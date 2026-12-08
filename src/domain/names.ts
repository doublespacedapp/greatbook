import { people } from '@/copy'

import type { Student } from './schema'

type Named = Pick<Student, 'firstName' | 'lastName'> &
  Partial<Pick<Student, 'middleName' | 'preferredName'>>

// How a student is shown. Lists and the grid use last name first so a class sorts
// the way a teacher expects; report cards use the natural order. Middle names stay
// out of both; they live in Setup and on printed records that ask for them.

export function lastFirst(student: Named): string {
  const first = student.preferredName ?? student.firstName
  return student.lastName === '' ? first : `${student.lastName}, ${first}`
}

export function firstLast(student: Named): string {
  const first = student.preferredName ?? student.firstName
  return student.lastName === '' ? first : `${first} ${student.lastName}`
}

// First, middle, and last, for forms and formal records.
export function fullName(student: Named): string {
  return [student.firstName, student.middleName, student.lastName]
    .filter((p) => p !== undefined && p !== '')
    .join(' ')
}

export function compareByLastFirst(a: Named, b: Named): number {
  return (
    a.lastName.localeCompare(b.lastName, undefined, { sensitivity: 'base' }) ||
    a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' })
  )
}

// The hover text for a name: the full legal name, and the preferred name when it
// differs from the one on the record.
export function nameHover(student: Named): string {
  const full = fullName(student)
  const preferred = student.preferredName
  return preferred === undefined || preferred === '' || preferred === student.firstName
    ? full
    : people.goesBy(full, preferred)
}
