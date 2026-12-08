import { count } from '../format'

// What every list of names in Setup says about what is using a name and why it will not
// delete.
//
// Shared because the behavior names, the antecedents and the contact methods are three
// lists with one rule between them: a name in use will not go, and the count is the way
// through to the records rather than the end of the road. A teacher who meets that rule on
// one list should meet the same sentence on the next.
export const nameLists = {
  // A teacher told they cannot delete something should be able to go and look at why.
  records: (n: number) => count(n, { one: 'record', other: 'records' }),

  // This is the one rule in these tabs that refuses rather than offering an undo: what a
  // name in use stands for is every record written under it, sometimes a whole term of
  // them, and undo is a single step that closing the app ends.
  onRecords: (name: string, used: number) =>
    `"${name}" is on ${count(used, { one: 'record', other: 'records' })}.`,
  // The toast's second line, under onRecords or onBlocks, and the button on that toast
  // that opens the records.
  onRecordsFix: 'Edit or remove those first.',
  showRecords: 'Show records',

  // The same three sentences for the one list whose names are on blocks rather than on
  // records: what a student is out of class for, which the week is written in.
  //
  // Written out rather than taking the noun as a parameter, because a catalog that is
  // handed the word "block" is a catalog that cannot be translated -- a language where the
  // number agrees with the noun needs both sentences, not one with a hole in it. See
  // docs/copy.md on parameters being data rather than pre-formatted English.
  blocks: (n: number) => count(n, { one: 'block', other: 'blocks' }),
  onBlocks: (name: string, used: number) =>
    `"${name}" is on ${count(used, { one: 'block', other: 'blocks' })}.`,
  showBlocks: 'Show the week',
}
