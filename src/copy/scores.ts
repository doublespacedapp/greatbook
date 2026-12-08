import { commaList } from './format'

// The words a score is entered in and shown in.
//
// Both halves are here because they have to agree. parseScoreInput reads `accepts` to
// decide what a teacher typed, and the grid writes `codes` back into the cell; if the
// app shows "Done" but only accepts "y", a teacher who types what they just read is told
// they are wrong. They were in different layers before, with nothing tying them.
export const scores = {
  // What a cell shows. Short, because a cell is narrow.
  codes: {
    missing: 'M',
    excused: 'Ex',
    done: 'Done',
    notDone: 'Not done',
  },

  // What the editor starts with when a cell is opened. Shorter still: this is what a
  // teacher would have typed, so that retyping it changes nothing.
  entered: {
    missing: 'M',
    excused: 'X',
    complete: 'Y',
    incomplete: 'N',
  },

  // What a teacher may type for a done/not done assignment. The letters and the whole
  // words both, because people type both.
  accepts: {
    complete: ['y', 'yes', 'c', 'complete', 'done', '1'],
    incomplete: ['n', 'no', 'i', 'incomplete', '0'],
  },

  // What a hover says a score is.
  //
  // Numbers rather than a sentence. "3 out of 4" read as prose in a panel whose other rows
  // are figures, and it was the same width as the fraction and the percent together while
  // saying less than either: a teacher comparing one score to another wants the percent,
  // and a teacher checking their marking wants the marks.
  hover: {
    missing: 'Missing',
    excused: 'Excused',
    late: 'Late',
    // The marks as they were given. A slash rather than the words, so it lines up under the
    // figures above and below it.
    fraction: (earned: string, total: string) => `${earned}/${total}`,
    level: (n: number) => `Level ${String(n)}`,
  },

  // The deduction on its own, for the panel that renders the two numbers side by side.
  //
  // A true minus sign rather than a hyphen: it sits between two numbers as an operator,
  // and the hyphen reads as part of the digits at this size.
  penalty: {
    amount: (penalty: string) => `− ${penalty}`,
    label: 'Late penalty',
  },

  // How an assignment says what it is scored out of.
  units: {
    points: (total: string) => `${total} pts`,
    percent: 'percent',
    levels: 'levels',
    completeIncomplete: 'done / not done',
  },

  // What a teacher is told when the cell will not take what they typed. Each one says
  // what to type instead, because an error a teacher cannot act on is noise.
  input: {
    points: (total: number) => `Enter points out of ${total}, M for missing, or X for excused`,
    // The error for a fraction typed with a total of zero or less, such as 3/0.
    outOfZero: 'Total must be more than zero',
    percent: 'Enter a percent or marks like 3/4, M for missing, or X for excused',
    percentTooHigh: 'Percent cannot be above 100',
    scaleMissing: 'This assignment uses a level scale that no longer exists',
    // The error when the letters typed begin more than one level's label.
    levelAmbiguous: 'Type more letters to choose one level',
    // The labels are offered only when the scale has them, so the parenthetical is part
    // of the sentence rather than an empty pair of brackets.
    levelRange: (levels: number, labels: readonly string[]) =>
      labels.length === 0
        ? `Enter a level from 1 to ${String(levels)}`
        : `Enter a level from 1 to ${String(levels)} (${commaList(labels)})`,
    completeIncomplete: 'Enter Y for complete or N for incomplete',
    negative: 'Score must be zero or more',
  },
}
