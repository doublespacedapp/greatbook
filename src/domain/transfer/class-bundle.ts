import type { Instant } from '../dates'
import {
  defaultCategories,
  defaultGradingPolicy,
  defaultLetterScale,
  defaultMasteryScale,
} from '../defaults'
import { nextSortOrder } from '../order'
import {
  type BenchmarkId,
  type CategoryId,
  type CopyGroupId,
  type FrameworkId,
  type ListCategoryId,
  type ScaleId,
  type SectionId,
  type AdultId,
  type PulloutId,
  type StandardId,
  type StudentId,
  type SubjectId,
  newId,
} from '../ids'
import type {
  Assignment,
  Antecedent,
  Behavior,
  Benchmark,
  BenchmarkWindow,
  Framework,
  GradingPolicy,
  Category,
  Consequence,
  ContactMethod,
  Enrollment,
  Gradebook,
  Scale,
  Section,
  Adult,
  Pullout,
  List,
  ListCategory,
  ListOption,
  Standard,
  Student,
  Subject,
  Term,
  TimeBlock,
  Rotation,
} from '../schema'
import { SCHEMA_VERSION, sourceKey } from '../schema'
import type { TabBar } from '../schema'
import { defaultTabBar } from '../tabs'

// One class, lifted out whole: the class itself plus everything it owns, and copies
// of the gradebook-wide things it points at so the bundle makes sense somewhere else.
// Duplicating a class writes a bundle straight back into the same gradebook; saving
// a class as a template writes the same shape to a file. Both go through here, so a
// template can never carry less than a duplicate does.

export const CLASS_BUNDLE_FORMAT = 5

// What marks a file as one of these. A template is a file one teacher hands to another,
// so copies written before the app was renamed to Greatbook are already in other people's
// hands; the reader in class-file.ts takes either, and only this one is ever written.
export const CLASS_BUNDLE_KIND = 'greatbookClass'
export const LEGACY_CLASS_BUNDLE_KIND = 'gradebookClass'

export type ClassBundle = {
  kind: typeof CLASS_BUNDLE_KIND
  formatVersion: number
  // The gradebook schema the bundle was taken from, so a file can be migrated.
  schemaVersion: number
  exportedAt: Instant
  section: Section
  // Owned by the class.
  standards: Standard[]
  // Not owned by the class -- a framework belongs to the whole gradebook -- but carried
  // because the standards above name it. See extractClass for why it has to travel.
  //
  // Added after the format was already in teachers' hands, so a bundle written before it
  // has none and the reader defaults it to an empty list.
  frameworks: Framework[]
  categories: Category[]
  scales: Scale[]
  assignments: Assignment[]
  // A benchmark owns its ranges, so a test travels whole. Its windows come with it,
  // because a test with no sittings is only half of what the teacher set up.
  benchmarks: Benchmark[]
  benchmarkWindows: BenchmarkWindow[]
  // The class's behavior vocabulary, the antecedents and the consequences beside it, and
  // never a single record.
  //
  // The three lists are class setup like its categories and scales, so a duplicate or a
  // template starts with the words the original used. The records are children's names
  // attached to what they did, and a template is a file that gets emailed: those stay
  // where they were written, at every setting, with no part to switch them on.
  behaviors: Behavior[]
  antecedents: Antecedent[]
  consequences: Consequence[]
  // How the class reaches families -- Phone, Email, Note home. The same kind of thing as
  // the behavior vocabulary: words the class logs with, never a log. What was said to whom
  // is a record of a child and stays where it was written.
  contactMethods: ContactMethod[]
  // Owned by the class as well, and always carried whole: a copy that arrived with two
  // of its four quarters would be missing half its year.
  terms: Term[]
  // The class's blocks, its rotation if it runs one, and what a student leaves the room for.
  //
  // The blocks are class setup like the categories are, so a duplicate
  // or a template starts with the week the original kept. The pullouts come with them for
  // the reason the behavior words do: they are the list the week is written in, and a copy
  // with the blocks but not the names on them is half a week.
  //
  // The days that differ do *not* travel. A closure and a field trip are things that
  // happened on dates, in the way a behavior record is: a second period of the same course
  // has its own calendar, and a template emailed to another teacher must not arrive
  // carrying another district's holidays.
  //
  // The lessons do not travel either, and for the same reason said about a different row.
  // A lesson is what one block was doing on one date, so it is dated in the way a closure
  // is -- and it is more personal than a closure rather than less: it is the teacher's own
  // sentences about their own class, and a template is a file that gets emailed. A
  // duplicate is the weaker case of the same rule, and is left with the rule rather than
  // given an exception, because the two insert paths share this one bundle on purpose.
  //
  // Written down because the omission is otherwise indistinguishable from an oversight:
  // every other map the schema has is either named here or named in the comment above as
  // something deliberately left out, and this is the third.
  rotations: Rotation[]
  timeBlocks: TimeBlock[]
  pullouts: Pullout[]
  // The class's other adults, which travel with the blocks for the reason the pullouts do:
  // a week that says a speech therapist was there, landing somewhere with no list to say
  // who that is, is half a week.
  adults: Adult[]
  // The class's own columns and the choices in them, never the answers: an answer is a
  // fact about one child, and a template is a file that gets emailed.
  //
  // The categories travel with them, under the same flag: a template that arrives with
  // twenty columns and no words for how they are filed is half a setup.
  listCategories: ListCategory[]
  lists: List[]
  listOptions: ListOption[]
  // Shared by the whole gradebook. Matched by name when the bundle lands somewhere
  // that already has them.
  subjects: Subject[]
  // Only present when the bundle was asked to carry them. Never a mark: see ClassParts.
  students: Student[]
  enrollments: Enrollment[]
}

