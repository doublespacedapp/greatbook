import { type Result, err, ok } from 'neverthrow'

import { imports } from '@/copy'

import { CalendarDate } from '../dates'
import { parseRoster } from '../compute/parse-roster'
import { parseDelimited } from '../frameworks/from-csv'
import {
  type ClassroomCell,
  type ClassroomExport,
  ClassroomImportError,
  type ClassroomStudent,
  type ClassroomWork,
} from './sheet'

// The grade sheet Google Classroom hands a teacher: Classwork, an assignment, then the
// gear on the student work page, "Download all grades as CSV". One file, the whole class,
// every assignment.
//
// Read by shape rather than against a fixed list of headings, because there is more than
// one shape -- all grades against one assignment, and whatever Google changes next -- and
// none of them is documented anywhere this app can rely on. So: a few columns are
// recognized as being about the student, the rows above the roster are recognized as
// saying what each assignment is out of and when it was due, a few columns are recognized
// as totals and ignored, and everything left over is an assignment. A sheet with columns
// this has never seen still imports; the teacher sees what was found in the dialog before
// anything is written.
//
// parseDelimited next door does the actual splitting, so a comma file and a sheet pasted
// as tabs both work and quoted commas inside an assignment title survive. One caveat
// worth knowing: it decides comma against tab from the first physical line, so a quoted
// newline inside a heading would confuse it. No export seen so far has one.

export function fromClassroomCsv(text: string): Result<ClassroomExport, ClassroomImportError> {
  const rows = parseDelimited(text)
  const header = rows[0]
  if (header === undefined) return err(new ClassroomImportError(imports.classroom.empty))
  if (rows.length < 2) return err(new ClassroomImportError(imports.classroom.headingOnly))

  const columns = header.map(normalizeHeading)

  const firstIdx = findColumn(columns, ['firstname', 'first', 'givenname', 'given'])
  const lastIdx = findColumn(columns, ['lastname', 'last', 'familyname', 'surname', 'family'])
  const nameIdx = findColumn(columns, ['studentname', 'student', 'name', 'fullname'])
  const emailIdx = findColumn(columns, ['emailaddress', 'email', 'username', 'studentemail'])
  const courseIdx = findColumn(columns, ['classname', 'class', 'coursename', 'course'])

  if (firstIdx === undefined && lastIdx === undefined && nameIdx === undefined)
    return err(new ClassroomImportError(imports.classroom.noNames))

  // Everything about the student, plus the running totals Classroom puts at the front.
  // The totals are this app's to work out, so they are read past rather than imported.
  const notWork = new Set<number>(
    [firstIdx, lastIdx, nameIdx, emailIdx, courseIdx].filter((i) => i !== undefined),
  )
  for (const [i, c] of columns.entries()) {
    if (TOTAL_HEADINGS.has(c) || c === '') notWork.add(i)
  }

  const workColumns = columns.map((_, i) => i).filter((i) => !notWork.has(i))
  if (workColumns.length === 0)
    return err(new ClassroomImportError(imports.classroom.noAssignments))

  // Under the heading Classroom writes a row per fact about the assignments rather than
  // about a student: a real export carries a "Date" row and a "Points" row, each named in
  // the first student column and blank in the rest. They are read here and taken out of
  // the body, because a row that reaches the roster becomes a student called Date.
  const meta = readMetaRows(rows, notWork, workColumns)
  const body = rows.slice(1 + meta.rowCount)

  const work: ClassroomWork[] = []
  const workIdByColumn = new Map<number, string>()
  const seenExternalIds = new Set<string>()
  for (const i of workColumns) {
    const title = (header[i] ?? '').trim()
    if (title === '') continue
    // Two assignments may share a title. Numbering the repeats keeps them apart without
    // using the column's position, which shifts the moment a teacher adds an assignment
    // in Classroom and would re-link every column after it on the next import.
    const base = normalizeHeading(stripPoints(title))
    let externalId = base
    for (let n = 2; seenExternalIds.has(externalId); n += 1) externalId = `${base} (${n})`
    seenExternalIds.add(externalId)
    workIdByColumn.set(i, externalId)

    const pointsPossible = positiveNumber(meta.points?.[i]) ?? pointsFromHeading(title)
    const dueDate = readDate(meta.dates?.[i]) ?? dateFromHeading(title)
    work.push({
      externalId,
      title: stripPoints(title).trim() === '' ? title : stripPoints(title).trim(),
      ...(pointsPossible === undefined ? {} : { pointsPossible }),
      ...(dueDate === undefined ? {} : { dueDate }),
    })
  }

  const students: ClassroomStudent[] = []
  const cells: ClassroomCell[] = []
  const seenStudents = new Set<string>()
  let courseName: string | undefined
  for (const row of body) {
    if (courseIdx !== undefined && courseName === undefined) {
      const c = (row[courseIdx] ?? '').trim()
      if (c !== '') courseName = c
    }
    const name = readName(row, { firstIdx, lastIdx, nameIdx })
    if (name === undefined) continue
    // A row with no name of its own is one of Classroom's summary lines.
    if (name.firstName === '' && name.lastName === '') continue

    const email = emailIdx === undefined ? '' : (row[emailIdx] ?? '').trim()
    // The email address where there is one, because it is the only thing here that
    // survives a teacher correcting a spelling. Otherwise the name, which is all the
    // file gave and is better than refusing to import.
    const externalId = (email === '' ? `${name.lastName}|${name.firstName}` : email).toLowerCase()
    if (externalId === '' || seenStudents.has(externalId)) continue
    seenStudents.add(externalId)
    students.push({
      externalId,
      firstName: name.firstName,
      lastName: name.lastName,
      ...(name.middleName === undefined ? {} : { middleName: name.middleName }),
    })

    for (const [i, workExternalId] of workIdByColumn) {
      const raw = (row[i] ?? '').trim()
      if (raw === '') continue
      cells.push({ studentExternalId: externalId, workExternalId, raw })
    }
  }

  if (students.length === 0) return err(new ClassroomImportError(imports.classroom.noStudents))

  return ok({
    ...(courseName === undefined ? {} : { courseName }),
    students,
    work,
    cells,
  })
}

