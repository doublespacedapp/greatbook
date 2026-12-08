import { type CalendarDate, type Instant, calendarDate, now } from './dates'
import { type ScaleId, type SectionId, newId } from './ids'
import type {
  Category,
  Gradebook,
  GradingPolicy,
  ReportIncludes,
  Scale,
  TeachingShape,
  Term,
} from './schema'
import { SCHEMA_VERSION } from './schema'

// Everything a new gradebook starts with. Every value here is editable later in Setup.

export function defaultCategories(sectionId: SectionId): Category[] {
  const names = ['Homework', 'Quiz', 'Test', 'Project', 'Participation']
  return names.map((name, i) => ({ id: newId.category(), sectionId, name, sortOrder: i }))
}

export function defaultLetterScale(sectionId: SectionId, id: ScaleId = newId.scale()): Scale {
  return {
    id,
    sectionId,
    kind: 'letter',
    name: 'Letter grades',
    levels: [
      { label: 'F', minPercent: 0 },
      { label: 'D', minPercent: 0.6 },
      { label: 'C-', minPercent: 0.7 },
      { label: 'C', minPercent: 0.73 },
      { label: 'C+', minPercent: 0.77 },
      { label: 'B-', minPercent: 0.8 },
      { label: 'B', minPercent: 0.83 },
      { label: 'B+', minPercent: 0.87 },
      { label: 'A-', minPercent: 0.9 },
      { label: 'A', minPercent: 0.93 },
    ],
  }
}

// The levels a class starts with, and their colors from the app's palette.
export function defaultMasteryScale(sectionId: SectionId, id: ScaleId = newId.scale()): Scale {
  return {
    id,
    sectionId,
    kind: 'mastery',
    name: 'Levels',
    // Red, amber, green, blue, from the palette the rest of the app draws from -- the same
    // five values the trends lines and the benchmark bands use.
    //
    // It was four shades of one blue, which is honest about the levels being a single
    // ordered scale and useless at a glance: a teacher scanning a column of dots had to
    // read the labels to tell Developing from Proficient, which is the whole thing the dot
    // was there to save them. Red to green is the reading every teacher already has, and
    // blue tops it rather than continuing the ramp, because Advanced is past the target
    // rather than further along the same worry.
    levels: [
      { label: 'Beginning', minPercent: 0, color: '#e34948' },
      { label: 'Developing', minPercent: 0.6, color: '#eda100' },
      { label: 'Proficient', minPercent: 0.75, color: '#1baf7a' },
      { label: 'Advanced', minPercent: 0.9, color: '#2a78d6' },
    ],
  }
}

// Four quarters for a school year that starts in the given calendar year, on a typical
// northern hemisphere calendar. Teachers adjust the dates at first run.
//
// Just the names and the dates. The wizard shows these before there is a class to hang
// them on, and a grading period cannot exist without one, so what is common to both cases
// stops here and defaultTerms below adds the class.
export function defaultTermDates(
  startYear: number,
): { name: string; startDate: CalendarDate; endDate: CalendarDate }[] {
  const y = startYear
  const n = startYear + 1
  const q = (name: string, start: string, end: string) => ({
    name,
    startDate: calendarDate(start),
    endDate: calendarDate(end),
  })
  return [
    q('Quarter 1', `${y}-09-01`, `${y}-10-31`),
    q('Quarter 2', `${y}-11-01`, `${n}-01-22`),
    q('Quarter 3', `${n}-01-25`, `${n}-03-26`),
    q('Quarter 4', `${n}-03-29`, `${n}-06-15`),
  ]
}

// The same four, made for one class, because a grading period belongs to one. A second
// class starts with its own four, which it can then cut to two without touching the first.
export function defaultTerms(sectionId: SectionId, startYear: number): Term[] {
  return defaultTermDates(startYear).map((t, sortOrder) => ({
    ...t,
    id: newId.term(),
    sectionId,
    sortOrder,
  }))
}

// The methods a class starts with when it turns the contacts tab on.
//
// Behaviors seeds nothing, and can afford not to: which behaviors a teacher watches for is
// theirs, and nobody else could guess it. How a teacher reaches a family is near enough
// universal, and a teacher who has just turned the tab on should be able to log this
// morning's phone call rather than meeting an empty list and a setup screen first.
//
// Every one of them can be renamed or removed in Setup, so the list is still the class's.
export const defaultContactMethodNames: readonly string[] = [
  'Phone call',
  'Email',
  'Text message',
  'In person',
  'Note home',
]