export type ClassParts = {
  subjects: boolean
  standards: boolean
  categories: boolean
  grading: boolean
  assignments: boolean
  benchmarks: boolean
  // The three name lists together, because a teacher deciding whether to carry the words
  // they log with is not thinking about behaviors, antecedents and consequences
  // separately. Never the records: there is no setting that carries those.
  behaviors: boolean
  // The methods only, for the same reason: a template carries the ways a class reaches
  // families, never a single conversation.
  contactMethods: boolean
  // The blocks and the pullouts together, for the reason the behavior words are one part: a
  // teacher deciding whether to carry the schedule is not thinking about the rotation, the
  // blocks and the pullouts separately. Never the days that differ -- those stay.
  schedule: boolean
  // The columns and their choices, never the answers. A template carries what a class
  // records about its students, not what it recorded about last year's -- which is the line
  // the behavior words and the contact methods already draw.
  lists: boolean
  students: boolean
}

// Which parts of a duplicate are the same work as the original's rather than the new
// class's own. Beside ClassParts because it is the same kind of thing: an answer a dialog
// collects and an insert reads.
export type ClassLinks = { assignments: boolean; benchmarks: boolean }

export const NO_LINKS: ClassLinks = { assignments: false, benchmarks: false }

export const ALL_PARTS: ClassParts = {
  subjects: true,
  standards: true,
  categories: true,
  grading: true,
  assignments: true,
  benchmarks: true,
  behaviors: true,
  contactMethods: true,
  schedule: true,
  lists: true,
  students: true,
}

// What a class holds, for a dialog that asks which parts to take.
export function countParts(gb: Gradebook, sectionId: SectionId): Record<keyof ClassParts, number> {
  const assignments = Object.values(gb.assignments).filter((a) => a.sectionId === sectionId)
  const benchmarks = Object.values(gb.benchmarks).filter((b) => b.sectionId === sectionId)
  return {
    subjects: Object.values(gb.subjects).filter((s) => s.sectionId === sectionId).length,
    standards: Object.values(gb.standards).filter((s) => s.sectionId === sectionId).length,
    categories: Object.values(gb.categories).filter((c) => c.sectionId === sectionId).length,
    grading: Object.values(gb.scales).filter((s) => s.sectionId === sectionId).length,
    assignments: assignments.length,
    benchmarks: benchmarks.length,
    behaviors:
      Object.values(gb.behaviors).filter((b) => b.sectionId === sectionId).length +
      Object.values(gb.antecedents).filter((a) => a.sectionId === sectionId).length +
      Object.values(gb.consequences).filter((c) => c.sectionId === sectionId).length,
    contactMethods: Object.values(gb.contactMethods).filter((m) => m.sectionId === sectionId)
      .length,
    // Every block the class keeps, which is what a teacher would recognize as the size of
    // a week: a block says its own recurrence, so one row is the whole of a Monday lesson
    // whether it repeats weekly, every other week or once. The pullouts are counted with
    // the behavior words they resemble.
    schedule: Object.values(gb.timeBlocks).filter((b) => b.sectionId === sectionId).length,
    lists: Object.values(gb.lists).filter((l) => l.sectionId === sectionId).length,
    students: Object.values(gb.enrollments).filter((e) => e.sectionId === sectionId).length,
  }
}

