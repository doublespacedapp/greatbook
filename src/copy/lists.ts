import { common } from './common'
import { count } from './format'

// What a check says once it has been answered, named here rather than only on the object
// below because the clipboard's own sentences quote them and an object cannot read itself
// while it is being built.
const checked = 'Yes'
const unchecked = 'No'

// The columns a class keeps for itself: seating groups, slips returned, star student.
//
// The tab's name repeats the word `common.layout.list` already uses for the list-versus-grid
// shape every data tab offers, and that is a deliberate exception rather than an oversight:
// the teacher's word for this thing is a list, and the alternatives were all further from
// what they would say. Recorded in docs/copy.md as the one place the app says one word for
// two ideas.
export const lists = {
  // The toolbar's create action. A plus and the word, like every other tab's, and it does
  // not rename itself once the class has a column.
  add: 'Add list',

  // What the tab is narrowed to. The label is the shared noun and the unfiltered state is
  // the shared word for the whole of a set, the way the Schedule tab's student filter does
  // it.
  student: common.student,
  everyStudent: common.all,

  // The tab for a class with no lists. The body sits under the title and above the Add
  // list button, and says what a list is.
  empty: {
    title: 'No lists yet',
    body: 'A list holds one answer per student.',
    // The class has lists, and the search or the categories left none on screen.
    noMatch: common.nothingMatches,
  },

  // A column with no answer for this student. Said rather than left blank, because a blank
  // cell is the one thing that cannot tell "nobody has looked" from "the answer is no" --
  // which is the reason a check stores a real yes or no rather than existing or not.
  notSet: 'Not set',

  // What a check says once it has been answered. Not common.yes and common.no, because the
  // app has neither: nothing else in it asks a yes-or-no question about a child.
  checked,
  unchecked,

  // The label on the grid-or-groups switch. "Show lists as" rather than the grades tab's
  // "Show grades as", because what the two shapes hold is columns rather than marks --
  // the same sentence shape every other data tab's switch uses.
  showAs: 'Show lists as',

  // Which column the grouped view is showing. Not a filter that hides anything -- the view
  // is one column at a time -- so it is named for the thing rather than for the narrowing,
  // the way the benchmarks tab names its test.
  whichList: 'List',

  // A column's own heading in the grouped view, and the pile left over.
  //
  // The heading for that pile is `notSet` above rather than a second copy of the same two
  // words: a cell with no answer and the group of students with no answer are one idea, and
  // the copy audit reports anything the app says in two places.
  group: {
    // How many are in a group, beside its heading. A count rather than a fraction: a
    // teacher arranging seating wants to see the groups are even, and the total is the
    // roster they already know. The forms go to `count`, which supplies the number.
    students: { one: 'student', other: 'students' },
  },

  // The toasts shown when a name is refused: `taken` when the list panel is saved with a
  // name another list in the class has, `choiceTaken` when a choice is given a name
  // another choice in the same list has.
  taken: (name: string) => `A list named ${name} already exists`,
  choiceTaken: (name: string) => `A choice named ${name} already exists`,

  // Copying answers out of the grid and pasting them back in, worded the way the grades
  // grid's clipboard is, because the two do the same job and a teacher meets both.
  //
  // The reason this feature exists is reuse rather than exchange: one child's answer is
  // usually the answer for several of them, so copying a cell and pasting it over a column
  // is the gesture, and these sentences report how much of it landed.
  clipboard: {
    pasted: (n: number) => `Pasted ${count(n, { one: 'answer', other: 'answers' })}.`,
    // One reason rather than all of them, for the reason grid.clipboard.skipped gives: a
    // column pasted into the wrong place fails the same way in every row, and thirty
    // copies of one sentence says no more than one.
    skipped: (n: number, reason: string) =>
      `${count(n, { one: 'cell', other: 'cells' })} skipped: ${reason}`,
    // The toast shown when a paste into the grid finds no answers on the clipboard.
    nothingToPaste: 'No answers on the clipboard.',

    // Why one cell was passed over, given as the reason in `skipped`. Each names the list
    // and quotes the pasted text it could not use; noSuchStudent names the pasted student.
    noSuchChoice: (list: string, label: string) => `${list} has no choice named ${label}`,
    noSuchStudent: (name: string) => `No student named ${name} in this class`,
    // A column that takes one answer, handed several. Said as the column's own limit
    // rather than as a count of what arrived, since that is the part a teacher can act on.
    onlyOneAnswer: (list: string) => `${list} takes only one answer`,
    // Pasted text that is not the kind of answer the list takes: the list, the kind, and
    // the text that was pasted.
    notANumber: (list: string, text: string) => `${list} takes a number, not ${text}`,
    notADate: (list: string, text: string) => `${list} takes a date, not ${text}`,
    notATime: (list: string, text: string) => `${list} takes a time, not ${text}`,
    // The same for a yes-or-no list. The two accepted words are `checked` and `unchecked`.
    notYesOrNo: (list: string, text: string) =>
      `${list} takes ${checked} or ${unchecked}, not ${text}`,
    // A block of answers moved to a column that keeps a different kind of thing, which is
    // reachable only by copying one column and pasting into another. Names the kind the
    // column does take, in the same words its own heading says under its name.
    wrongKind: (list: string, takes: string) => `${list} takes ${takes}`,
  },

  // The column the Setup panel puts the count in.
  answeredColumn: 'Answered',

  // Setting a column up, typed. The nouns it shares with the rest of the app -- student,
  // name -- come from common.
  panel: {
    newList: 'New list',
    editList: 'Edit list',
    // What kind of answer the column takes. "Answers" rather than "Type", because a
    // teacher setting up a column is choosing what they will be writing in it, and "type"
    // is what a programmer calls it.
    takes: 'Answers',
    choices: 'Choices',
    addChoice: 'Add choice',
    // The swatch on one choice's row, which is a color button with nothing written on it --
    // so the name of the choice it belongs to is what makes it findable by a screen reader
    // and distinguishable from the four above it. The subjects panel names its swatches the
    // same way.
    colorFor: (label: string) => `Color for ${label}`,
    // The accessible name of the swatch on the add row, which belongs to no choice yet.
    colorForNewChoice: 'Color for new choice',
    // One choice's own name box. Named for the choice rather than borrowing common.name,
    // which the column's own name box already uses: a panel holding five inputs all called
    // "Name" is one a screen reader cannot tell apart, and a teacher tabbing through hears
    // the same word five times.
    choiceNameFor: (label: string) => `Name of ${label}`,
    // The column's own two pickers, named for the column the way the subjects panel names
    // a subject's. A picker with nothing written on it needs the thing it belongs to said.
    symbolFor: (name: string) => `Symbol for ${name}`,
    colorForList: (name: string) => `Color for ${name}`,
    // What a number is of, shown after it in the cell. An example in the box rather than a
    // sentence under the label: the word "Unit" plus "points" says the whole thing, and
    // docs/copy.md asks a subtext to earn its place.
    unit: 'Unit',
    unitExample: 'points',
    note: 'Note',
    // The line under the Answers field in the list panel when a different kind is chosen
    // for a list that has answers: how many answers saving will clear. Answers are not
    // converted from one kind to another.
    changingKindClears: (n: number) =>
      n === 1 ? 'Clears 1 answer in this list.' : `Clears ${String(n)} answers in this list.`,
    // Making another column from this one, which is how a teacher keeps this term's
    // seating beside last term's.
    duplicate: 'Duplicate',
    duplicateEmpty: 'Duplicate without answers',
    duplicateWithAnswers: 'Duplicate with answers',
  },

  // A choice a student holds will not go, and the count is the way to them -- the same
  // promise a behavior and a contact method already make.
  choiceInUse: (n: number) =>
    n === 1 ? '1 student has this choice' : `${String(n)} students have this choice`,

  // Taking a column off the tab. Named, because a teacher pressing this has several in
  // front of them and needs to know which one went.
  removed: (name: string) => `Removed ${name}`,

  // How many students have been answered for, beside a column in Setup. A fraction rather
  // than a count, because what a teacher wants to know is who is left.
  answered: (n: number, of: number) => `${String(n)} of ${String(of)} answered`,

  // The kinds of answer a list can take, as a teacher chooses between them.
  //
  // Named for what the teacher does rather than for the shape stored: "Choose one" rather
  // than an option set, "Yes or no" rather than a check, because the word in the editor is
  // read by somebody deciding what their column is for.
  kind: {
    check: 'Yes or no',
    chooseOne: 'Choose one',
    chooseSeveral: 'Choose several',
    number: 'Number',
    text: 'Text',
    // A separate entry in the chooser rather than a switch beside it, because a teacher is
    // deciding what the column is for -- a bus stop or a paragraph about a child -- rather
    // than choosing text and then how tall the box is.
    longText: 'Long text',
    date: 'Date',
    time: 'Time',
    student: 'Another student',
    severalStudents: 'Several students',
  },
}
