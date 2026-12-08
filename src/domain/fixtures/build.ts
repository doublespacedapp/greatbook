import { type CalendarDate, type Instant, calendarDate, instant, timeOfDay } from '../dates'
import type { AssignmentId, CopyGroupId, SectionId, StandardId } from '../ids'
import {
  DocumentId,
  benchmarkResultKey,
  dayPlanKey,
  lessonKey,
  listEntryKey,
  newId,
  scoreKey,
  serviceMinutesKey,
} from '../ids'
import type {
  Antecedent,
  Consequence,
  Assignment,
  Behavior,
  BehaviorKind,
  BehaviorRecord,
  Benchmark,
  BenchmarkBand,
  BenchmarkResult,
  BenchmarkWindow,
  Adult,
  BlockPlace,
  BlockPlanner,
  BlockTeacher,
  BlockTopic,
  Category,
  ContactMethod,
  ContactRecord,
  BlockRepeat,
  BlockWhen,
  DayPlan,
  DayShape,
  Enrollment,
  Gradebook,
  GradingPolicy,
  Lesson,
  List,
  ListCategory,
  ListEntry,
  ListInput,
  ListOption,
  ListValue,
  Scale,
  Score,
  ScoreStatus,
  Section,
  Pullout,
  ServiceMinutes,
  Standard,
  Student,
  Subject,
  Report,
  TeachingShape,
  Term,
  TimeBlock,
  Rotation,
} from '../schema'
import { SCHEMA_VERSION } from '../schema'
import type { HideableTab } from '../schema'
import { defaultTabBar } from '../tabs'

// What a fixture may say about one class. The grading policy, and which tabs it has --
// the tabs apart, because they stopped being part of the policy and a fixture saying
// `{ tabs: { behaviors: true } }` says what it means more plainly than `behaviorsMode`
// ever did.
export type SectionOptions = Partial<GradingPolicy> & {
  tabs?: Partial<Record<HideableTab, boolean>>
}
import {
  defaultGradingPolicy,
  defaultReportIncludes,
  defaultLetterScale,
  defaultMasteryScale,
  indexById,
} from '../defaults'

// What a fixture block may also say, shared by the two ways of making one.
type BlockOpts = {
  students?: Student[]
  // No children on it at all: a prep period, a staff meeting. Said separately from an empty
  // `students`, which means the same as leaving it out -- the whole class.
  noStudents?: boolean
  place?: BlockPlace
  // Where the teacher is. Defaults to with the students, which is what an ordinary lesson
  // is; a fixture block the class leaves without them says so.
  teacher?: BlockTeacher
  // Left out of the planner, for a block nobody writes a plan for. In by default.
  planner?: BlockPlanner
  adults?: Adult[]
  note?: string
}

// A small builder for fixture gradebooks. Ids are deterministic (derived from the
// labels passed in) so tests and snapshots are stable across runs.

export const FIXTURE_TIME: Instant = instant('2026-10-16T12:00:00.000Z')