export function extractClass(
  gb: Gradebook,
  sectionId: SectionId,
  parts: ClassParts,
  at: Instant,
): ClassBundle | undefined {
  const section = gb.sections[sectionId]
  if (section === undefined) return undefined

  // Standards and assignments name a subject, so the subjects come whenever they do.
  const wantsSubjects = parts.subjects || parts.standards || parts.assignments || parts.benchmarks
  const subjects = wantsSubjects
    ? Object.values(gb.subjects).filter((s) => s.sectionId === sectionId)
    : []
  const standards = parts.standards
    ? Object.values(gb.standards).filter((s) => s.sectionId === sectionId)
    : []
  // The frameworks those standards came from. A standard imported from Common Core keeps
  // a source naming its framework, and the schema refuses a source whose framework is not
  // there -- so a template carrying such a standard has to carry the framework too, or the
  // gradebook it is opened into cannot be opened again.
  //
  // Only the ones actually named, rather than every framework the source gradebook holds:
  // a framework nothing in this class points at is another class's import.
  const named = new Set(
    standards.map((s) => s.source?.frameworkId).filter((id) => id !== undefined),
  )
  const frameworks = Object.values(gb.frameworks).filter((f) => named.has(f.id))
  const categories = parts.categories
    ? Object.values(gb.categories).filter((c) => c.sectionId === sectionId)
    : []
  const scales = parts.grading
    ? Object.values(gb.scales).filter((s) => s.sectionId === sectionId)
    : []
  const assignments = parts.assignments
    ? Object.values(gb.assignments).filter((a) => a.sectionId === sectionId)
    : []
  const benchmarks = parts.benchmarks
    ? Object.values(gb.benchmarks).filter((b) => b.sectionId === sectionId)
    : []
  const benchmarkIds = new Set(benchmarks.map((b) => b.id))
  const benchmarkWindows = Object.values(gb.benchmarkWindows).filter((w) =>
    benchmarkIds.has(w.benchmarkId),
  )
  const behaviors = parts.behaviors
    ? Object.values(gb.behaviors).filter((b) => b.sectionId === sectionId)
    : []
  const antecedents = parts.behaviors
    ? Object.values(gb.antecedents).filter((a) => a.sectionId === sectionId)
    : []
  const consequences = parts.behaviors
    ? Object.values(gb.consequences).filter((c) => c.sectionId === sectionId)
    : []
  const contactMethods = parts.contactMethods
    ? Object.values(gb.contactMethods).filter((m) => m.sectionId === sectionId)
    : []
  const rotations = parts.schedule
    ? Object.values(gb.rotations)
        .filter((r) => r.sectionId === sectionId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  // Every block of the class. There is no longer any other kind: a day that differs says
  // so on a day plan, and the blocks it leaves out are the class's own blocks with a date
  // on their except list -- so nothing here has to decide which blocks belong to a day.
  const timeBlocks = parts.schedule
    ? Object.values(gb.timeBlocks).filter((b) => b.sectionId === sectionId)
    : []
  const pullouts = parts.schedule
    ? Object.values(gb.pullouts)
        .filter((s) => s.sectionId === sectionId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  const adults = parts.schedule
    ? Object.values(gb.adults)
        .filter((a) => a.sectionId === sectionId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  // The columns and their choices, sorted by id so a bundle taken twice is the same bytes.
  // Never the answers: a template is a file that gets emailed, and an answer is a fact about
  // one child -- the line the behavior records and the contact log already sit behind.
  const listCategories = parts.lists
    ? Object.values(gb.listCategories)
        .filter((c) => c.sectionId === sectionId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  const lists = parts.lists
    ? Object.values(gb.lists)
        .filter((l) => l.sectionId === sectionId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  const listOptions = parts.lists
    ? Object.values(gb.listOptions)
        .filter((o) => lists.some((l) => l.id === o.listId))
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    : []
  const enrollments = parts.students
    ? Object.values(gb.enrollments).filter((e) => e.sectionId === sectionId)
    : []
  const students = enrollments.map((e) => gb.students[e.studentId]).filter((s) => s !== undefined)

  // Every grading period the class has, not only the ones with work in them: they are
  // part of how the class is set up, and a copy that arrived with two of its four
  // quarters would be missing half its year.
  const terms = Object.values(gb.terms)
    .filter((t) => t.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)

  return {
    kind: CLASS_BUNDLE_KIND,
    formatVersion: CLASS_BUNDLE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: at,
    section: copyOf(section),
    standards: copyOf(standards),
    frameworks: copyOf(frameworks),
    categories: copyOf(categories),
    scales: copyOf(scales),
    assignments: copyOf(assignments),
    benchmarks: copyOf(benchmarks),
    benchmarkWindows: copyOf(benchmarkWindows),
    behaviors: copyOf(behaviors),
    antecedents: copyOf(antecedents),
    consequences: copyOf(consequences),
    contactMethods: copyOf(contactMethods),
    rotations: copyOf(rotations),
    timeBlocks: copyOf(timeBlocks),
    pullouts: copyOf(pullouts),
    adults: copyOf(adults),
    listCategories: copyOf(listCategories),
    lists: copyOf(lists),
    listOptions: copyOf(listOptions),
    subjects: copyOf(subjects),
    terms: copyOf(terms),
    students: copyOf(students),
    enrollments: copyOf(enrollments),
  }
}

export type InsertOptions = {
  name: string
  parts: ClassParts
  // Whether the work that lands here is the same work as the work it was copied from, kept
  // in step with it, or the new class's own.
  //
  // Asked per part rather than once, because they are separate decisions: a teacher taking
  // a second period of one course wants its quizzes to stay the same quizzes, and may or
  // may not want its screeners tied to the first period's.
  //
  // Only ever set when duplicating a class inside one gradebook. A bundle written to a
  // file or read into a different gradebook cannot be in step with anything: the work it
  // was copied from is not there to be edited.
  //
  // Optional, and the new class's own work when left out. Every other way a bundle is
  // written in wants that, and a way of writing one in that has not thought about the
  // question should get the answer that keeps two classes apart.
  link?: Partial<ClassLinks> | undefined
}

// Puts a copy in the same group as the work it was copied from, giving that work a group
// to belong to when this is the first time it has been kept in more than one class.
//
// Undefined when there is nothing to join: the caller did not ask for the two to be kept
// in step, or the work is not in this gradebook to be edited alongside.
function groupWith(
  original: { copyGroupId?: CopyGroupId | undefined } | undefined,
  link: boolean | undefined,
): CopyGroupId | undefined {
  if (link !== true || original === undefined) return undefined
  original.copyGroupId ??= newId.copyGroup()
  return original.copyGroupId
}

// The bar an inserted class gets, and it always comes across.
//
// Not tied to parts.grading, though the five flags it replaced were: the bar stopped
// being part of the grading policy, and a teacher unticking grading settings when they
// duplicate a class is not asking for a different set of tabs. Arranging a bar once and
// having every class made from the template open that way is most of what a template is
// for. The cost is that a template showing Benchmarks, inserted without its benchmarks,
// gives a class an empty Benchmarks tab -- which is on screen, and one switch to undo.
//
// A template written before version 18 has no bar, and may still carry the five flags it
// replaced. Nothing migrates such a file: deserializeClass checks the shape far enough to
// give a teacher a plain answer and leaves the rest to the schema on save. So those flags
// are read here or nowhere, and nowhere means a class that cannot be saved.
function tabsFrom(from: Section): TabBar {
  if (Array.isArray(from.tabs) && from.tabs.length > 0) return from.tabs
  const policy: unknown = (from as unknown as Record<string, unknown>)['gradingPolicy']
  const flags: Record<string, unknown> =
    typeof policy === 'object' && policy !== null ? (policy as Record<string, unknown>) : {}
  return defaultTabBar().map((choice) => {
    if (choice.tab === 'setup') return choice
    const flag = `${choice.tab}Mode`
    return flag in flags ? { tab: choice.tab, shown: flags[flag] === true } : choice
  })
}

// Writes a bundle into a gradebook as a new class. Everything the class owns gets a
// fresh id so a bundle can land twice; subjects and grading periods are matched to
// what is already there by name and only created when they are missing. Students are
// matched by name too, so re-importing a class does not double the roster.
export function insertClass(
  gb: Gradebook,
  bundle: ClassBundle,
  options: InsertOptions,
  at: Instant,
): SectionId {
  const parts = options.parts
  const sectionId = newId.section()

  // Standards and assignments name a subject, so subjects come whenever they do.
  const subjectFor = new Map<SubjectId, SubjectId>()
  const wantedSubjects =
    parts.subjects || parts.standards || parts.assignments || parts.benchmarks
      ? bundle.subjects
      : []
  wantedSubjects.forEach((subject, i) => {
    const id = newId.subject()
    gb.subjects[id] = { ...subject, id, sectionId, sortOrder: i }
    subjectFor.set(subject.id, id)
  })

  // Grading periods come with the class and belong to it, like its categories and scales.
  //
  // They used to be matched by name against whatever the gradebook already had, because
  // they were shared by all of it. Now a class owns its own, so a copy gets its own too:
  // matching by name would hand the new class the original's periods, and re-dating one
  // would move both. Same dates to start with, and nothing joining them afterwards.
  // Nothing needs to remember which new period stands for which old one. Assignments
  // used to name their period, so inserting them meant translating every id; they carry
  // their due date instead, and the copied periods have the copied dates.
  bundle.terms.forEach((term, i) => {
    const id = newId.term()
    gb.terms[id] = { ...term, id, sectionId, sortOrder: i }
  })

  const scaleFor = new Map<ScaleId, ScaleId>()
  if (parts.grading) {
    for (const scale of bundle.scales) {
      const id = newId.scale()
      gb.scales[id] = { ...scale, id, sectionId }
      scaleFor.set(scale.id, id)
    }
  }

  const categoryFor = new Map<CategoryId, CategoryId>()
  if (parts.categories) {
    for (const category of bundle.categories) {
      const id = newId.category()
      gb.categories[id] = { ...category, id, sectionId }
      categoryFor.set(category.id, id)
    }
  }

  // The framework each arriving one becomes here.
  //
  // A framework already in this gradebook that names the same import is reused rather
  // than added again: that is what the source on a standard is for -- "so a later import
  // updates rather than duplicates" -- and a teacher opening four templates that all cite
  // Common Core should end up with one Common Core, not four. Matched on the name, the
  // publisher and the version together, because that triple is what the teacher sees and
  // what an import writes; the id cannot be matched on, being fresh in every gradebook.
  //
  // importedAt is deliberately not matched: the same framework imported by two teachers
  // on two days is the same framework.
  const identityOf = (f: Framework) => `${f.name} ${f.publisher ?? ''} ${f.version ?? ''}`
  const frameworkFor = new Map<FrameworkId, FrameworkId>()
  if (parts.standards) {
    const here = new Map(Object.values(gb.frameworks).map((f) => [identityOf(f), f.id]))
    for (const framework of bundle.frameworks) {
      const already = here.get(identityOf(framework))
      if (already !== undefined) {
        frameworkFor.set(framework.id, already)
        continue
      }
      const id = newId.framework()
      gb.frameworks[id] = { ...framework, id }
      here.set(identityOf(framework), id)
      frameworkFor.set(framework.id, id)
    }
  }

  const standardFor = new Map<StandardId, StandardId>()
  if (parts.standards) {
    for (const standard of bundle.standards) standardFor.set(standard.id, newId.standard())
    for (const standard of bundle.standards) {
      const id = standardFor.get(standard.id)
      const subjectId = subjectFor.get(standard.subjectId)
      if (id === undefined || subjectId === undefined) continue
      const parent =
        standard.parentStandardId === undefined
          ? undefined
          : standardFor.get(standard.parentStandardId)
      const copy: Standard = { ...standard, id, sectionId, subjectId }
      // A standard whose parent did not come along sits at the top level.
      if (parent === undefined) delete copy.parentStandardId
      else copy.parentStandardId = parent
      // Repointed at the framework as it is known here. A standard whose framework did not
      // come along -- a bundle written before frameworks travelled -- keeps no source at
      // all, because a source naming a framework that is not here is the reference the
      // schema refuses.
      const framework =
        standard.source === undefined ? undefined : frameworkFor.get(standard.source.frameworkId)
      if (standard.source === undefined) delete copy.source
      else if (framework === undefined) delete copy.source
      else copy.source = { ...standard.source, frameworkId: framework }
      gb.standards[id] = copy
    }
  }

  // Bringing the grading settings across means bringing the scales they name. Not
  // bringing them means the class starts with its own fresh pair, because a class
  // whose policy points at another gradebook's scales cannot be opened again.
  const own = parts.grading
    ? {
        letter: scaleFor.get(bundle.section.gradingPolicy.letterScaleId ?? ('' as ScaleId)),
        mastery: scaleFor.get(bundle.section.gradingPolicy.masteryScaleId ?? ('' as ScaleId)),
      }
    : { letter: undefined, mastery: undefined }
  const letter = own.letter ?? addScale(gb, defaultLetterScale(sectionId))
  const mastery = own.mastery ?? addScale(gb, defaultMasteryScale(sectionId))
  const policy: GradingPolicy = {
    ...(parts.grading ? bundle.section.gradingPolicy : defaultGradingPolicy(letter, mastery)),
    letterScaleId: letter,
    masteryScaleId: mastery,
  }

  const section: Section = {
    ...bundle.section,
    id: sectionId,
    name: options.name,
    gradingPolicy: policy,
    tabs: tabsFrom(bundle.section),
    sortOrder: nextSortOrder(gb.sections),
    createdAt: at,
  }
  gb.sections[sectionId] = section

  // Which student in this gradebook stands for which student in the bundle.
  //
  // Kept because a block can name students, and it is the one thing here that points at a
  // student rather than at a subject or a category. Every other row resolved its student
  // inline, which is why this map did not exist before.
  const studentFor = new Map<StudentId, StudentId>()
  if (parts.students) {
    bundle.enrollments
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .forEach((enrollment, i) => {
        const student = bundle.students.find((s) => s.id === enrollment.studentId)
        if (student === undefined) return
        // The same child, if this gradebook already has them. The export they arrived in
        // is the better answer where both sides have one, because it survives a
        // nickname: a roster imported from Google Classroom and a template that spells
        // one child "Alex" rather than "Alexander" are otherwise two students. Names are
        // the fallback, and all a template written before any of this has.
        const incoming = student.source
        const match =
          (incoming === undefined
            ? undefined
            : Object.values(gb.students).find(
                (x) => x.source !== undefined && sourceKey(x.source) === sourceKey(incoming),
              )) ??
          Object.values(gb.students).find(
            (x) =>
              x.firstName.toLowerCase() === student.firstName.toLowerCase() &&
              x.lastName.toLowerCase() === student.lastName.toLowerCase(),
          )
        const studentId = match?.id ?? newId.student()
        if (match === undefined) gb.students[studentId] = { ...student, id: studentId }
        // Matched by name, and the arriving copy knows which export it came from while
        // the one already here does not. Keep it, or the link is quietly thrown away and
        // the next import adds this child a second time.
        else if (match.source === undefined && incoming !== undefined) match.source = incoming
        studentFor.set(student.id, studentId)
        const id = newId.enrollment()
        gb.enrollments[id] = {
          ...enrollment,
          id,
          sectionId,
          studentId,
          status: { kind: 'active' },
          sortOrder: i,
        }
      })
  }

  if (parts.assignments) {
    // Assignments must name a category this class owns, so one is made if the
    // teacher chose not to bring the originals.
    const fallbackCategoryId =
      Object.values(gb.categories).find((c) => c.sectionId === sectionId)?.id ??
      addCategory(gb, sectionId)
    for (const assignment of bundle.assignments) {
      const id = newId.assignment()
      const subjectId = subjectFor.get(assignment.subjectId)
      // Only the subject can turn an assignment away now. It used to have to find the
      // destination class's equivalent grading period too, and silently dropped the
      // assignment when it could not -- so importing a class into one whose periods were
      // shaped differently lost work without saying so. The due date travels, and which
      // period it counts toward follows from that.
      if (subjectId === undefined) continue
      const categoryId = categoryFor.get(assignment.categoryId)
      const scoreType =
        assignment.scoreType.kind === 'masteryLevel'
          ? {
              ...assignment.scoreType,
              scaleId: scaleFor.get(assignment.scoreType.scaleId) ?? assignment.scoreType.scaleId,
            }
          : assignment.scoreType
      const copy: Assignment = {
        ...assignment,
        id,
        sectionId,
        subjectId,
        scoreType,
        categoryId: categoryId ?? fallbackCategoryId,
        standardIds: assignment.standardIds
          .map((standardId) => standardFor.get(standardId))
          .filter((standardId) => standardId !== undefined),
        createdAt: at,
      }
      const group = groupWith(gb.assignments[assignment.id], options.link?.assignments)
      if (group === undefined) delete copy.copyGroupId
      else copy.copyGroupId = group
      // Nor does the export it was first imported from. A template is opened next year,
      // or by somebody else, and the class it lands in was never in that Google
      // Classroom course.
      delete copy.source
      gb.assignments[id] = copy
    }
  }

  if (parts.benchmarks) {
    const benchmarkFor = new Map<BenchmarkId, BenchmarkId>()
    for (const benchmark of bundle.benchmarks) {
      const subjectId = subjectFor.get(benchmark.subjectId)
      // A test with no subject in this class has nothing to hang from, so it is left out
      // rather than pointed at another class's subject.
      if (subjectId === undefined) continue
      const id = newId.benchmark()
      const copy: Benchmark = {
        ...benchmark,
        id,
        sectionId,
        subjectId,
        // Copied rather than shared, so inserting one bundle twice gives two tests whose
        // ranges can be edited apart.
        bands: benchmark.bands.map((band) => ({ ...band })),
        standardIds: benchmark.standardIds
          .map((standardId) => standardFor.get(standardId))
          .filter((standardId) => standardId !== undefined),
        sortOrder: nextSortOrder(gb.benchmarks),
        createdAt: at,
      }
      const group = groupWith(gb.benchmarks[benchmark.id], options.link?.benchmarks)
      if (group === undefined) delete copy.copyGroupId
      else copy.copyGroupId = group
      gb.benchmarks[id] = copy
      benchmarkFor.set(benchmark.id, id)
    }
    for (const window of bundle.benchmarkWindows) {
      const benchmarkId = benchmarkFor.get(window.benchmarkId)
      if (benchmarkId === undefined) continue
      const id = newId.benchmarkWindow()
      const copy: BenchmarkWindow = {
        id,
        benchmarkId,
        label: window.label,
        givenDate: window.givenDate,
        sortOrder: window.sortOrder,
      }
      // Absent means the test's own ranges apply, so an absent override stays absent.
      if (window.bands !== undefined) copy.bands = window.bands.map((band) => ({ ...band }))
      const group = groupWith(gb.benchmarkWindows[window.id], options.link?.benchmarks)
      if (group !== undefined) copy.copyGroupId = group
      gb.benchmarkWindows[id] = copy
    }
  }

  // The vocabulary, and nothing logged under it. A bundle carries no records at all, so
  // there is no id map to keep here and nothing downstream to point at one.
  if (parts.behaviors) {
    for (const behavior of bundle.behaviors) {
      const id = newId.behavior()
      gb.behaviors[id] = { ...behavior, id, sectionId, createdAt: at }
    }
    for (const antecedent of bundle.antecedents) {
      const id = newId.antecedent()
      gb.antecedents[id] = { ...antecedent, id, sectionId, createdAt: at }
    }
    for (const consequence of bundle.consequences) {
      const id = newId.consequence()
      gb.consequences[id] = { ...consequence, id, sectionId, createdAt: at }
    }
  }

  if (parts.contactMethods) {
    for (const method of bundle.contactMethods) {
      const id = newId.contactMethod()
      gb.contactMethods[id] = { ...method, id, sectionId, createdAt: at }
    }
  }

  // The columns and their choices, each under a fresh id, and no answers at all.
  //
  // There are none in the bundle to land -- see ClassParts -- so a duplicate arrives with
  // the same columns set up and every cell empty, which is what a teacher duplicating a
  // class for next year wants: the seating chart they designed, not last year's seats.
  if (parts.lists) {
    // The categories first, and their new ids kept, because each column below is filed
    // under one by id. Landing the columns first would mean remapping against a map that
    // is not built yet, and every column would arrive filed under nothing -- quietly, with
    // the bundle still perfectly valid.
    const became = new Map<string, ListCategoryId>()
    for (const category of bundle.listCategories) {
      const id = newId.listCategory()
      became.set(category.id, id)
      gb.listCategories[id] = { ...category, id, sectionId }
    }
    for (const list of bundle.lists) {
      const id = newId.list()
      const filedUnder = list.categoryId === undefined ? undefined : became.get(list.categoryId)
      gb.lists[id] = {
        ...list,
        id,
        sectionId,
        createdAt: at,
        // Dropped rather than carried where the category did not come with it, which is
        // what an old template written before categories existed looks like.
        ...(filedUnder === undefined ? { categoryId: undefined } : { categoryId: filedUnder }),
      }
      for (const option of bundle.listOptions) {
        if (option.listId !== list.id) continue
        const optionId = newId.listOption()
        gb.listOptions[optionId] = { ...option, id: optionId, listId: id }
      }
    }
  }

  if (parts.schedule) {
    // Every row takes a fresh id and drops any copy group it was in. The landed class is a
    // copy of a class, not a member of the original's group: a group means "these classes
    // keep the same one, and editing it edits all of them", which is a thing a teacher asks
    // for with the class picker rather than something a duplicate should assume.
    const pulloutFor = new Map<PulloutId, PulloutId>()
    for (const pullout of bundle.pullouts) {
      const id = newId.pullout()
      const copy: Pullout = { ...pullout, id, sectionId, createdAt: at }
      delete copy.copyGroupId
      gb.pullouts[id] = copy
      pulloutFor.set(pullout.id, id)
    }

    const adultFor = new Map<AdultId, AdultId>()
    for (const adult of bundle.adults) {
      const id = newId.adult()
      const copy: Adult = { ...adult, id, sectionId, createdAt: at }
      delete copy.copyGroupId
      gb.adults[id] = copy
      adultFor.set(adult.id, id)
    }

    // The rotation, if the class it came from ran one. Re-ided and out of its copy group:
    // this is a copy of a class, not a second member of the original's group.
    bundle.rotations.forEach((rotation) => {
      const id = newId.rotation()
      const copy: Rotation = { ...rotation, id, sectionId }
      delete copy.copyGroupId
      gb.rotations[id] = copy
    })

    for (const block of bundle.timeBlocks) {
      // A block whose subject or pullout did not come along is dropped rather than left
      // pointing at the class it came from, which is the rule every other reference here
      // follows: a copy that named another class's math would put that class's name on this
      // class's week and its minutes in this class's totals.
      // Each half it names has to come along. A block that says Math and Speech is only
      // that block with both, so losing either drops it rather than landing a block that
      // says half of what the teacher wrote.
      let topic = block.topic
      if (topic.subjectId !== undefined) {
        const subjectId = subjectFor.get(topic.subjectId)
        if (subjectId === undefined) continue
        topic = { ...topic, subjectId }
      }
      if (topic.pulloutId !== undefined) {
        const pulloutId = pulloutFor.get(topic.pulloutId)
        if (pulloutId === undefined) continue
        topic = { ...topic, pulloutId }
      }
      // The same for the students it names. Where they did not come along, the block is
      // dropped rather than pointed at another class's children -- and a block left naming
      // nobody is dropped for the reason the resolver drops one: nothing would draw it.
      let audience = block.audience
      if (audience.kind === 'theseStudents') {
        const studentIds = audience.studentIds
          .map((old) => studentFor.get(old))
          .filter((id) => id !== undefined)
        if (studentIds.length === 0) continue
        audience = { kind: 'theseStudents', studentIds }
      }
      // The adults it names, and this one shortens the block rather than dropping it --
      // which is the call removing an adult makes everywhere else. A block whose aide did
      // not come along is still the lesson; one whose subject did not is not the block.
      const adultIds = block.adultIds
        .map((old) => adultFor.get(old))
        .filter((id) => id !== undefined)
      const id = newId.timeBlock()
      const copy: TimeBlock = {
        ...block,
        id,
        sectionId,
        when: block.when,
        topic,
        audience,
        adultIds,
      }
      // And out of its copy group, for the reason the pullouts and the rotation are: a
      // landed class is a copy of a class rather than a second member of the original's
      // group, so lunch shared by the class this came from is not shared with this one.
      delete copy.copyGroupId
      gb.timeBlocks[id] = copy
    }
  }

  return sectionId
}

function addScale(gb: Gradebook, scale: Scale): ScaleId {
  const id = newId.scale()
  gb.scales[id] = { ...scale, id }
  return id
}

function addCategory(gb: Gradebook, sectionId: SectionId): CategoryId {
  const [first] = defaultCategories(sectionId)
  const id = newId.category()
  gb.categories[id] = { ...(first ?? { name: 'Work', sortOrder: 0 }), id, sectionId }
  return id
}

// Bundles are plain data. structuredClone cannot copy an Immer draft, so this goes
// through JSON, which is what a template file is anyway.
function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
