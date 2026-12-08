import { count, list } from './format'

// One piece of work kept in several classes: the words the class picker says, and the
// question asked before a class loses its copy.
//
// Its own area rather than the grid's or the benchmarks', because the same control sits
// under the name in the assignment panel, the test panel and the session panel, and the
// three must not drift into saying it three ways.
//
// The word is always "class", never section or period. See docs/copy.md.
export const copies = {
  // What the closed control says, which has to read as the field's value rather than as
  // an invitation: a teacher who never opens it should still see where the work is going.
  //
  // Named at one and two, counted above that. Two names is the case this feature was
  // built for and is worth reading in full; five is a list nobody reads.
  chosen: (names: readonly string[]) =>
    names.length <= 2 ? list(names) : count(names.length, { one: 'class', other: 'classes' }),

  // Why a class cannot have this. Shown beside the class's name in the class picker's
  // list, so each names what the class is missing without naming the class.
  //
  // The class has no subject of this name.
  noSubject: (subject: string) => `No ${subject}`,
  // There is no such sentence for an activity any more. A block naming one the other class
  // has not got used to make that class unavailable with the name said; the activity is
  // created there instead, joined to this class's, because a name is cheap to make and a
  // subject is not. See topicHere in the store.
  //
  // A cycle can only be shared with a class that runs the same one, which is measured by
  // how many days are in it: the app does not write a cycle into a class whose teacher
  // never said it runs one, and a six-day cycle is not a seven-day cycle in other words.
  //
  // The class is on an ordinary week.
  noCycle: 'No cycle',
  // The class is on a cycle of a different length, which is named. Hyphenated rather than
  // built with the count helper, which would give "7 days cycle".
  otherCycle: (days: number) => `${String(days)}-day cycle`,
  noCategory: (category: string) => `No ${category} category`,
  noScale: 'No level scale',
  // The class has no benchmark of this name.
  noBenchmark: (benchmark: string) => `No ${benchmark}`,

  // What was added, and where. The count rather than the names past two, for the reason
  // chosen counts.
  added: (title: string, classes: number) =>
    `Added "${title}" to ${count(classes, { one: 'class', other: 'classes' })}`,
  saved: (classes: number) => `Saved in ${count(classes, { one: 'class', other: 'classes' })}`,

  // Before a class loses its copy, when there are scores on it to lose.
  //
  // Asked rather than only offered back through Undo, which is what this app does for
  // everything else it destroys. The difference is that these scores are in a class the
  // teacher is not looking at: nothing about the loss is on the screen, so there is
  // nothing for them to notice going.
  removeTitle: (title: string, classes: readonly string[]) =>
    `Remove "${title}" from ${list(classes)}?`,
  // The dialog's body in the assignment panel: how many scores the unticked classes hold.
  removeBody: (scores: number) =>
    `Erases ${count(scores, { one: 'score', other: 'scores' })} recorded there.`,
  // The same body in the benchmark and session panels, which hold results rather than
  // scores. Two entries rather than one taking the word, because a parameter carrying
  // English is the one thing a locale cannot work with. See docs/copy.md.
  removeBodyResults: (results: number) =>
    `Erases ${count(results, { one: 'result', other: 'results' })} recorded there.`,
  remove: 'Remove',

  // And the same question for the class in front of them, which is what Delete now asks.
  // Same reasoning: the scores are a column the panel is covering, and a teacher who has
  // just been typing a title is not looking at them either.
  deleteTitle: (title: string) => `Delete "${title}"?`,
  // The dialog's body in the assignment panel: how many scores the open class holds.
  deleteBody: (className: string, scores: number) =>
    `Erases ${count(scores, { one: 'score', other: 'scores' })} recorded in ${className}.`,
  // The same body in the benchmark and session panels.
  deleteBodyResults: (className: string, results: number) =>
    `Erases ${count(results, { one: 'result', other: 'results' })} recorded in ${className}.`,
}
