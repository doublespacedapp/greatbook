import { count } from '../format'

// The Class panel: the facts that belong to one class rather than to the gradebook, and
// the grading periods it is marked in.
//
// The tab list is here rather than under Grading because what it decides is which tabs
// this class has, which is a fact about the class. Nothing in it changes a grade, so
// Grading was the wrong shelf for it.
export const setupClass = {
  // Moving a whole class about: a second copy of it, a file of it, or a file into it.
  duplicate: 'Duplicate',
  exportTemplate: 'Export template',
  importTemplate: 'Import template',
  addClass: 'Add class',
  // What a duplicate is called before the teacher renames it, offered in a field they
  // can type over.
  copyName: (name: string) => `${name} copy`,

  className: 'Class name',
  // What the empty box is, in the words the subjects add row uses for its own. Not an
  // example: a placeholder reading "Period 3" would put an answer in the box and teach a
  // vocabulary to a teacher who names their classes some other way.
  namePlaceholder: 'New class',
  gradeLevel: 'Grade level',
  // The first choice in the grade level menu, for a class that is not for one grade.
  noGradeLevel: 'No grade level',

  // What the class holds, on one line under the fields of the Class panel.
  contents: (students: number, assignments: number, subjects: number, standards: number) =>
    `${count(students, { one: 'student', other: 'students' })}, ${count(assignments, { one: 'assignment', other: 'assignments' })}, ${count(subjects, { one: 'subject', other: 'subjects' })}, ${count(standards, { one: 'standard', other: 'standards' })}.`,

  // Bringing a whole class in from Google Classroom. Shown to every teacher and only
  // working for one who has the premium version: a button they can see but cannot press says
  // what buying gets them better than a list of features would.
  //
  // classroomBody is the sentence under the heading, above the import button.
  classroom: 'Google Classroom',
  classroomBody: 'Imports students, assignments and grades from a Google Classroom download.',
  classroomImport: 'Import from Google Classroom',

  // Deleting the class. deleteClass is the button at the foot of the Class panel;
  // deleteBody is the dialog's sentence counting what is deleted, and deleteConfirm is
  // the dialog's confirming button.
  deleteClass: 'Delete class',
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteBody: (students: number, assignments: number, scores: number) =>
    `Deletes ${count(students, { one: 'student', other: 'students' })}, ${count(assignments, { one: 'assignment', other: 'assignments' })}, and ${count(scores, { one: 'score', other: 'scores' })}.`,
  deleteConfirm: 'Delete class',
  deleted: (name: string) => `Deleted ${name} and everything in it.`,
}

// Which tabs this class has, and the order the bar draws them in.
//
// One list, because those are two halves of one decision: a teacher saying they take no
// behavior notes and a teacher saying Reports comes first are both saying what their bar
// is. It replaced a block of five switches headed "Extra tabs", which could answer only
// the first half and only about five of the tabs.
//
// No tab names here. Each row says what the bar says, taken from the view registry, so
// the list and the bar cannot come to call a tab two different things.
export const tabList = {
  title: 'Tabs',

  // The one row with no switch. Said on the row rather than on a switched-off switch,
  // because a control that is off reports no hover and a teacher reading with a keyboard
  // would never reach it. See PaidOnly, which states the same rule.
  alwaysOn: 'Always on.',
}

// The quarters, trimesters or semesters this class is marked in. One class at a time,
// because they belong to one: changing Period 3's leaves Period 5's where they are.
export const gradingPeriods = {
  title: 'Grading periods',

  starts: 'Starts',
  ends: 'Ends',
  periodName: 'Grading period name',
  // Each date box says which period it belongs to, because the two look alike in a row.
  startsFor: (name: string) => `${name} starts`,
  endsFor: (name: string) => `${name} ends`,

  // The error toast for a period that ends before it starts. The schema refuses such a
  // period, and the app writes before it validates, so this is said before anything is
  // written. Shown in Setup and in first run.
  backwards: 'A grading period must end on or after it starts.',

  // The error toast for dates that cover a day another period already covers, naming that
  // period. Refused as it is typed, because the dates decide which period work counts
  // toward and a shared day would count work in both.
  overlaps: (other: string) => `These dates overlap "${other}".`,

  // The toast after a period that held work is removed, and its second line. The work
  // stays where it is, outside every period.
  holds: (name: string, used: number) =>
    `"${name}" held ${count(used, { one: 'assignment', other: 'assignments' })}.`,
  // The toast after a period that held no work is removed. It carries Undo.
  removed: (name: string) => `Removed ${name}`,
  holdsFix: 'They are kept, outside any grading period until one covers their dates.',

  // The empty state of the grading periods list, in Setup and in first run.
  none: 'No grading periods yet.',

  // What the empty box is, in the words the subjects add row uses for its own: "New
  // subject" there, this here. It read "Quarter 3", which is a name rather than a label --
  // a teacher adding their third quarter saw the answer already in the box, and one
  // marking in trimesters saw the wrong vocabulary.
  newPlaceholder: 'New grading period',
  newName: 'New grading period name',
  newStarts: 'New grading period starts',
  newEnds: 'New grading period ends',
}
