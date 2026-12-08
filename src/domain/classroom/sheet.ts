import type { CalendarDate } from '../dates'

// What a downloaded grade sheet says, once it has been read and before anything has been
// decided about it.
//
// The same arrangement as FrameworkDocument next door: every reader produces this shape
// and nothing downstream knows which kind of file it came from. Today there is one
// reader, for the CSV Google Classroom gives a teacher under Grades. If a second ever
// arrives -- the copy Classroom can put in a spreadsheet, say -- it targets this and
// planImport does not change.
//
// Deliberately not the gradebook's own types. Nothing here is an id, a term or a
// category, because a file knows none of those; turning what it does say into a
// gradebook is planImport's job and wants the teacher's answers first.

export type ClassroomStudent = {
  // The handle this student has in the export, and what a later import finds them by.
  // Their email address where the file gives one -- it is the only thing in a grade
  // sheet that survives a teacher correcting the spelling of a name.
  externalId: string
  firstName: string
  middleName?: string | undefined
  lastName: string
}

export type ClassroomWork = {
  // The column heading, normalized. A grade sheet carries no assignment ids, so the
  // heading is the most stable handle there is, and renaming an assignment in Classroom
  // does look like a new one on the next import. See planImport for what is done about
  // that, and the import dialog for what the teacher is told.
  externalId: string
  title: string
  // Absent when the heading did not say and no cell implies one.
  pointsPossible?: number | undefined
  dueDate?: CalendarDate | undefined
}

// One cell. Kept as the text that was in the file, not as a number, because deciding
// what a cell means needs the assignment it belongs to, and that is not settled until
// the teacher has said how many points it is out of.
export type ClassroomCell = {
  studentExternalId: string
  workExternalId: string
  raw: string
}

export type ClassroomExport = {
  // What the file called the class, where it said. Part of what keeps two courses'
  // assignments apart, so a course named in the file is preferred to one typed in.
  courseName?: string | undefined
  students: ClassroomStudent[]
  work: ClassroomWork[]
  cells: ClassroomCell[]
}

export class ClassroomImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClassroomImportError'
  }
}
