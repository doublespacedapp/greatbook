import { bullets, count, plural } from '../format'

// The subjects a class is taught in, which everything else is filed under.
export const subjects = {
  title: 'Subjects',

  subjectName: 'Subject name',
  // The emoji and the color a subject is recognized by down the grid. Named for a screen
  // reader, which is where the subject has to be said out loud.
  symbolFor: (name: string) => `${name} symbol`,
  colorFor: (name: string) => `Color for ${name}`,

  // The column heading over what is filed under a subject, and the line on each subject's
  // row: its assignments and standards, counted, leaving out a count of zero.
  usedFor: 'Used for',
  usage: (assignments: number, standards: number) => {
    const parts = [
      assignments === 0
        ? undefined
        : count(assignments, { one: 'assignment', other: 'assignments' }),
      standards === 0 ? undefined : count(standards, { one: 'standard', other: 'standards' }),
    ].filter((part) => part !== undefined)
    return parts.length === 0 ? 'Not used yet' : bullets(parts)
  },

  removed: (name: string) => `Removed ${name}.`,

  // The dialog shown before a subject with work under it is removed. removeBody is its
  // sentence, counting the standards and assignments removed with the subject and naming
  // the scores; removeConfirm is its confirming button.
  removeTitle: (name: string) => `Remove ${name}?`,
  removeBody: (standards: number, assignments: number) =>
    `Also removes ${count(standards, { one: 'standard', other: 'standards' })}, ${count(assignments, { one: 'assignment', other: 'assignments' })}, and the scores on ${plural(assignments, { one: 'that assignment', other: 'those assignments' })}.`,
  removeConfirm: 'Remove all',
  removedWithWork: (name: string) => `Removed ${name} and its work.`,

  newPlaceholder: 'New subject',
  add: 'Add subject',
}
