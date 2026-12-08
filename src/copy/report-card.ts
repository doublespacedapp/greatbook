import { count, possessive } from './format'

// The report card: one student at a time, one report, and what a parent reads.
//
// The words a subject's grade and levels are said in are here rather than in ./grid,
// because a card is read once by somebody who has never seen the app. "No scores yet"
// beside a standard is a sentence to a parent, not a gap in a spreadsheet.
export const reportCard = {
  // The tab for a class that has students and no report, which is every new class. The
  // Add report button sits under these words. A class with no students says what the
  // other tabs say, from ./common.
  empty: {
    noReports: 'No reports yet',
    noReportsBody: 'A report covers the dates you choose and has a card for each student.',
  },

  // Reports themselves: a teacher makes as many as they need, each over its own dates.
  //
  // A grading period is a different thing, and these words keep the two apart on screen.
  // A period decides which period a piece of work counts toward, so a class has one run
  // of them and they may not overlap. A report is a document a teacher chooses to issue,
  // so there can be any number and they are free to overlap.
  report: 'Report',
  // The button that opens the report panel for a new report, and that panel's heading.
  // Add is the verb on every button that adds; see docs/copy.md.
  addReport: 'Add report',
  editReport: 'Edit report',
  deleteReport: 'Delete report',
  reportName: 'Name',
  // What the empty box is, the way every other name field in the app says its own. It read
  // as a list of examples, which put a vocabulary in front of a teacher who had not asked
  // for one.
  reportNamePlaceholder: 'New report',
  deleted: (name: string) => `Deleted "${name}".`,
  // The count matters: deleting a report takes the cards written on it, which is the one
  // thing here a teacher cannot get back by making the report again.
  deletedWithCards: (name: string, cards: number) =>
    `Deleted "${name}" and ${count(cards, { one: 'card', other: 'cards' })}.`,

  // Said where a section of the card has nothing in it for this child over these dates.
  // Printed rather than left blank, because "nothing recorded" is an answer a parent came
  // in for, and because a section that vanishes makes the option look broken.
  nothingInThese: 'Nothing in these dates.',

  // The line under a subject on a card whose report includes standards, when none of the
  // subject's work in the report's dates has a standard on it.
  noStandardsForBreakdown: 'No standards on this work.',

  // The two ruled lines at the foot of a printed card, which a card sent home is signed
  // and dated on. Printed only: there is nothing to sign on a screen.
  sign: {
    signature: 'Signature',
    date: 'Date',
  },

  // What the report puts on its cards, chosen per report because a quarterly card and a
  // summary written for a conference are not the same document.
  //
  // The label is one word: the panel it heads is a list of things to tick, and "Include on
  // the cards" spent four of them saying what the checkboxes already say.
  includes: 'Include',
  include: {
    grades: 'Grades',
    // The two that go underneath a subject's mark. Both, either, or neither -- and neither
    // leaves the subject and its grade, which is what most cards outside a standards-based
    // school are. Named by the thing itself: the indent under Grades says where they go.
    standards: 'Standards',
    categories: 'Categories',
    benchmarks: 'Benchmarks',
    behaviors: 'Behaviors',
    contacts: 'Contacts',
    // Said beside an option whose tab the class has switched off. The option still means
    // something and the card still knows how to print it -- the section is held back
    // while the tab is away, and comes back with everything in it the moment the tab
    // does. Nothing is lost by switching a tab off, which is why this is a note rather
    // than a warning.
    tabOff: '(tab is off)',
    // Said beside the two indented options while Grades is off. They sit under a subject's
    // mark, so with no mark on the card there is nowhere for them to go. Shown and switched
    // off rather than taken away, so what they are and where they belong is still readable.
    needsGrades: '',
  },

  // The columns of the categories block, in the order they are read: what the category is,
  // how much of it was left out, how much it is worth, what was scored, what that comes to,
  // and the arithmetic behind it.
  //
  // The weight and the drop are here because they are what makes these percents add up to
  // the one beside the subject. Without them a parent cannot see why a 100% and a 60% did
  // not average to 80.
  category: {
    dropped: 'Dropped',
    weight: 'Weight',
    grade: 'Grade',
    points: 'Points',
    // "8 / 10" with the word left off, because the column heading says it once.
    outOf: (earned: string, possible: string) => `${earned} / ${possible}`,

    // Opening a category to see the work behind its number, the way a standard's own name
    // opens. Named for a screen reader, which reaches the button without the column.
    //
    // The popover is the name and then the list, and nothing else -- the same two parts a
    // standard shows, in the same order, so a teacher who has opened one can read the
    // other. It carried a line saying what the category was worth and a footer naming how
    // many were dropped; both are on the row it opens from, and the struck-through rows in
    // the list are a better answer to "which ones" than a count.
    explain: (name: string) => `Show the work in ${name}`,
  },

  finalizedCount: (n: number) => `${String(n)} finalized`,
  previousStudent: 'Previous student',
  nextStudent: 'Next student',

  // Whether the card is still being written or has been settled. Said as one word beside
  // the student's name, and again as the label on the padlock in the rail.
  status: {
    finalized: 'Finalized',
    draft: 'Draft',
  },

  // The card itself, named for anyone who cannot see it.
  cardLabel: (student: string) => `Report card for ${student}`,

  // The banner at the top of a finalized card, on screen only. The date is the day the
  // card was finalized: the card shows the grades as they were then, and a score entered
  // afterwards does not change it.
  finalizedOn: (when: string) => `Grades as of ${when}.`,
  // The toast. The student's name and the grading period are the teacher's own words, and
  // whose card it is is said with possessive() so a language that does not form
  // possessives with an apostrophe changes one function rather than this sentence.
  finalizedToast: (student: string, term: string) =>
    `Finalized ${possessive(student)} ${term} report card`,
  // The same sentence for the way back, so Reopen answers as Finalize does.
  reopenedToast: (student: string, term: string) =>
    `Reopened ${possessive(student)} ${term} report card`,

  finalize: 'Finalize',
  reopen: 'Reopen',

  // Nothing was marked in this grading period, so there is no card to draw yet.
  noGradedWork: (term: string) => `No graded work in ${term} yet.`,

  // A number said as a percent. The sign's place is the language's, so it is here rather
  // than built beside the number.
  percent: (whole: string) => `${whole}%`,

  // One subject on the card: the course grade, a level for each standard with the
  // evidence behind it, and the teacher's own grade and comment.
  subject: {
    noGradedWorkYet: 'No graded work yet',
    // "8 / 10 points", the arithmetic behind the percent beside it.
    points: (earned: string, possible: string) => `${earned} / ${possible} points`,

    // A subject whose work has no standards on it. The same sentence as
    // noStandardsForBreakdown above. No component reads this entry.
    noStandardsTagged: 'No standards on this work.',
    // A standard nothing has been marked against yet. Two forms because the row and the
    // frozen card are different widths, and neither is the other's abbreviation.
    noScoresYet: 'No scores yet',
    noScores: 'No scores',

    // What the teacher's own mark is called. A class marked on standards only has no
    // percent to overrule, so what they are setting is a level.
    gradeLabel: (standardsMode: boolean) => (standardsMode ? 'Overall level' : 'Report card grade'),
    // The two fields, named for a screen reader, which needs the subject because the same
    // pair repeats down the card.
    gradeFieldLabel: (subject: string) => `${subject} report card grade`,
    commentFieldLabel: (subject: string) => `${subject} comment`,

    // Opening a standard on the scores behind its level, because a level with no working
    // shown is a number a parent cannot question. The handle is the standard's own name,
    // which is where a category's is too.
    //
    // The popover said the level was the average of this work and repeated the level and
    // its percent underneath. Both are columns on the row it opens from now, so it said
    // them twice and buried the list -- the one thing only the popover can show.
    explainLevel: (code: string) => `Explain the level for ${code}`,
  },

  // The screening beside one subject. Nothing here feeds the course grade, the standard
  // levels, or the report card grade.
  benchmarks: {
    // A sitting the student was not there for, or that has not happened yet.
    notAssessed: 'Not assessed',
  },

  // Comments a teacher writes once and uses again. The comments themselves are the
  // teacher's own words and are kept in their gradebook, so none of them are here.
  comments: {
    title: 'Comments bank',
    // The bank's popover with no comments in it.
    none: 'No comments yet.',
    // The button at the foot of the popover that adds the comment in the box to the bank.
    save: 'Save comment to bank',
    // Remove rather than delete: the comment stays on every card that already used it.
    removeFromBank: 'Remove from bank',
    // The toast after one is removed, which carries Undo.
    removedFromBank: 'Removed from the comments bank.',
  },
}
