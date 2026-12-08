import { describe, expect, it } from 'vitest'

import allGrades from '../../fixtures/classroom/all-grades.csv?raw'
import realExport from '../../fixtures/classroom/real-export.csv?raw'
import singleAssignment from '../../fixtures/classroom/single-assignment.csv?raw'

import { fromClassroomCsv } from '@/domain/classroom'

// Loaded as text through Vite rather than read off disk, so these run the same way the
// app does and the test needs no knowledge of where it is.
//
// The fixtures these run against are written by hand, not downloaded. They follow the
// two shapes Google Classroom is described as producing -- all grades with a points row
// under the heading, and a single assignment with the points in the heading -- but
// nobody has checked them against a real download. Replace them with real exports and
// fix whatever these tests then say; see docs/notes/classroom/export-format.md.
describe('fromClassroomCsv, a whole-class export', () => {
  const doc = fromClassroomCsv(allGrades)._unsafeUnwrap()

  it('reads one student per row and skips the points row', () => {
    expect(doc.students.map((s) => `${s.firstName} ${s.lastName}`)).toEqual([
      'Alexander Kim',
      'Chinelo Okafor',
      'Mateo Silva',
      'Bao Nguyen',
    ])
  })

  it('identifies students by email address, lowercased', () => {
    expect(doc.students[0]?.externalId).toBe('akim@school.org')
  })

  it('takes every column that is not about the student as an assignment', () => {
    expect(doc.work.map((w) => w.title)).toEqual([
      'Quiz 1',
      'Reading Log',
      'Fractions Test',
      'Quiz 1',
    ])
  })

  it('leaves out the columns holding a total, which this app works out itself', () => {
    expect(doc.work.map((w) => w.title)).not.toContain('Overall Grade')
  })

  it('reads what each assignment is out of from the row under the heading', () => {
    expect(doc.work.map((w) => w.pointsPossible)).toEqual([20, 10, 50, 20])
  })

  it('keeps two assignments of the same name apart', () => {
    const quizzes = doc.work.filter((w) => w.title === 'Quiz 1')
    expect(quizzes).toHaveLength(2)
    expect(quizzes[0]?.externalId).not.toBe(quizzes[1]?.externalId)
  })

  it('records a cell for every mark and none for a blank', () => {
    const mateo = doc.cells.filter((c) => c.studentExternalId === 'msilva@school.org')
    expect(mateo.map((c) => c.raw)).toEqual(['13', '35'])
  })

  it('keeps marks as the text that was in the file', () => {
    const first = doc.cells.find((c) => c.studentExternalId === 'akim@school.org')
    expect(first?.raw).toBe('18')
  })
})

describe('fromClassroomCsv, one assignment', () => {
  const doc = fromClassroomCsv(singleAssignment)._unsafeUnwrap()

  it('splits a single name column the way a pasted roster is split', () => {
    expect(doc.students.map((s) => `${s.firstName} ${s.lastName}`)).toEqual([
      'Alexander Kim',
      'Chinelo Okafor',
      'Mateo Silva',
    ])
  })

  it('falls back to the name when the file gives no email address', () => {
    expect(doc.students[0]?.externalId).toBe('kim|alexander')
  })

  it('reads the points out of the heading and takes them off the title', () => {
    expect(doc.work).toEqual([
      { externalId: 'fractionstest', title: 'Fractions Test', pointsPossible: 50 },
      { externalId: 'exitticket', title: 'Exit Ticket', pointsPossible: 4 },
    ])
  })
})

// The layout of a download from a real course, with the names and addresses replaced and
// most of its forty-five assignments dropped. The columns, the two rows above the roster
// and their wording are as they came; the marks are written in, because the course this
// came from had none entered.
describe('fromClassroomCsv, the layout of a real export', () => {
  const doc = fromClassroomCsv(realExport)._unsafeUnwrap()

  it('takes the Date and Points rows for what they are rather than for students', () => {
    expect(doc.students.map((s) => s.lastName)).toEqual([
      'Alvarez',
      'Pereira De Oliveira',
      'zapata',
    ])
  })

  it('reads what an assignment is out of from the Points row', () => {
    expect(doc.work.find((w) => w.title === 'Central Message of Artwork')?.pointsPossible).toBe(100)
  })

  it('leaves an assignment Classroom gives no points to without any', () => {
    expect(doc.work.find((w) => w.title === 'Free Write')?.pointsPossible).toBeUndefined()
  })

  it('reads a due date written the way the Date row writes it', () => {
    expect(doc.work.find((w) => w.title === 'Central Message of Artwork')?.dueDate).toBe(
      '2025-10-10',
    )
  })

  it('keeps the quotes inside a title and trims one off the end', () => {
    expect(doc.work.map((w) => w.title)).toContain('"The Wind in His Mustache" Essay')
    expect(doc.work.map((w) => w.title)).toContain('Lebanon')
  })

  it('keeps the two assignments with the same title apart', () => {
    expect(doc.work.filter((w) => w.title === 'Reading Blooket')).toHaveLength(2)
    expect(doc.cells.filter((c) => c.studentExternalId === '35aaalvarez@example.org')).toHaveLength(
      3,
    )
  })
})

describe('fromClassroomCsv, files it cannot use', () => {
  it('refuses an empty file', () => {
    expect(fromClassroomCsv('')._unsafeUnwrapErr().message).toMatch(/empty/i)
  })

  it('refuses a heading with nothing under it', () => {
    expect(fromClassroomCsv('Last Name,First Name,Quiz 1')._unsafeUnwrapErr().message).toMatch(
      /only a heading row/i,
    )
  })

  it('refuses a file with no student names', () => {
    expect(fromClassroomCsv('Widget,Sprocket\n1,2')._unsafeUnwrapErr().message).toMatch(
      /no student names/i,
    )
  })

  it('refuses a file with names but no assignments', () => {
    expect(
      fromClassroomCsv('Last Name,First Name\nKim,Alexander')._unsafeUnwrapErr().message,
    ).toMatch(/no assignment columns/i)
  })

  it('reads a sheet pasted as tabs', () => {
    const doc = fromClassroomCsv(
      'Last Name\tFirst Name\tQuiz 1\nKim\tAlexander\t18',
    )._unsafeUnwrap()
    expect(doc.students).toHaveLength(1)
    expect(doc.cells).toEqual([
      { studentExternalId: 'kim|alexander', workExternalId: 'quiz1', raw: '18' },
    ])
  })

  it('keeps a comma inside a quoted assignment title', () => {
    const doc = fromClassroomCsv(
      'Last Name,First Name,"Unit 3, part two"\nKim,Alexander,18',
    )._unsafeUnwrap()
    expect(doc.work[0]?.title).toBe('Unit 3, part two')
  })

  it('reads past a summary row with no name in it', () => {
    const doc = fromClassroomCsv(
      'Last Name,First Name,Quiz 1\nKim,Alexander,18\n,,17.5',
    )._unsafeUnwrap()
    expect(doc.students).toHaveLength(1)
  })
})
