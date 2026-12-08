import { curriculum } from '../curriculum'
import { commaList, count, present } from '../format'

// The shape of a grade level, written out here rather than imported: copy depends on
// nothing, and this union is small enough that repeating it is cheaper than an edge from
// the catalog to the domain.
type Level = number | 'K' | 'other'

// Bringing a class in from the grades download Google Classroom gives a teacher.
//
// Every sentence here is read while nothing has changed yet. The dialog shows what would
// happen and changes nothing until Import is pressed, so the words are a description of a
// plan rather than a report of a result.
export const classroomImport = {
  title: 'Import from Google Classroom',
  // The dialog's description: where the file comes from in Google Classroom, in the order
  // a teacher clicks it. The download is on an assignment's student work page, so the
  // assignment is named as a step. Any assignment will do; the file holds the whole class.
  description:
    'In Google Classroom: Classwork, any assignment, the gear on the student work page, Download all grades as CSV. Nothing changes until you press Import.',
  chooseFile: 'Choose file',

  // The label over the list of the file's assignments, each with a checkbox.
  work: 'Assignments to import',
  // An assignment the gradebook already has. It is left alone unless the teacher says
  // otherwise, because they may well have graded it themselves since.
  alreadyHere: 'already here',
  // On each assignment's row: how many marks the file holds for it.
  marks: (n: number) => count(n, { one: 'mark', other: 'marks' }),
  outOf: 'out of',
  // Under the list, about the "out of" box on each row.
  outOfHelp: 'Blank uses the largest mark in the column.',

  addNewStudents: 'Add students in the file who are not in this class',

  // The label and hint over the students in the file that nothing could be matched to,
  // each with a menu of the class's unmatched students. Some are new and some are a
  // student the class has under another name. Comparing names cannot tell those apart, so
  // the teacher is asked once, and the answer is written down and not asked again.
  pairTitle: 'Unmatched students',
  pairHint: 'Not in this class under these names. Match any who are here under another name.',
  pairAsNew: 'Add as new',
  // The roster side, said as a count rather than a list, because the list is right there
  // in the menu beside it.
  pairLeftOver: (n: number) =>
    `${count(n, { one: 'student in this class is', other: 'students in this class are' })} not in the file and can be chosen here.`,
  // A student the file and the gradebook agree on only by name. Worth checking, because
  // two children can share one, and this is the moment to catch it.
  matchedByName: (names: readonly string[]) =>
    `Matched by name, not by an earlier import: ${commaList(names)}.`,
  notInFile: (n: number) =>
    `${count(n, {
      one: 'student in this class is',
      other: 'students in this class are',
    })} not in the file.`,
  // In the plan, the assignments an earlier import of this course brought in that this
  // file does not hold.
  absentFromFile: (titles: readonly string[]) =>
    `Imported before, not in this file: ${commaList(titles)}.`,

  // The label over the choice between keeping the marks already here and using the
  // file's, counting the marks that disagree. The teacher chooses once, for all of them.
  conflicts: (n: number) =>
    count(n, {
      one: 'mark here differs from the file',
      other: 'marks here differ from the file',
    }),
  keepMine: 'Keep mine',
  useTheirs: "Use the file's",

  // In the plan, how many cells of the file are not imported because they hold no mark.
  skipped: (n: number) => `${count(n, { one: 'cell', other: 'cells' })} skipped: not a mark.`,

  // What is about to happen, in one line, beside the button rather than at the end of the
  // list above it. Nothing ticked is said plainly rather than as a row of noughts,
  // because it is the state a teacher reaches by unticking everything and they should be
  // told why the button has gone quiet.
  nothingChosen: 'No assignments chosen.',
  nothingToDo: 'Everything in this file is already here.',
  summary: (assignments: number, marks: number, students: number) =>
    commaList(
      present([
        assignments > 0
          ? count(assignments, { one: 'new assignment', other: 'new assignments' })
          : undefined,
        marks > 0 ? count(marks, { one: 'mark', other: 'marks' }) : undefined,
        students > 0 ? count(students, { one: 'new student', other: 'new students' }) : undefined,
      ]),
    ),
  // The toast after an import, counting the changes it made.
  done: (changes: number) =>
    `Imported ${count(changes, { one: 'change', other: 'changes' })} from Google Classroom.`,
}

// A set of standards: one of the built-in packs, a csv a teacher made, or a CASE package
// from a state.
export const standardsImport = {
  title: 'Import standards',
  description: 'Nothing changes until you press Import.',

  looking: 'Looking for built-in sets',
  loading: 'Loading',
  // What a built-in pack holds, so two sets can be told apart before either is loaded.
  packContents: (standards: number) =>
    `${String(standards)} standards, kindergarten through grade 12.`,
  // The last choice in the list of sets: a file of the teacher's own.
  file: 'File',
  fileHint: 'A CSV with columns label, code, description, parent, grade; or a CASE package.',
  packFailed: 'Could not load that set. Check your connection and try again.',

  intoSubject: 'Import into subject',
  gradeLevels: 'Grade levels',
  // The toggle beside the Grade levels label that opens the grade checkboxes, and the
  // note under those checkboxes.
  changeGrades: 'Edit',
  everyGrade: 'None checked imports every grade.',
  // A set covers thirteen grades and a class teaches one, so the filter starts narrow and
  // says in words what it has been narrowed to.
  importing: (grades: readonly Level[]) => {
    const only = grades.length === 1 ? grades[0] : undefined
    const scope =
      grades.length === 0
        ? 'every grade'
        : only === undefined
          ? `${String(grades.length)} grades`
          : curriculum.gradeLevelLower(only)
    return `Importing ${scope}.`
  },

  // What the import would do, counted three ways, above the Import button. The second
  // sentence is added for a set that was imported earlier, which is updated in place.
  plan: (created: number, updated: number, unchanged: number, importedBefore: boolean) =>
    `${String(created)} new, ${String(updated)} updated, ${String(unchanged)} already here.` +
    (importedBefore ? ' Imported before; this updates it in place.' : ''),
  // The toast after an import, counting the standards added or updated and naming the set.
  done: (n: number, name: string) =>
    `Imported ${count(n, { one: 'standard', other: 'standards' })} from ${name}.`,
}