// Columns that hold a total rather than an assignment. This app works its own totals out
// from the scores, so importing Classroom's would be importing an answer twice.
const TOTAL_HEADINGS = new Set([
  'overallgrade',
  'overall',
  'totalgrade',
  'total',
  'classaverage',
  'average',
  'finalgrade',
  'final',
  'coursegrade',
  'grade',
])

function normalizeHeading(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

function findColumn(columns: string[], names: string[]): number | undefined {
  const idx = columns.findIndex((c) => names.includes(c))
  return idx === -1 ? undefined : idx
}

// "Quiz 1 (out of 20)", "Quiz 1 [20]", "Quiz 1 - 20 points" all say twenty.
const POINTS_PATTERNS = [
  /\(\s*(?:out\s*of\s*)?(\d+(?:\.\d+)?)\s*(?:points?|pts?)?\s*\)/i,
  /\[\s*(?:out\s*of\s*)?(\d+(?:\.\d+)?)\s*(?:points?|pts?)?\s*\]/i,
  /[-–—]\s*(\d+(?:\.\d+)?)\s*(?:points?|pts?)\s*$/i,
]

function pointsFromHeading(title: string): number | undefined {
  for (const p of POINTS_PATTERNS) {
    const m = p.exec(title)
    if (m?.[1] !== undefined) {
      const n = Number(m[1])
      if (Number.isFinite(n) && n > 0) return n
    }
  }
  return undefined
}

function stripPoints(title: string): string {
  let out = title
  for (const p of POINTS_PATTERNS) out = out.replace(p, '')
  return out.replace(/\s{2,}/g, ' ').trim()
}

// A trailing date in the heading, as Classroom sometimes writes it.
function dateFromHeading(title: string): CalendarDate | undefined {
  const m = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(title)
  if (m === null) return undefined
  const [, y, mo, d] = m
  if (y === undefined || mo === undefined || d === undefined) return undefined
  return iso(y, mo, d)
}

function positiveNumber(raw: string | undefined): number | undefined {
  const t = raw?.trim()
  if (t === undefined || t === '') return undefined
  const n = Number(t)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

const POINTS_LABEL = /^(points|points possible|max|max points|maximum|total|out of)$/i
const DATE_LABEL = /^(date|due|due date|posted)$/i

// The rows between the heading and the first student. Each says one thing about every
// assignment and names itself in a student column -- "Points", "Date" -- leaving the rest
// of that end of the row blank. An unnamed row of numbers is read as points too, because
// that is the only other shape this app has been shown.
//
// Reading stops at the first row that does not fit, so a roster is never eaten by this:
// a student row has a name in a student column, and a name is neither of those labels.
function readMetaRows(
  rows: string[][],
  notWork: Set<number>,
  workColumns: number[],
): { points?: string[]; dates?: string[]; rowCount: number } {
  let points: string[] | undefined
  let dates: string[] | undefined
  let rowCount = 0

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r]
    if (row === undefined) break

    let label: 'points' | 'dates' | undefined
    let fits = true
    for (const i of notWork) {
      const cell = (row[i] ?? '').trim()
      if (cell === '') continue
      // Two labeled columns, or a label this row already claimed, is not a shape this
      // understands, and guessing at it would cost a student their row.
      if (label !== undefined) fits = false
      else if (POINTS_LABEL.test(cell)) label = 'points'
      else if (DATE_LABEL.test(cell)) label = 'dates'
      else fits = false
      if (!fits) break
    }
    if (!fits) break

    if (label === undefined) {
      // Nothing named it, so it is a metadata row only if it reads as one.
      if (!workColumns.some((i) => positiveNumber(row[i]) !== undefined)) break
      label = 'points'
    }
    if (label === 'points') points ??= row
    else dates ??= row
    rowCount += 1
  }

  return {
    ...(points === undefined ? {} : { points }),
    ...(dates === undefined ? {} : { dates }),
    rowCount,
  }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// A date as the Date row writes it. A real export says "Oct 10, 2025"; ISO and a plain
// American slash date are read as well, because neither costs anything to allow and the
// file's own format is not documented.
function readDate(raw: string | undefined): CalendarDate | undefined {
  const t = raw?.trim()
  if (t === undefined || t === '') return undefined

  const named = /^([a-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(t)
  if (named !== null) {
    const [, name, d, y] = named
    const month = MONTHS.indexOf((name ?? '').slice(0, 3).toLowerCase())
    if (month !== -1 && d !== undefined && y !== undefined) return iso(y, month + 1, d)
  }

  const isoish = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t)
  if (isoish !== null) {
    const [, y, mo, d] = isoish
    if (y !== undefined && mo !== undefined && d !== undefined) return iso(y, mo, d)
  }

  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  if (slashed !== null) {
    const [, mo, d, y] = slashed
    if (y !== undefined && mo !== undefined && d !== undefined) return iso(y, mo, d)
  }

  return undefined
}

function iso(year: string, month: string | number, day: string): CalendarDate | undefined {
  const value = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
  const parsed = CalendarDate.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

function readName(
  row: string[],
  cols: {
    firstIdx?: number | undefined
    lastIdx?: number | undefined
    nameIdx?: number | undefined
  },
): { firstName: string; middleName?: string | undefined; lastName: string } | undefined {
  const first = cols.firstIdx === undefined ? '' : (row[cols.firstIdx] ?? '').trim()
  const last = cols.lastIdx === undefined ? '' : (row[cols.lastIdx] ?? '').trim()
  if (first !== '' || last !== '') return { firstName: first, lastName: last }

  // One column holding the whole name. parseRoster already understands "First Last",
  // "Last, First" and middle names, so the same rules that govern a pasted roster
  // govern this and a teacher does not meet two different readings of their names.
  const whole = cols.nameIdx === undefined ? '' : (row[cols.nameIdx] ?? '').trim()
  if (whole === '') return undefined
  const parsed = parseRoster(whole)
  if (parsed.isErr()) return undefined
  return parsed.value[0]
}
