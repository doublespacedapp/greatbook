import { common } from '../common'
import { count, plural } from '../format'

// The standards tree: the list of them under each subject, and the sheet one is written
// in. There is one kind of thing in it. Any standard can hold others, and work tagged
// with a standard counts for everything above it.
export const standards = {
  // Standards are filed under a subject, so there is nothing to show until there is one.
  noSubject: 'Add a subject first.',
  // The empty state under a subject that has no standards.
  none: (subject: string) => `No standards for ${subject} yet.`,

  // Moving reorders within a level only, which is not obvious from the handle, so the
  // rule is in the label a screen reader reads. The rest matches common.moveRow, because
  // the grip here is that same grip.
  move: (code: string) =>
    `Move ${code} among the standards at its level. Drag it, or press the up and down arrows.`,
  collapse: 'Collapse',
  expand: 'Expand',
  // The marks the twisty shows, rather than an icon, so the row stays one line of text.
  openMark: '▾',
  closedMark: '▸',

  // What a row says at its end: how many assignments are tagged with it.
  used: (n: number) => count(n, { one: 'assignment', other: 'assignments' }),
}

// One standard, in a side sheet so the list stays visible.
export const standardEditor = {
  newTitle: 'New standard',
  editTitle: 'Edit standard',

  code: 'Code',
  // The hint inside the empty Code box. A standard a teacher writes in needs only a name.
  codeOptional: 'Optional',
  under: 'Under',
  // The first choice in the Under menu: no parent.
  topLevel: 'None (top level)',
  description: 'Description',

  symbol: common.symbol,
  standardSymbol: 'Standard symbol',
  symbolBlank: 'Blank uses the subject symbol.',
  // The label on the switch beside the editor's color picker.
  useSubjectColor: 'Use subject color',

  // The note in the editor when a standard is being moved to another subject. The move
  // takes everything under it. The second sentence is added when assignments in the old
  // subject are tagged with it, and counts them.
  moves: (target: string, subject: string, untagged: number) =>
    `Moves this and everything under it to ${target} as a top-level entry.` +
    (untagged > 0
      ? ` Removes the tag from ${String(untagged)} ${subject} ${plural(untagged, { one: 'assignment', other: 'assignments' })}.`
      : ''),
  // The subject a standard would move to, when it has somehow lost its name.
  someSubject: 'the new subject',

  // The line at the foot of the editor: how many assignments are tagged with this
  // standard, and the framework it was imported from.
  usage: (n: number, framework: string | undefined) =>
    (n === 0
      ? 'Not used yet.'
      : `Used by ${count(n, { one: 'assignment', other: 'assignments' })}.`) +
    (framework === undefined ? '' : ` Imported from ${framework}.`),
  // A framework the gradebook has forgotten the name of.
  someFramework: 'a framework',

  deleted: (code: string) => `Deleted ${code}.`,
}
