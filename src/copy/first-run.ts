import { common } from './common'
import { count } from './format'
import { grid } from './grid'

// The first minutes: three short steps that set a gradebook up, the same steps again when
// a second class is added, and the one screen that asks where the gradebook is kept.
//
// Nothing is written until the last step. Headings are noun phrases and buttons are a
// verb and a noun, as docs/copy.md sets out.

// How the teacher teaches, which decides a placeholder and whether a label is plural.
// Written out here rather than imported: copy depends on nothing.
type Shape = 'oneClassManySubjects' | 'manyClassesOneSubject'

// Setting the gradebook up, or adding another class to one that already exists.
type Mode = 'first' | 'addClass'

// One field of a name the paste was split into.
type NamePart = 'firstName' | 'middleName' | 'lastName'

// Where a gradebook can be kept, as the two buttons that choose one.
type Place = 'deviceFile' | 'drive'

export const firstRun = {
  // The bar over the wizard. The app naming itself, at the one moment there is no
  // gradebook yet to put a name to.
  appName: 'Greatbook',

  // Which step of how many. Adding a class skips the first step, so both numbers are
  // given rather than only the one that moves.
  step: (n: number, total: number) => `Step ${String(n)} of ${String(total)}`,

  // Step one: the shape of the teaching. The two shapes are named for the rooms they
  // describe rather than for the data model, and each body names the school level, because
  // a teacher recognizes "elementary and homeroom" faster than either title.
  shape: {
    // The heading of step one, over the two shapes.
    title: 'Classes and subjects',
    oneClassManySubjects: 'One class, several subjects',
    oneClassManySubjectsBody: 'Elementary and homeroom.',
    manyClassesOneSubject: 'Several classes, one subject',
    manyClassesOneSubjectBody: 'Middle and high school.',
  },

  // A look at the sample, offered from the very first screen. It is a look and not an
  // adoption, so the way back is worded as returning rather than as leaving.
  //
  // "Try a sample" rather than "Try a sample class": the sample is two classes, because
  // everything the app does between classes is invisible in one. The button said class
  // while what it opened had a picker with two in it.
  //
  // It used to be a text link in the footer of the wizard's first step, which put it
  // behind the question it exists to help answer: a teacher deciding whether this app is
  // for them had to say they were starting a new gradebook before they were allowed to
  // look at one. The way back says "the start" rather than "setting up" for the same
  // reason -- nobody has started setting anything up yet.
  sample: {
    offer: 'Try a sample',
    // The line under the "Try a sample" button on the welcome screen: what the sample
    // is, and that it is not saved.
    why: 'Two sample classes. Nothing is saved.',
    leave: 'Back to the start',
  },

  // A class another teacher saved to a file and sent over, opened here because this
  // teacher has no gradebook yet to open it into.
  //
  // It fills the steps in rather than skipping them. What arrives is somebody else's
  // class, and its name, its subjects and its dates are exactly the parts that are about
  // to stop being theirs, so they are shown as answers to edit rather than settled.
  template: {
    offer: 'Start from a template',
    // The line at the top of step two when a template filled it in. It names the file the
    // class came from.
    opened: (fileName: string) => `From ${fileName}. Edit anything below.`,
    // The checkbox in step two that also brings in the template's students, with their
    // count. Off unless it is checked.
    bringStudents: (students: number) =>
      `Include the template's ${count(students, { one: 'student', other: 'students' })}`,
  },

  // Step two: the class itself.
  //
  // The class name, the grade level and the subject list are the Class and Subjects
  // panels' own fields, and they are labeled in those panels' words rather than in a
  // second set here: a teacher who answers a question in the wizard and then goes to
  // change the answer should meet the same words. Only the heading over the subject list
  // is said here, because Setup does not have to ask which shape of class it is.
  class: {
    title: 'Set up your class',
    // One subject or several, by the answer to the first step.
    subjects: (shape: Shape) => (shape === 'oneClassManySubjects' ? 'Subjects' : common.subject),
    // What a subject with nothing typed in it is called, so its remove button still says
    // what it removes.
    thisSubject: 'this subject',
  },

  // Starting from a Google Classroom grades download.
  classroom: {
    start: 'Start from a Google Classroom download',
    // The path through Classroom, spelled out in the order the clicks happen, because a
    // teacher who has to go and find the file will not come back for a second hint.
    where: 'In Classroom: Classwork, any assignment, then the gear: Download all grades as CSV.',
    // The checkbox in step two that also brings in the assignments and marks the download
    // holds, with a count of each.
    bringInToo: (work: number, marks: number) =>
      `Include ${count(work, { one: 'assignment', other: 'assignments' })} and ${count(marks, {
        one: 'mark',
        other: 'marks',
      })}`,
  },

  // The class list, pasted or typed, and the split of every name shown beside it.
  roster: {
    // The line under the class list box, naming the shapes a pasted name can take. Setup's
    // "Add many at once" box reads the same entry from here.
    help: 'One name per line. The last word is the last name; "Last, First" also works.',
    // Over the split, naming its three columns.
    split: 'First, middle, last.',
    none: 'No students yet',
    // How many names the paste made. The same sentence the grid says under its Student
    // heading, taken from there rather than written a second time.
    studentCount: grid.header.studentCount,
    // One box of a split name, said with its row, because nothing beside it says which
    // row it belongs to.
    namePart: (part: NamePart, row: number) =>
      `${part === 'firstName' ? 'First' : part === 'middleName' ? 'Middle' : 'Last'} name, row ${String(row)}`,
  },

  // Step three: the grading periods, and the grading settings. Adding a class does not
  // ask about dates -- it inherits them -- so the heading names the half that is left.
  //
  // The list itself, and every question under it, is the Grading panel's and the Class
  // panel's, in their words. Only the step's own heading is here.
  terms: {
    // The heading of step three, by whether a class is being added.
    title: (mode: Mode) => (mode === 'addClass' ? 'Grading' : 'Grading periods'),
  },

  // The heading over the questions the Grading panel asks, which is the only word of that
  // section written here.
  grading: {
    heading: 'Grading',
  },

  // Where dated backups go, asked once here.
  backups: {
    heading: 'Backups',
    // The line under the Backups heading in step three.
    body: 'Dated backups are kept in a folder you choose.',
    choose: 'Choose a folder',
    // The same button once a folder has been chosen.
    change: 'Choose another folder',
    // The line beside the button once a folder has been chosen, naming the folder as the
    // teacher named it.
    goTo: (where: string) => `Kept in ${where}.`,
  },

  // The last button of the wizard: it opens a new gradebook, or adds a class to the one
  // already open.
  finish: (mode: Mode) => (mode === 'addClass' ? 'Add class' : 'Open gradebook'),

  // The welcome screen before the wizard, which offers a new gradebook, an existing one,
  // or the sample.
  //
  // A teacher opening the app on a second computer has a gradebook already and cannot
  // reach Settings to say so, because Settings is inside an app that does not open until
  // a gradebook exists. This screen is where an existing gradebook is opened.
  wayIn: {
    title: 'Welcome to Greatbook',
    // The line under the welcome heading, over the two buttons it names.
    body: 'Start a new gradebook, or open one you already have.',
    fresh: 'Start a new gradebook',
    // The second button on the welcome screen. It leads to the two places a gradebook can
    // be opened from.
    already: 'Open an existing gradebook',
    // The two places one can be. The file is free and needs no sign-in; Drive is the paid
    // part and the reason a teacher is on a second computer at all.
    fromFile: 'Open a file on this computer',
    fromDrive: 'Open from Google Drive',
    back: 'Back',
    // Shown under "Open from Google Drive" when the account signed in to holds no
    // gradebook.
    noneInDrive: 'No gradebook in that Google account. Try another account.',
    // Shown under "Open a file on this computer" when the chosen file is not a gradebook.
    noneInFile: 'That file is not a gradebook.',
    // The three lines shown under "Open from Google Drive" on a computer where the premium
    // version is not on. A gradebook reaches Drive only from the computer it is on, so
    // the steps name that computer.
    //
    // In the app's own words, which are set down in copy/license: "the premium version" for
    // the thing and "key" for what unlocks it, never "license". And sync rather than
    // backup, because this app uses backup for the dated copies kept in a folder.
    driveElsewhere: 'Keeping a copy in Google Drive is a premium feature.',
    // The second line: what to do, and on which computer.
    driveSteps:
      'On the computer that has your gradebook: get the premium version, then turn on Google Drive in Settings.',
    // The third line, over the key field. The key is asked for here because Settings
    // cannot be reached until a gradebook exists.
    needsKey: 'Then paste your key here and open it.',
    opening: 'Opening…',
  },

  // The screen that asks for the gradebook's file, shown once, after the wizard and
  // before the gradebook opens.
  //
  // A gradebook held only in browser storage is lost when the browser's data is cleared,
  // so the file is asked for here rather than left to Settings.
  place: {
    // The heading of the screen.
    title: 'Gradebook file',
    // The line under the heading.
    body: 'Choose a file on your computer. Greatbook saves every change to it.',
    // The label of the name field, in the words Settings uses for the same field. The
    // name is asked for here because the file is named after it.
    nameLabel: 'Gradebook name',
    // The line under the name field.
    nameHint: 'The file is named after this.',
    choose: (where: Place) => (where === 'deviceFile' ? 'Save gradebook' : 'Use Google Drive'),
    // Shown when the file dialog closed with no file chosen.
    nothingChosen: 'No file chosen. Your classes are saved on this computer.',
    // Shown after the dialog has come back empty twice, over the button below. A school
    // can forbid the file dialog by policy.
    walled: 'If no dialog opens, this computer may block it.',
    // The button under that line, which opens the gradebook with no file.
    carryOn: 'Continue without a file',
  },
}