// Linear congruential generator, so fixture scores are the same on every run.
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export class GradebookBuilder {
  private readonly scales: Scale[] = []
  private current: Section | undefined
  private readonly terms: Term[] = []
  private readonly reports: Report[] = []
  private readonly students: Student[] = []
  private readonly subjects: Subject[] = []
  private readonly standards: Standard[] = []
  private readonly categories: Category[] = []
  private readonly sections: Section[] = []
  private readonly enrollments: Enrollment[] = []
  private readonly assignments: Assignment[] = []
  private readonly scores: Score[] = []
  private readonly benchmarks: Benchmark[] = []
  private readonly benchmarkWindows: BenchmarkWindow[] = []
  private readonly benchmarkResults: BenchmarkResult[] = []
  private readonly behaviors: Behavior[] = []
  private readonly antecedents: Antecedent[] = []
  private readonly consequences: Consequence[] = []
  private readonly behaviorRecords: BehaviorRecord[] = []
  private readonly contactMethods: ContactMethod[] = []
  private readonly contactRecords: ContactRecord[] = []
  private readonly rotations: Rotation[] = []
  private readonly timeBlocks: TimeBlock[] = []
  private readonly pullouts: Pullout[] = []
  private readonly adults: Adult[] = []
  private readonly serviceMinutes: ServiceMinutes[] = []
  private readonly dayPlans: DayPlan[] = []
  private readonly lessons: Lesson[] = []
  private readonly listCategories: ListCategory[] = []
  private readonly lists: List[] = []
  private readonly listOptions: ListOption[] = []
  private readonly listEntries: ListEntry[] = []

  constructor(
    private readonly prefix: string,
    private readonly schoolYear: string,
    private readonly teachingShape: TeachingShape,
  ) {}

  // The class everything after it belongs to.
  private get section_(): Section {
    if (this.current === undefined) throw new Error('Add a section before what it owns')
    return this.current
  }

  scalesOf(section: Section): { letter: Scale; mastery: Scale } {
    const own = this.scales.filter((s) => s.sectionId === section.id)
    const letter = own.find((s) => s.kind === 'letter')
    const mastery = own.find((s) => s.kind === 'mastery')
    if (letter === undefined || mastery === undefined) throw new Error('Section has no scales')
    return { letter, mastery }
  }

  // A grading period belongs to a class, so one has to exist first. Fixtures name the
  // class explicitly rather than leaning on whichever was added last, because a fixture
  // with two classes on different calendars is exactly what this shape exists to allow.
  term(section: Section, name: string, start: string, end: string): Term {
    const term: Term = {
      id: newId.term(`${this.prefix}-term-${this.terms.length + 1}`),
      sectionId: section.id,
      name,
      startDate: calendarDate(start),
      endDate: calendarDate(end),
      sortOrder: this.terms.filter((t) => t.sectionId === section.id).length,
    }
    this.terms.push(term)
    // A report of the same name over the same dates, so a fixture class can have a card
    // written on each of its quarters without every caller asking for one. Reports are the
    // thing a card is about now, and this is what teachers upgrading get too: see the
    // version 10 migration.
    this.reports.push({
      id: newId.report(`${this.prefix}-report-${this.reports.length + 1}`),
      sectionId: section.id,
      name,
      startDate: term.startDate,
      endDate: term.endDate,
      includes: defaultReportIncludes(),
      sortOrder: this.reports.filter((r) => r.sectionId === section.id).length,
    })
    return term
  }

  // The report covering a grading period, for a fixture that wants to write a card.
  reportFor(term: Term): Report {
    const report = this.reports.find(
      (r) => r.sectionId === term.sectionId && r.startDate === term.startDate,
    )
    if (report === undefined) throw new Error('every grading period is given a report')
    return report
  }

  category(name: string, extra: Partial<Category> = {}): Category {
    const section = this.section_
    const category: Category = {
      id: newId.category(`${this.prefix}-cat-${section.id}-${name.toLowerCase()}`),
      sectionId: section.id,
      name,
      sortOrder: this.categories.length,
      ...extra,
    }
    this.categories.push(category)
    return category
  }

  subject(name: string, color: string, symbol?: string): Subject {
    const section = this.section_
    const subject: Subject = {
      id: newId.subject(`${this.prefix}-subj-${section.id}-${name.toLowerCase()}`),
      sectionId: section.id,
      name,
      color,
      sortOrder: this.subjects.length,
      ...(symbol === undefined ? {} : { symbol }),
    }
    this.subjects.push(subject)
    return subject
  }

  standard(subject: Subject, code: string, label: string, parent?: Standard): Standard {
    const section = this.section_
    const standard: Standard = {
      id: newId.standard(`${this.prefix}-std-${section.id}-${code}`),
      sectionId: section.id,
      code,
      label,
      subjectId: subject.id,
      sortOrder: this.standards.length,
      ...(parent === undefined ? {} : { parentStandardId: parent.id }),
    }
    this.standards.push(standard)
    return standard
  }

  student(firstName: string, lastName: string): Student {
    const student: Student = {
      id: newId.student(`${this.prefix}-stu-${String(this.students.length + 1).padStart(2, '0')}`),
      firstName,
      lastName,
      createdAt: FIXTURE_TIME,
    }
    this.students.push(student)
    return student
  }

  section(
    name: string,
    gradeLevel: Section['gradeLevel'],
    { tabs, ...policy }: SectionOptions = {},
  ): Section {
    const id = newId.section(`${this.prefix}-sec-${this.sections.length + 1}`)
    const letter = defaultLetterScale(id, newId.scale(`${id}-scale-letter`))
    const mastery = defaultMasteryScale(id, newId.scale(`${id}-scale-mastery`))
    this.scales.push(letter, mastery)
    const section: Section = {
      id,
      name,
      ...(gradeLevel === undefined ? {} : { gradeLevel }),
      gradingPolicy: {
        ...defaultGradingPolicy(letter.id, mastery.id),
        ...policy,
        letterScaleId: letter.id,
        masteryScaleId: mastery.id,
      },
      // The default bar, with whatever the fixture asked for switched on. The order is
      // never a fixture's business: a fixture that wanted to prove a rearranged bar would
      // say so by rearranging one, which is what the tests for that do.
      tabs: defaultTabBar().map((choice) =>
        choice.tab !== 'setup' && tabs?.[choice.tab] !== undefined
          ? { tab: choice.tab, shown: tabs[choice.tab] === true }
          : choice,
      ),
      sortOrder: this.sections.length,
      createdAt: FIXTURE_TIME,
    }
    this.sections.push(section)
    this.current = section
    return section
  }

  enroll(
    section: Section,
    students: Student[],
    startDates: Record<string, CalendarDate> = {},
  ): Enrollment[] {
    return students.map((student, i) => {
      const startDate = startDates[student.id]
      const enrollment: Enrollment = {
        id: newId.enrollment(`${this.prefix}-enr-${section.id}-${student.id}`),
        sectionId: section.id,
        studentId: student.id,
        status: { kind: 'active' },
        sortOrder: i,
        ...(startDate === undefined ? {} : { startDate }),
      }
      this.enrollments.push(enrollment)
      return enrollment
    })
  }

  assignment(input: {
    section: Section
    term: Term
    subject: Subject
    title: string
    dueDate: string
    points: number
    category: Category
    standards: Standard[]
    extraCredit?: boolean
    countsTowardGrade?: boolean
  }): Assignment {
    const assignment: Assignment = {
      id: newId.assignment(
        `${this.prefix}-asg-${String(this.assignments.length + 1).padStart(2, '0')}`,
      ),
      sectionId: input.section.id,
      subjectId: input.subject.id,
      title: input.title,
      dueDate: calendarDate(input.dueDate),
      scoreType: { kind: 'points', total: input.points },
      categoryId: input.category.id,
      standardIds: input.standards.map((s) => s.id),
      countsTowardGrade: input.countsTowardGrade ?? true,
      extraCredit: input.extraCredit ?? false,
      sortOrder: this.assignments.length,
      createdAt: FIXTURE_TIME,
    }
    this.assignments.push(assignment)
    return assignment
  }

  score(student: Student, assignment: Assignment, status: ScoreStatus, late = false): Score {
    const score: Score = {
      key: scoreKey(student.id, assignment.id),
      studentId: student.id,
      assignmentId: assignment.id,
      status,
      late,
      updatedAt: FIXTURE_TIME,
    }
    this.scores.push(score)
    return score
  }

  benchmark(input: {
    section: Section
    subject: Subject
    name: string
    bands: BenchmarkBand[]
    unit?: string
    max?: number
    standards?: Standard[]
  }): Benchmark {
    const benchmark: Benchmark = {
      id: newId.benchmark(`${this.prefix}-bmk-${input.name.toLowerCase().replace(/s+/g, '-')}`),
      sectionId: input.section.id,
      subjectId: input.subject.id,
      name: input.name,
      bands: input.bands,
      standardIds: (input.standards ?? []).map((x) => x.id),
      sortOrder: this.benchmarks.length,
      createdAt: FIXTURE_TIME,
      ...(input.unit === undefined ? {} : { unit: input.unit }),
      ...(input.max === undefined ? {} : { max: input.max }),
    }
    this.benchmarks.push(benchmark)
    return benchmark
  }

  benchmarkWindow(
    benchmark: Benchmark,
    label: string,
    givenDate: string,
    bands?: BenchmarkBand[],
  ): BenchmarkWindow {
    const window: BenchmarkWindow = {
      id: newId.benchmarkWindow(`${benchmark.id}-${label.toLowerCase().replace(/s+/g, '-')}`),
      benchmarkId: benchmark.id,
      label,
      givenDate: calendarDate(givenDate),
      sortOrder: this.benchmarkWindows.filter((w) => w.benchmarkId === benchmark.id).length,
      ...(bands === undefined ? {} : { bands }),
    }
    this.benchmarkWindows.push(window)
    return window
  }

  benchmarkResult(student: Student, window: BenchmarkWindow, score: number): BenchmarkResult {
    const result: BenchmarkResult = {
      key: benchmarkResultKey(student.id, window.id),
      studentId: student.id,
      windowId: window.id,
      score,
      updatedAt: FIXTURE_TIME,
    }
    this.benchmarkResults.push(result)
    return result
  }

  behavior(section: Section, name: string, kind: BehaviorKind): Behavior {
    const behavior: Behavior = {
      id: newId.behavior(`${this.prefix}-bhv-${slug(name)}`),
      sectionId: section.id,
      name,
      kind,
      sortOrder: this.behaviors.filter((b) => b.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.behaviors.push(behavior)
    return behavior
  }

  antecedent(section: Section, name: string): Antecedent {
    const antecedent: Antecedent = {
      id: newId.antecedent(`${this.prefix}-ant-${slug(name)}`),
      sectionId: section.id,
      name,
      sortOrder: this.antecedents.filter((a) => a.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.antecedents.push(antecedent)
    return antecedent
  }

  consequence(section: Section, name: string): Consequence {
    const consequence: Consequence = {
      id: newId.consequence(`${this.prefix}-csq-${slug(name)}`),
      sectionId: section.id,
      name,
      sortOrder: this.consequences.filter((c) => c.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.consequences.push(consequence)
    return consequence
  }

  contactMethod(section: Section, name: string): ContactMethod {
    const method: ContactMethod = {
      // The class is in the id, not just the name: two classes keep their own lists, so
      // both may have a "Phone call" and they must not be one entity with one id.
      id: newId.contactMethod(`${section.id}-cm-${slug(name)}`),
      sectionId: section.id,
      name,
      sortOrder: this.contactMethods.filter((m) => m.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.contactMethods.push(method)
    return method
  }

  pullout(
    section: Section,
    name: string,
    opts: { minutesPerWeek?: number; copyGroup?: CopyGroupId } = {},
  ): Pullout {
    const svc: Pullout = {
      // The class is in the id for contactMethod's reason: two classes keep their own
      // lists, and both may pull a student out for speech.
      id: newId.pullout(`${section.id}-svc-${slug(name)}`),
      sectionId: section.id,
      name,
      ...(opts.minutesPerWeek === undefined ? {} : { minutesPerWeek: opts.minutesPerWeek }),
      ...(opts.copyGroup === undefined ? {} : { copyGroupId: opts.copyGroup }),
      sortOrder: this.pullouts.filter((s) => s.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.pullouts.push(svc)
    return svc
  }

  // Another adult the class sees: the speech therapist, the art specialist, the aide.
  adult(
    section: Section,
    name: string,
    opts: { role?: string; symbol?: string; copyGroup?: CopyGroupId } = {},
  ): Adult {
    const grown: Adult = {
      // The class is in the id for the reason a pullout's is: two classes keep their own
      // lists, and both may see the same therapist.
      id: newId.adult(`${section.id}-adult-${slug(name)}`),
      sectionId: section.id,
      name,
      ...(opts.role === undefined ? {} : { role: opts.role }),
      ...(opts.symbol === undefined ? {} : { symbol: opts.symbol }),
      ...(opts.copyGroup === undefined ? {} : { copyGroupId: opts.copyGroup }),
      sortOrder: this.adults.filter((a) => a.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.adults.push(grown)
    return grown
  }

  // What one child is owed of one service each week, where it differs from the class-wide
  // figure on the activity -- which is the ordinary case for a caseload, and the reason the
  // fixture carries some: a screen that reads a per-child requirement needs a document in
  // which two children on the same service are owed different amounts.
  requires(pullout: Pullout, student: Student, minutesPerWeek: number): ServiceMinutes {
    const row: ServiceMinutes = {
      key: serviceMinutesKey(pullout.id, student.id),
      pulloutId: pullout.id,
      studentId: student.id,
      minutesPerWeek,
      createdAt: FIXTURE_TIME,
    }
    this.serviceMinutes.push(row)
    return row
  }

  // One of a class's own columns: what it is called and what kind of answer it takes.
  list(
    section: Section,
    name: string,
    input: ListInput,
    opts: { color?: string; symbol?: string; note?: string; category?: ListCategory } = {},
  ): List {
    const list: List = {
      // The class is in the id for contactMethod's reason: two classes keep their own
      // columns, and both may keep a "Table group".
      id: newId.list(`${section.id}-lst-${slug(name)}`),
      sectionId: section.id,
      name,
      input,
      ...(opts.color === undefined ? {} : { color: opts.color }),
      ...(opts.symbol === undefined ? {} : { symbol: opts.symbol }),
      ...(opts.note === undefined ? {} : { note: opts.note }),
      ...(opts.category === undefined ? {} : { categoryId: opts.category.id }),
      sortOrder: this.lists.filter((l) => l.sectionId === section.id).length,
      createdAt: FIXTURE_TIME,
    }
    this.lists.push(list)
    return list
  }

  // What a class files its columns under. The class is in the id for the same reason a
  // column's is: two classes may both keep a "Seating charts".
  listCategory(section: Section, name: string): ListCategory {
    const category: ListCategory = {
      id: newId.listCategory(`${section.id}-lcat-${slug(name)}`),
      sectionId: section.id,
      name,
      sortOrder: this.listCategories.filter((c) => c.sectionId === section.id).length,
    }
    this.listCategories.push(category)
    return category
  }

  // One choice in a column that offers a set of them. The column is in the id, because two
  // columns in one class may both offer a "Group 1".
  listOption(
    list: List,
    label: string,
    opts: { color?: string; symbol?: string } = {},
  ): ListOption {
    const option: ListOption = {
      id: newId.listOption(`${list.id}-opt-${slug(label)}`),
      listId: list.id,
      label,
      ...(opts.color === undefined ? {} : { color: opts.color }),
      ...(opts.symbol === undefined ? {} : { symbol: opts.symbol }),
      sortOrder: this.listOptions.filter((o) => o.listId === list.id).length,
    }
    this.listOptions.push(option)
    return option
  }

  // One student's answer. The value is passed whole rather than assembled from arguments,
  // so the call site says which kind of answer it is and the type checks it against nothing
  // else.
  listEntry(list: List, student: Student, value: ListValue): ListEntry {
    const entry: ListEntry = {
      key: listEntryKey(list.id, student.id),
      listId: list.id,
      studentId: student.id,
      value,
      setAt: FIXTURE_TIME,
    }
    this.listEntries.push(entry)
    return entry
  }

  // A name for one thing kept in several classes, for the fixtures that show one.
  copyGroup(label = 'shared'): CopyGroupId {
    return newId.copyGroup(`${this.prefix}-group-${label}`)
  }

  // The rotation a class runs. A class on an ordinary week has none, which is why there
  // is nothing to call for one.
  rotation(
    section: Section,
    name: string,
    opts: {
      dayCount: number
      dayNames?: string[]
      anchorDate: string
      anchorDay?: number
      copyGroup?: CopyGroupId
    },
  ): Rotation {
    const rot: Rotation = {
      id: newId.rotation(`${section.id}-rot-${slug(name)}`),
      sectionId: section.id,
      name,
      dayCount: opts.dayCount,
      dayNames: opts.dayNames ?? [],
      anchorDate: calendarDate(opts.anchorDate),
      anchorDay: opts.anchorDay ?? 0,
      ...(opts.copyGroup === undefined ? {} : { copyGroupId: opts.copyGroup }),
    }
    this.rotations.push(rot)
    return rot
  }

  // The day a teacher moved the rotation on. See cycleDayFor: it is an anchor rather than
  // a relabelling, so every day after it reads from here.
  shiftCycle(section: Section, date: string, cycleDay: number, note?: string): DayPlan {
    const plan: DayPlan = {
      key: dayPlanKey(section.id, date),
      sectionId: section.id,
      date: calendarDate(date),
      shape: { kind: 'asUsual' },
      cycleDay,
      ...(note === undefined ? {} : { note }),
    }
    this.dayPlans.push(plan)
    return plan
  }

  // What one block is doing on one date. Keyed by the pair, so planning the same Tuesday
  // twice replaces rather than doubles -- the same contract a day, a mark and a required
  // amount of time keep.
  plan(
    section: Section,
    block: TimeBlock,
    date: string,
    fields: {
      objective?: string
      activities?: string
      standardIds?: StandardId[]
      assignmentIds?: AssignmentId[]
    } = {},
  ): Lesson {
    const lesson: Lesson = {
      key: lessonKey(block.id, date),
      sectionId: section.id,
      timeBlockId: block.id,
      date: calendarDate(date),
      standardIds: fields.standardIds ?? [],
      assignmentIds: fields.assignmentIds ?? [],
      createdAt: FIXTURE_TIME,
      ...(fields.objective === undefined ? {} : { objective: fields.objective }),
      ...(fields.activities === undefined ? {} : { activities: fields.activities }),
    }
    this.lessons.push(lesson)
    return lesson
  }

  // One block of the repeating calendar: the class, plus what it repeats on.
  //
  // Two arguments where there used to be a schedule and a slot, because a block now says
  // when it happens itself.
  block(
    section: Section,
    repeats: BlockRepeat,
    start: string,
    end: string,
    topic: BlockTopic,
    opts: BlockOpts & { from?: string; until?: string; except?: string[] } = {},
  ): TimeBlock {
    const mark =
      repeats.kind === 'weekdays'
        ? repeats.days.join('')
        : repeats.kind === 'cycleDay'
          ? `c${String(repeats.slot)}`
          : 'once'
    return this.pushBlock(section.id, mark, start, end, topic, opts, {
      repeats,
      // The start of the fixture's school year, so every block has a real window without
      // each call site naming one.
      from: calendarDate(opts.from ?? `${this.schoolYear.slice(0, 4)}-08-01`),
      ...(opts.until === undefined ? {} : { until: calendarDate(opts.until) }),
      except: (opts.except ?? []).map(calendarDate),
    })
  }

  private pushBlock(
    sectionId: SectionId,
    mark: string,
    start: string,
    end: string,
    topic: BlockTopic,
    opts: BlockOpts,
    when: BlockWhen,
  ): TimeBlock {
    // Enough of what the block is to keep two blocks in one period apart, which is all this
    // is for: the id has to be stable across builds and unique within the class.
    const label = slug(
      [topic.subjectId, topic.pulloutId, topic.label]
        .filter((part) => part !== undefined)
        .join('-'),
    )
    const blk: TimeBlock = {
      id: newId.timeBlock(`${sectionId}-blk-${mark}-${start.replace(':', '')}-${label}`),
      sectionId,
      when,
      start: timeOfDay(start),
      end: timeOfDay(end),
      topic,
      audience:
        opts.noStudents === true
          ? { kind: 'nobody' }
          : opts.students === undefined
            ? { kind: 'wholeClass' }
            : { kind: 'theseStudents', studentIds: opts.students.map((s) => s.id) },
      place: opts.place ?? 'here',
      teacher: opts.teacher ?? 'withThem',
      ...(opts.planner === undefined ? {} : { planner: opts.planner }),
      adultIds: (opts.adults ?? []).map((a) => a.id),
      ...(opts.note === undefined ? {} : { note: opts.note }),
    }
    this.timeBlocks.push(blk)
    return blk
  }

  day(
    section: Section,
    date: string,
    shape: DayShape,
    opts: { note?: string; copyGroup?: CopyGroupId } = {},
  ): DayPlan {
    const plan: DayPlan = {
      key: dayPlanKey(section.id, date),
      sectionId: section.id,
      date: calendarDate(date),
      shape,
      ...(opts.note === undefined ? {} : { note: opts.note }),
      ...(opts.copyGroup === undefined ? {} : { copyGroupId: opts.copyGroup }),
    }
    this.dayPlans.push(plan)
    return plan
  }

  // A date this class has no lessons on, while the school runs: a field trip, a whole-day
  // test, an assembly that ate the morning.
  //
  // Every block built so far takes the date off, which is what a teacher does with "Just
  // this one" and what the day shape that used to say this was shorthand for. Call it after
  // the week is built; a block added afterwards keeps its own dates, which is what a block
  // put on the day itself should do.
  //
  // The day plan stays, because the note on it is the whole of what the date was.
  noLessons(section: Section, date: string, note: string): DayPlan {
    const off = calendarDate(date)
    for (const block of this.timeBlocks) {
      if (block.sectionId !== section.id) continue
      if (!block.when.except.includes(off)) block.when.except.push(off)
    }
    return this.day(section, date, { kind: 'asUsual' }, { note })
  }

  contact(input: {
    student: Student
    method: ContactMethod
    date: string
    contacted?: string
    note?: string
  }): ContactRecord {
    const record: ContactRecord = {
      id: newId.contactRecord(
        `${this.prefix}-con-${String(this.contactRecords.length).padStart(3, '0')}`,
      ),
      studentId: input.student.id,
      methodId: input.method.id,
      date: calendarDate(input.date),
      createdAt: FIXTURE_TIME,
      updatedAt: FIXTURE_TIME,
      ...(input.contacted === undefined ? {} : { contacted: input.contacted }),
      ...(input.note === undefined ? {} : { note: input.note }),
    }
    this.contactRecords.push(record)
    return record
  }

  // One behavior or several: a record can name more than one, and most fixture rows name
  // exactly one, so the common case stays a single word at the call site.
  behaviorRecord(input: {
    student: Student
    behavior: Behavior | Behavior[]
    date: string
    time?: string
    minutes?: number
    antecedents?: Antecedent[]
    consequences?: Consequence[]
    note?: string
  }): BehaviorRecord {
    const record: BehaviorRecord = {
      id: newId.behaviorRecord(
        `${this.prefix}-rec-${String(this.behaviorRecords.length).padStart(3, '0')}`,
      ),
      studentId: input.student.id,
      behaviorIds: (Array.isArray(input.behavior) ? input.behavior : [input.behavior]).map(
        (b) => b.id,
      ),
      date: calendarDate(input.date),
      createdAt: FIXTURE_TIME,
      updatedAt: FIXTURE_TIME,
      ...(input.time === undefined ? {} : { timeOfDay: timeOfDay(input.time) }),
      ...(input.minutes === undefined ? {} : { minutes: input.minutes }),
      ...(input.antecedents === undefined || input.antecedents.length === 0
        ? {}
        : { antecedentIds: input.antecedents.map((a) => a.id) }),
      ...(input.consequences === undefined || input.consequences.length === 0
        ? {}
        : { consequenceIds: input.consequences.map((c) => c.id) }),
      ...(input.note === undefined ? {} : { note: input.note }),
    }
    this.behaviorRecords.push(record)
    return record
  }

  build(): Gradebook {
    return {
      schemaVersion: SCHEMA_VERSION,
      schoolYear: this.schoolYear,
      teachingShape: this.teachingShape,
      sections: indexById(this.sections),
      enrollments: indexById(this.enrollments),
      terms: indexById(this.terms),
      students: indexById(this.students),
      subjects: indexById(this.subjects),
      standards: indexById(this.standards),
      frameworks: {},
      categories: indexById(this.categories),
      scales: indexById(this.scales),
      assignments: indexById(this.assignments),
      scores: Object.fromEntries(this.scores.map((s) => [s.key, s])),
      benchmarks: indexById(this.benchmarks),
      benchmarkWindows: indexById(this.benchmarkWindows),
      benchmarkResults: Object.fromEntries(this.benchmarkResults.map((r) => [r.key, r])),
      behaviors: Object.fromEntries(this.behaviors.map((b) => [b.id, b])),
      antecedents: Object.fromEntries(this.antecedents.map((a) => [a.id, a])),
      consequences: Object.fromEntries(this.consequences.map((c) => [c.id, c])),
      behaviorRecords: Object.fromEntries(this.behaviorRecords.map((r) => [r.id, r])),
      contactMethods: Object.fromEntries(this.contactMethods.map((m) => [m.id, m])),
      contactRecords: Object.fromEntries(this.contactRecords.map((r) => [r.id, r])),
      rotations: indexById(this.rotations),
      timeBlocks: indexById(this.timeBlocks),
      pullouts: indexById(this.pullouts),
      adults: indexById(this.adults),
      serviceMinutes: Object.fromEntries(this.serviceMinutes.map((m) => [m.key, m])),
      dayPlans: Object.fromEntries(this.dayPlans.map((d) => [d.key, d])),
      lessons: Object.fromEntries(this.lessons.map((l) => [l.key, l])),
      listCategories: indexById(this.listCategories),
      lists: indexById(this.lists),
      listOptions: indexById(this.listOptions),
      listEntries: Object.fromEntries(this.listEntries.map((e) => [e.key, e])),
      reports: indexById(this.reports),
      reportCards: {},
      commentTemplates: {},
      // Nothing has been taken out of a gradebook that was just built.
      removals: {},
      // A fixed name, so that a fixture is the same gradebook every time it is built and
      // two tests comparing one against another are not told they are different years.
      meta: {
        documentId: DocumentId.parse('fixture'),
        createdAt: FIXTURE_TIME,
        updatedAt: FIXTURE_TIME,
      },
    }
  }
}

// Fixture ids are derived from labels so they are the same on every run.
function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}
