import { assignments } from './assignments'
import { common } from './common'
import { bullets, commaList, count } from './format'
import { grid } from './grid'
import { trends } from './trends'

// A benchmark is a periodic screening: a score in some unit, read against ranges.
//
// The tab has two shapes -- a grid with a column per sitting, and a list of the tests that
// have been set up -- and two editors, one for the test and one for a single sitting of it.
// All four say the same things about the same objects, so their words are one table rather
// than four.
//
// Where a sentence is already said elsewhere in the app it is taken from there rather than
// written again: the trend charts name the same ranges, the grades grid says
// the same thing about an empty roster, and the assignment list already has the words for
// opening a row to see the scores under it.

// What one benchmark counts in, as half of the sentence that sets two side by side.
const scoredIn = (name: string, unit: string | undefined): string =>
  unit === undefined ? `${name} has no units` : `${name} is scored in ${unit}`

export const benchmarks = {
  // The errors shown under a score being typed into a sitting. A teacher may type a
  // number, or enough of a range's name to match one range.
  input: {
    notANumber: 'Enter a number',
    // A time typed with tenths of a second. A benchmark scored as a time holds whole
    // seconds.
    wholeSeconds: 'Enter whole seconds, like 7:42',
    // The same sentence as `what`, for a benchmark scored as a time. The example is the
    // format, which is the thing a teacher needs: minutes, a colon, seconds.
    whatTime: (ranges: readonly string[]) =>
      `Enter a time like 7:42, or a range name (${commaList(ranges)})`,
    // A number above the benchmark's maximum. Takes the maximum already written out.
    aboveMax: (max: string) => `Maximum is ${max}`,
    // Letters that match more than one range's name.
    rangeAmbiguous: 'Type more letters to choose one range',
    // The unit is named only when the benchmark has one, so a benchmark measured in
    // words per minute asks for a score in words per minute and a bare one asks for a
    // score.
    what: (unit: string | undefined, ranges: readonly string[]) =>
      `Enter ${unit === undefined ? 'a score' : `a score in ${unit}`}, or a range name (${commaList(ranges)})`,
  },

  noRanges: 'A benchmark has no ranges',

  // The span a range covers. The top one may have no ceiling, so it is said differently
  // rather than with an invented upper number.
  covers: {
    andUp: (from: string) => `${from} and up`,
    fromTo: (from: string, to: string) => `${from}-${to}`,
  },

  // The tab's own furniture: the switch between its two shapes, and how many tests are
  // showing.
  layoutSwitch: 'Show benchmarks as',
  total: (n: number) => count(n, { one: 'benchmark', other: 'benchmarks' }),

  // Setting a test up, and adding one sitting of it.
  //
  // The buttons all say Add. The toolbar used to say Add with nothing set up yet and New
  // once something was, which made one button read as two actions depending on the state
  // of the class; every other tab says Add whether or not the list is empty.
  //
  // New stays, as the adjective docs/copy.md reserves it for: it titles the panel that
  // opens, where it describes the thing being made rather than naming an action.
  addBenchmark: 'Add benchmark',
  newBenchmark: 'New benchmark',
  editBenchmark: 'Edit benchmark',
  addSitting: 'Add session',
  // The same action on a card in the list, where several tests are on screen at once and
  // the button has to say which one it is about. The words on the button stay short; this
  // is the name a screen reader reads, and the hover.
  addSittingTo: (benchmark: string) => `Add session to ${benchmark}`,
  newSitting: 'New session',
  editSitting: 'Edit session',

  // The card in the list, under the test's name: what it is measured in and what it is
  // out of. A benchmark with no units or no maximum says so. "Maximum" is the label of
  // the panel field that sets it.
  noUnits: 'no units',
  // In place of the units, on a benchmark scored as a time.
  timed: 'a time',
  outOf: (max: string | undefined) => (max === undefined ? 'no maximum' : `out of ${max}`),

  // How far into a sitting the class is, on the sitting's row.
  assessed: (n: number) => (n === 0 ? 'no scores yet' : `${String(n)} assessed`),

  // How the class landed in one range. The tally alone is what a session's row shows --
  // the color beside it is the range, and four names and four numbers did not fit -- so
  // the named form is what the hover and a screen reader get.
  rangeCount: (label: string, n: number) => `${label} ${String(n)}`,
  rangeTally: (n: number) => String(n),

  // Opening a sitting to see who scored what. The same act the assignment list offers on
  // its own rows, so it is worded from there rather than said a second way here.
  hideScores: assignments.hideScores,
  showScores: assignments.showScores,
  hideScoresFor: assignments.hideScoresFor,
  showScoresFor: assignments.showScoresFor,

  // Folding one benchmark in the list down to its heading, and opening it again. Named
  // for the benchmark, since several are on screen at once.
  hideSessions: 'Hide sessions',
  showSessions: 'Show sessions',
  hideSessionsFor: (benchmark: string) => `Hide sessions for ${benchmark}`,
  showSessionsFor: (benchmark: string) => `Show sessions for ${benchmark}`,
  // On a folded benchmark, in place of the rows it is not showing.
  sessionCount: (n: number) =>
    n === 0 ? 'not given yet' : count(n, { one: 'session', other: 'sessions' }),

  // The four columns under an opened sitting. A note is the teacher's own sentence about
  // one child's sitting, which is not the comment a report card carries, so it keeps its
  // own word.
  column: {
    student: common.student,
    score: common.score,
    range: trends.benchmarks.column.range,
    note: 'Note',
  },

  // The ranges, and where a sitting departs from the test's own.
  ranges: trends.benchmarks.ranges,
  // Marked on the column heading, because which ranges a column was scored against is
  // the difference between "at benchmark" and not.
  //
  // Shown as a symbol rather than the words: on a session's row it sat beside three or
  // four range tallies and was the thing that pushed them onto a second line, and "own
  // ranges" reads as a label for the row rather than a mark on it. The words are what a
  // screen reader says and what the hover spells out.
  ownRanges: 'Own ranges',
  // What the symbol on a session's row means, and the names of that session's ranges.
  // The hover on the symbol and the text a screen reader gets are this one entry.
  ownRangesHover: (bands: readonly string[]) => `Own ranges: ${commaList(bands)}`,

  // The key behind the toolbar button: what the colors in the grid mean. The spans are
  // bare numbers, so the unit is said above them when the test has one.
  key: 'Key',
  keyScale: (unit: string) => `Scores in ${unit}.`,

  // The grid. A column heading is one sitting; a cell is one child's score in it.
  gridColumn: {
    // The hover on a column heading in the grid: the sitting's name, the date it was
    // given, and whether it was read against its own ranges or the benchmark's.
    hover: (label: string, given: string, own: boolean) =>
      bullets([label, `given ${given}`, own ? 'own ranges' : 'benchmark ranges']),
  },
  cell: {
    // The input that opens over a cell has to say whose score and which sitting, because
    // nothing beside it does.
    editing: (student: string, sitting: string) => `${student}, ${sitting}`,
    // The dot in the corner is a mark rather than text, so it is named for anyone who
    // cannot see it.
    hasNote: 'has a note',
  },

  // Editing the ranges. Used for the test's own and for a sitting that replaces them, so
  // the words are one set.
  editor: {
    // Each row: the swatch, the name, and the lowest score that reaches this range, each
    // named by the range it belongs to so a screen reader can tell four rows apart.
    color: (label: string) => `${label} color`,
    name: (label: string) => `${label} name`,
    lowestScore: (label: string) => `${label} lowest score`,
    // The word between the name and the number, reading "Below benchmark from 40".
    from: 'from',
    // Out-of-order ranges are refused by the document, so this says so while the teacher
    // is still looking at the numbers: one that starts too low is a typo, not a choice.
    outOfOrder: 'Each range must start above the one below it.',
    // Ranges are shown best first, so a new one goes on at the top. Where a lower score is
    // better the highest scores are at the bottom of the list, and the same new range is
    // one added below.
    addAbove: 'Add range above',
    addBelow: 'Add range below',
    // The same refusal as outOfOrder, for a list drawn with its lowest scores at the top.
    outOfOrderDownward: 'Each range must start above the one before it.',
    // What a range is called before the teacher names it.
    newRange: 'New range',
  },

  // The panel a test is set up in. Everything a benchmark needs is on this one panel,
  // which is why the ranges are here rather than on a scales page.
  panel: {
    // The hint under the name field: the name is the benchmark's, not that of one
    // session such as the autumn one.
    nameHint: 'The benchmark, not one session.',
    // What the empty box is, the way the class name field and the subjects add row say
    // theirs. Never the name of a real screener: a placeholder reading DIBELS would teach
    // a format nobody asked about and date as products change.
    namePlaceholder: 'New benchmark',

    units: 'Units',
    max: 'Maximum',
    // What a score is: a count or a mark, or a time off a stopwatch. A time is typed and
    // shown as minutes and seconds, and has no units to name.
    scoredAs: 'Scored as',
    scoredAsNumber: 'A number',
    scoredAsTime: 'A time',
    // Under the choice once it is a time: how to type one, said once here rather than in
    // every box below.
    timeHint: 'Type times like 7:42, or 1:02:15 past an hour.',
    // The Maximum field's error for a time, in place of maxInvalid.
    maxInvalidTime: 'Maximum must be a time above zero, like 15:00.',
    // Which way is good. A count of words read is better higher; a time is better lower.
    // Changing it keeps every range's scores and swaps which end is the best one.
    direction: 'Better score',
    higherIsBetter: 'Higher is better',
    lowerIsBetter: 'Lower is better',
    // The two errors under the Maximum field. The field may be left blank, which is a
    // benchmark with no maximum; maxInvalid is for a value that is not a number above
    // zero, and topAboveMax for a top range whose lowest score is above the maximum.
    maxInvalid: 'Maximum must be a number above zero.',
    topAboveMax: 'The top range starts above the maximum.',

    // Making a second benchmark from this one, in the same class: with only what it is
    // and its ranges, or with every session and the scores in them.
    duplicate: 'Duplicate',
    duplicateEmpty: 'Duplicate without sessions',
    duplicateWithSessions: 'Duplicate with sessions',

    // Set up rather than added: what a teacher has just finished is a test that now
    // exists to give, not a row in a list.
    setUp: (name: string) => `Set up "${name}"`,

    // What was deleted, and what went with it. The sittings and the results are named
    // because they are the part a teacher would not think to expect.
    deleted: (name: string, sittings: number, results: number) =>
      results === 0
        ? `Deleted "${name}".`
        : `Deleted "${name}", ${count(sittings, { one: 'session', other: 'sessions' })}, and ${count(
            results,
            { one: 'result', other: 'results' },
          )}.`,
  },

  // The panel one sitting is set up in.
  sitting: {
    // Name, not "Called". What a thing is called is "name" everywhere else in the app,
    // and one idea does not get two words.
    called: common.name,
    // What the empty box is. Not "Autumn", which is a name rather than a label: a teacher
    // who screens by week would find someone else's vocabulary already in the box.
    namePlaceholder: 'New session',
    dateGiven: 'Date given',
    // The note under the date field in the session panel, which has no grading period
    // field.
    noGradingPeriod: 'Sessions are not tied to a grading period.',

    ownRanges: 'This session has its own',
    // Whose ranges are showing when the sitting has none of its own.
    fromTest: (name: string, unit: string | undefined) =>
      unit === undefined ? `From ${name}.` : `From ${name}, in ${unit}.`,

    // Making a second session from this one, under the same benchmark.
    duplicate: 'Duplicate',
    duplicateEmpty: 'Duplicate without scores',
    duplicateWithScores: 'Duplicate with scores',
    // The toast after either, naming the copy by what it was called.
    added: (label: string) => `Added "${label}"`,

    deleted: (label: string, results: number) =>
      results === 0
        ? `Deleted "${label}".`
        : `Deleted "${label}" and ${count(results, { one: 'result', other: 'results' })}.`,

    // A session put under a different benchmark. The results go with it unchanged, so what
    // is said is what they will now be read against. Each line appears under the benchmark
    // box only when it is true of this move, before the save.
    move: {
      // The two benchmarks do not count in the same thing. A benchmark with no units is
      // said to have none, since "scored in" nothing is not a sentence.
      units: (from: string, fromUnit: string | undefined, to: string, toUnit: string | undefined) =>
        `${scoredIn(from, fromUnit)}, and ${scoredIn(to, toUnit)}.`,
      // Results that land in a range of a different name under the new benchmark's ranges.
      changingRange: (results: number) =>
        `${count(results, { one: 'result', other: 'results' })} will fall in a different range.`,
      // Results the new benchmark would have refused had they been typed into it.
      aboveMax: (results: number, max: string) =>
        `${count(results, { one: 'result is', other: 'results are' })} above the maximum of ${max}.`,
      // Classes that sat this session and have not set the new benchmark up.
      stayingBehind: (classes: readonly string[], to: string, from: string) =>
        `${commaList(classes)}: no ${to}, so the session stays under ${from} there.`,
      // The toast after the save, which offers Undo.
      moved: (label: string, to: string) => `Moved "${label}" to ${to}.`,
    },
  },

  // Nothing to show, and what to do about it.
  empty: {
    none: 'No benchmarks yet',
    // The body under `none`, in the grid and the list, above the Add benchmark button. It
    // names both steps: the benchmark, then its sessions.
    noneBody: 'Add a benchmark, then a session each time it is given.',

    // The list when the class has benchmarks and the search leaves none on screen. The
    // shared sentence.
    noMatch: common.nothingMatches,

    // A benchmark with no sessions: notGiven is the grid's empty state, which names the
    // benchmark, and notGivenYet is the line on its card in the list.
    notGiven: (name: string) => `"${name}" not given yet`,
    notGivenYet: 'Not given yet',

    // No roster at all. The same sentence the grades grid says, because it is the same
    // gap and the same fix.
    noStudents: grid.empty.noStudents,
    noStudentsBody: grid.empty.noStudentsBody,
    // Nobody in the class, under one opened sitting, where the heading above already says
    // which sitting this is.
    noStudentsInSitting: 'No students in this class.',
  },

  // Nothing to show for one child in one sitting. An en dash rather than a zero, which
  // would be a score.
  noScore: grid.summary.none,
}
