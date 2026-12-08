// What a teacher is told when a file they brought in cannot be read.
//
// Every one of these names the file rather than the app, and says what to check, because
// a teacher who has just exported from somewhere else needs to know which end is wrong.
export const imports = {
  // A grades download from Google Classroom.
  classroom: {
    empty: 'That file is empty',
    // The four errors the Classroom import dialog shows when the chosen file cannot be
    // read: no rows under the heading, no name columns, no assignment columns, no students.
    headingOnly: 'That file has only a heading row',
    noNames: 'That file has no student names. Use the grades download from Google Classroom.',
    noAssignments: 'That file has no assignment columns',
    noStudents: 'No students found in that file',
    // The reason recorded on a cell the import plan skips.
    notAMark: 'Not a mark',
  },

  // A set of standards, from a CASE package, a csv, or one of the built-in packs.
  standards: {
    noRows: 'The file has no rows under its header',
    needsLabel: 'The header needs a "label" or "description" column',
    noneFound: 'No standards found in the file',
    notCase: 'This file is not a CASE standards package',
    // The error for a CASE package that holds no standards.
    packageEmpty: 'The package has no standards',
    notBuiltIn: 'This is not one of the built-in standards sets',
  },

  // A roster pasted or typed in, rather than brought from a file.
  roster: {
    empty: 'Paste or type at least one name',
    noNames: 'No names found',
  },
}