export function defaultGradingPolicy(
  letterScaleId: ScaleId,
  masteryScaleId: ScaleId,
): GradingPolicy {
  return {
    standardsMode: false,
    mode: { kind: 'totalPoints' },
    letterScaleId,
    masteryScaleId,
    // Left out, not counted as a zero. A paper that never arrived is evidence of nothing
    // about what a child can do, and one zero among ten marks moves a grade further than
    // any single piece of work should. A class that grades the other way says so in Setup.
    missingTreatment: { kind: 'exclude' },
    // Nothing docked. Whether late work loses marks is a decision a school has usually
    // already made for its teachers, so the app does not make it for them.
    latePenalty: { kind: 'none' },
    rounding: { decimals: 1 },
  }
}

export function schoolYearLabel(startYear: number): string {
  return `${startYear}-${String(startYear + 1).slice(2)}`
}

// The school year that contains a date: years starting in August or later belong to
// that calendar year; earlier dates belong to the previous one.
export function schoolYearStartFor(date: CalendarDate): number {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  return month >= 8 ? year : year - 1
}

export function indexById<T extends { id: string }>(items: readonly T[]): Record<string, T> {
  const out: Record<string, T> = {}
  for (const item of items) out[item.id] = item
  return out
}

export type CreateGradebookOptions = {
  startYear: number
  teachingShape: TeachingShape
  createdAt?: Instant
}

// An empty gradebook: a school year and nothing else.
//
// Grading periods used to be here, being the one thing that was not owned by a class.
// They are owned by one now, so like standards, categories and scales they arrive with
// the first class first run adds.
// Every entity map a gradebook has, all of them empty.
//
// Shared with the legacy rescue in persistence/legacy.ts, which stamps the current
// version and so has to supply every map itself -- the migrations never see what comes
// out of it, and the shape requires every key. Naming them in one place is what keeps the
// two from drifting: a map added to the schema stops createEmptyGradebook below from
// typechecking until it is named here, and the rescue path gains it in the same edit.
export const emptyEntityMaps = {
  sections: {},
  enrollments: {},
  terms: {},
  students: {},
  subjects: {},
  standards: {},
  frameworks: {},
  categories: {},
  scales: {},
  assignments: {},
  scores: {},
  benchmarks: {},
  benchmarkWindows: {},
  benchmarkResults: {},
  behaviors: {},
  antecedents: {},
  consequences: {},
  behaviorRecords: {},
  contactMethods: {},
  contactRecords: {},
  rotations: {},
  timeBlocks: {},
  pullouts: {},
  adults: {},
  serviceMinutes: {},
  dayPlans: {},
  listCategories: {},
  lists: {},
  listOptions: {},
  listEntries: {},
  lessons: {},
  reports: {},
  reportCards: {},
  commentTemplates: {},
  // Not one of the entity maps, and here all the same: this constant is what every path
  // that builds a document from nothing shares, and a gradebook without it would not
  // open. See Removal.
  removals: {},
}

export function createEmptyGradebook(opts: CreateGradebookOptions): Gradebook {
  const createdAt = opts.createdAt ?? now()
  return {
    schemaVersion: SCHEMA_VERSION,
    schoolYear: schoolYearLabel(opts.startYear),
    teachingShape: opts.teachingShape,
    ...emptyEntityMaps,
    enrollments: {},
    terms: {},
    students: {},
    subjects: {},
    standards: {},
    frameworks: {},
    categories: {},
    scales: {},
    assignments: {},
    scores: {},
    benchmarks: {},
    benchmarkWindows: {},
    benchmarkResults: {},
    behaviors: {},
    antecedents: {},
    consequences: {},
    behaviorRecords: {},
    contactMethods: {},
    contactRecords: {},
    // No schedule to start with, and deliberately no starter week either. A class whose
    // teacher has not said when it meets shows an empty tab with a way to set one up,
    // which is better than a made-up day they have to take apart.
    rotations: {},
    timeBlocks: {},
    pullouts: {},
    serviceMinutes: {},
    dayPlans: {},
    // No columns to start with, and no starter set either, for the reason the week has
    // none: a column presuming what this teacher tracks is a column they have to delete.
    lists: {},
    listOptions: {},
    listEntries: {},
    reports: {},
    reportCards: {},
    commentTemplates: {},
    // Random, not worked out from the gradebook: a new one has no copies to agree
    // with, and two teachers starting one on the same day of the same year must not end
    // up with the same name for two unrelated years of work.
    meta: { documentId: newId.document(), createdAt, updatedAt: createdAt },
  }
}

// What a new report puts on its cards: what a card has always shown, and nothing else.
// A teacher turns the other two on per report.
export function defaultReportIncludes(): ReportIncludes {
  return {
    grades: true,
    standards: true,
    categories: false,
    benchmarks: true,
    behaviors: false,
    contacts: false,
  }
}
