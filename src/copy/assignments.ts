import { common } from './common'
import { count } from './format'

// The list of assignments: finding one, arranging them, and what a row says.
export const assignments = {
  add: 'Add assignment',

  // The column headings. "Out of" and "Scores in" are the two that are not simply the
  // name of a thing: one is what an assignment is marked against, the other how many of
  // the class have a mark yet.
  column: {
    due: 'Due',
    outOf: 'Out of',
    scoresIn: 'Scores in',
  },

  // How many are listed. When nothing is filtered out the total is enough; when
  // something is, both numbers are needed.
  total: (n: number) => count(n, { one: 'assignment', other: 'assignments' }),

  // An assignment worth more than it costs to miss.
  extraCredit: 'extra credit',

  // The per-row score toggle. These two are its hover, saying what clicking will do; the
  // two after them are its accessible name, which names the row. The Benchmarks list
  // uses all four for a session's row.
  hideScores: 'Hide scores',
  showScores: 'Show all scores',
  hideScoresFor: (title: string) => `Hide scores for ${title}`,
  showScoresFor: (title: string) => `Show scores for ${title}`,

  // What was deleted, and what went with it. The scores are named because they are the
  // part a teacher would not think to expect. The toast after a delete from this list
  // and from the assignment panel on the grades tab.
  deleted: (title: string) => `Deleted "${title}".`,
  deletedWithScores: (title: string, scores: number) =>
    `Deleted "${title}" and ${count(scores, { one: 'score', other: 'scores' })}.`,

  // The list's empty state.
  empty: {
    // The class has assignments and the search or filters leave none.
    noMatch: common.nothingMatches,
    // The class has no assignments.
    none: 'No assignments yet.',
  },

  // Under an opened row, in place of the scores, when no student was enrolled on the
  // assignment's due date.
  nobodyEnrolled: 'No students enrolled on the due date.',
}
