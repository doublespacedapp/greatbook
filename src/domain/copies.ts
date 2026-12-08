import { copies } from '@/copy'

import type {
  CategoryId,
  CopyGroupId,
  PulloutId,
  ScaleId,
  SectionId,
  StandardId,
  SubjectId,
} from './ids'
import type {
  Assignment,
  Benchmark,
  BenchmarkWindow,
  BlockTopic,
  DayPlan,
  Gradebook,
  Pullout,
  Rotation,
  TimeBlock,
} from './schema'

// One piece of work described once and kept in several classes.
//
// A class owns everything it teaches with, so the same quiz in three periods is three
// assignments, each naming its own class's subject, category, standards and scale.
// Carrying one class's ids into another would leave a copy pointing at a category the
// destination's grid never shows and its grades never weigh, so every copy is resolved
// against the class it lands in, by the name a teacher reads rather than by id.
//
// Matching by name would be a thin thread to hang this on if it were the only rule, since
// nothing makes a teacher call one class's subject what they called another's. Two things
// keep it from being thin:
//
// Every class is set up with the same five categories, so two classes made by hand agree
// on those without anybody trying.
//
// The comparison is loose in the ways one word gets written twice -- case, surrounding
// spaces, punctuation and the plural. See sameName.
//
// What is left is a class with no matching subject, which is a class teaching something
// else. That one is said to be unavailable in the interface, with the missing subject
// named, rather than being given something that nearly fits.
//
// A class with exactly one subject used to be an exception, taking the work whatever that
// subject was called. It is not one any more: the work arrives filed under a subject nobody
// chose, and neither the grid nor the report card that then counts it shows the name it was
// given elsewhere. Being told a class does not teach Reading is a fact a teacher can act on;
// finding a Reading quiz inside Math is not. See subjectFor.

// Why a class cannot take a piece of work, and what it is missing. The name is the one
// the source class uses, which is the only name worth telling a teacher: it is what they
// would have to add to the other class for the two to line up.
export type Unavailable =
  | { kind: 'noSubject'; name: string }
  // A class that runs no cycle at all, and one that runs a cycle of a different length.
  // Both are refusals rather than things to fix on the teacher's behalf: see rotationLike.
  | { kind: 'noCycle' }
  | { kind: 'otherCycle'; days: number }
  | { kind: 'noCategory'; name: string }
  | { kind: 'noScale'; name: string }
  | { kind: 'noBenchmark'; name: string }

export type Resolved<T> = { ok: true; value: T } | { ok: false; because: Unavailable }

// The same reason as the phrase to show beside the class's name.
//
// Beside the reasons rather than in the picker that renders it, so that the three panels
// cannot come to explain the same absence three ways, and so that adding a reason above
// fails to compile until it has been given words.
export function unavailableSaid(because: Unavailable): string {
  switch (because.kind) {
    case 'noSubject':
      return copies.noSubject(because.name)
    case 'noCycle':
      return copies.noCycle
    case 'otherCycle':
      return copies.otherCycle(because.days)
    case 'noCategory':
      return copies.noCategory(because.name)
    case 'noScale':
      return copies.noScale
    case 'noBenchmark':
      return copies.noBenchmark(because.name)
    default: {
      const never: never = because
      throw new Error(`Unhandled reason ${String(never)}`)
    }
  }
}

function found<T>(value: T): Resolved<T> {
  return { ok: true, value }
}

function missing<T>(because: Unavailable): Resolved<T> {
  return { ok: false, because }
}

// Everything a class needs to hold its own copy of one assignment.
export type AssignmentParts = {
  subjectId: SubjectId
  // Undefined where the class has no category by this name and may be given one: see
  // assignmentPartsFor. Whoever writes the work makes the category first.
  categoryId: CategoryId | undefined
  standardIds: StandardId[]
  scaleId: ScaleId | undefined
}

// Two names a teacher would say are the same thing.
//
// Nothing makes one class's categories agree with another's. They start out the same --
// every class is set up with the same five -- and then a teacher adds "Labs" to one and
// renames "Quiz" to "Quizzes" in another, and from then on the two classes cannot share a
// quiz over a letter. So the comparison is deliberately loose about the ways one word gets
// written twice: case, spaces, punctuation, and the plural.
//
// It stays loose about spelling and nothing else. Two names have to be near enough to
// identical to match, so the worst a collision can do is choose between two categories a
// teacher gave near-identical names, and a genuinely different category is still refused
// with its name said out loud rather than being quietly filed under something else.
//
// The plural rules are English, which the rest of this app leaves to Intl. They are here
// because this compares a teacher's own two names inside one gradebook, so both sides are
// always the language they were typed in, and it is a comparison rather than anything the
// app says. A locale that pluralizes differently replaces the two lines that do it.
function nameKeys(name: string): string[] {
  const plain = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const keys = [plain]
  if (plain.endsWith('es')) {
    const stem = plain.slice(0, -2)
    keys.push(stem)
    // "quizzes" to "quiz": es dropped leaves a doubled consonant behind.
    if (stem.length > 1 && stem.at(-1) === stem.at(-2)) keys.push(stem.slice(0, -1))
  } else if (plain.endsWith('s')) {
    keys.push(plain.slice(0, -1))
  }
  return keys
}

export function sameName(a: string, b: string): boolean {
  const mine = nameKeys(a)
  return nameKeys(b).some((key) => mine.includes(key))
}

// What a duplicate is called: "Table group 2", then 3, and so on past whatever names are
// already taken beside it. A number, because the teacher renames it anyway and a number
// says only that this is another of the same.
//
// One function for every duplicate in a class, so a copied list, a copied assignment and
// a copied benchmark are not each named by a rule of their own.
export function nextCopyName(name: string, taken: readonly string[]): string {
  for (let n = 2; ; n += 1) {
    const candidate = `${name} ${String(n)}`
    if (!taken.some((other) => sameName(other, candidate))) return candidate
  }
}

// The destination's own subject, by name.
//
// By name and nothing else. A class with exactly one subject used to match whatever it was
// called, on the grounds that a class per period teaches one thing and the panel does not
// even show a subject control there, so there was no name for a teacher to have got wrong.
//
// What that reasoning left out is that the name is not nothing to the class receiving the
// work. Under it a Reading quiz carried into a class that teaches only Math arrived as Math
// -- filed under a subject nobody chose, on a report card that now says Math includes it --
// and the same rule drew a Science block on a timetable as Math. A teacher looking at either
// would have no way to tell it had been renamed on the way in, because both screens show the
// destination's own subject and never the one it came from.
//
// So the two classes have to agree on the name, loosely -- see sameName, which is deliberately
// relaxed about case, spaces, punctuation and the plural. Where they do not, the class is
// refused and told which subject it is missing, which is a sentence a teacher can act on.
function subjectFor(gb: Gradebook, sectionId: SectionId, name: string): SubjectId | undefined {
  return Object.values(gb.subjects).find((s) => s.sectionId === sectionId && sameName(s.name, name))
    ?.id
}

// The destination's own category, by name, or its only one.
//
// Not created when it is missing, which is the one softening this cannot have. A category
// carries a weight, and weights are renormalized over the categories with work in them
// (see course-grade.ts), so inventing one either moves every grade already in that class
// or -- with no weight, which defaults to 1 beside categories weighted 20, 30 and 50 --
// takes the work in as something that barely counts. Both are invisible, and neither is a
// thing to do to a class the teacher is not looking at. The name is said instead, and
// adding it is one press in that class's setup.
//
// The one exception is a category the teacher has just added from the panel this work is
// being saved from. They typed its name with these classes ticked in front of them, so the
// classes are ones they are looking at, and a category added that way has no weight -- it
// counts as an ordinary share rather than as next to nothing (see unweightedShare in
// course-grade.ts). That case is the caller's to say, as `newCategory`, and is answered
// with no category rather than with someone else's: not even the class's only one, because
// a name typed on purpose is not a name to file under whatever happens to be there.
function categoryFor(
  gb: Gradebook,
  sectionId: SectionId,
  name: string,
  newCategory: boolean,
): CategoryId | undefined {
  const own = Object.values(gb.categories).filter((c) => c.sectionId === sectionId)
  if (own.length === 1 && !newCategory) return own[0]?.id
  return own.find((c) => sameName(c.name, name))?.id
}

// A mastery scale by name, or whichever one the class already grades against.
//
// The fallback is here because a scale is not a thing a teacher tags work with, the way a
// category or a standard is. It is how the class reads levels, and a class that reads them
// some other way still wants the work. Only a class with no mastery scale at all is
// turned away, because there would be nothing to score against.
function masteryScaleLike(gb: Gradebook, sectionId: SectionId, name: string): ScaleId | undefined {
  const own = Object.values(gb.scales).filter(
    (s) => s.sectionId === sectionId && s.kind === 'mastery',
  )
  const byName = own.find((s) => sameName(s.name, name))
  if (byName !== undefined) return byName.id
  const policy = gb.sections[sectionId]?.gradingPolicy.masteryScaleId
  if (policy !== undefined && own.some((s) => s.id === policy)) return policy
  return own[0]?.id
}

// The standards in the destination class with the same codes, in the order they were
// tagged. Silently short: a tag is an extra, and a class that has not imported a standard
// should still get the work rather than be turned away over a label.
function standardsLike(
  gb: Gradebook,
  sectionId: SectionId,
  subjectId: SubjectId,
  sourceIds: readonly StandardId[],
): StandardId[] {
  // By code where the tagged standard has one, which is what two classes that imported the
  // same framework share. A standard a teacher wrote in may have no code, and then its name
  // is all it is known by: it matches a standard in the other class that also has no code
  // and the same name. A name is never matched against a code, or against the name of a
  // standard that has a code of its own -- that one is identified by its code.
  const here = Object.values(gb.standards).filter(
    (s) => s.sectionId === sectionId && s.subjectId === subjectId,
  )
  return sourceIds
    .map((id) => gb.standards[id])
    .filter((source) => source !== undefined)
    .map((source) => {
      const { code, label } = source
      return code === undefined
        ? here.find((s) => s.code === undefined && sameName(s.label, label))?.id
        : here.find((s) => s.code !== undefined && sameName(s.code, code))?.id
    })
    .filter((id): id is StandardId => id !== undefined)
}

// What one class would have to hold to keep this assignment, or why it cannot.
//
// The wanted subject, category and scale are passed by name rather than read off the
// assignment, because the panel asks this question about a form that is being filled in
// and whose subject may not be the saved one yet.
export function assignmentPartsFor(
  gb: Gradebook,
  sectionId: SectionId,
  wanted: {
    subject: string
    category: string
    scale: string | undefined
    standardIds: StandardId[]
    // The category was added from the panel this is being saved from, so a class without
    // it is given it rather than turned away. See categoryFor.
    newCategory?: boolean | undefined
  },
): Resolved<AssignmentParts> {
  const subjectId = subjectFor(gb, sectionId, wanted.subject)
  if (subjectId === undefined) return missing({ kind: 'noSubject', name: wanted.subject })
  const newCategory = wanted.newCategory === true
  const categoryId = categoryFor(gb, sectionId, wanted.category, newCategory)
  if (categoryId === undefined && !newCategory)
    return missing({ kind: 'noCategory', name: wanted.category })
  let scaleId: ScaleId | undefined
  if (wanted.scale !== undefined) {
    scaleId = masteryScaleLike(gb, sectionId, wanted.scale)
    if (scaleId === undefined) return missing({ kind: 'noScale', name: wanted.scale })
  }
  return found({
    subjectId,
    categoryId,
    standardIds: standardsLike(gb, sectionId, subjectId, wanted.standardIds),
    scaleId,
  })
}

// What one class would have to hold to keep this test. Only its subject: a test carries
// its own ranges and enters no grade, so there is no category and no scale to line up.
export function benchmarkPartsFor(
  gb: Gradebook,
  sectionId: SectionId,
  wanted: { subject: string; standardIds: StandardId[] },
): Resolved<{ subjectId: SubjectId; standardIds: StandardId[] }> {
  const subjectId = subjectFor(gb, sectionId, wanted.subject)
  if (subjectId === undefined) return missing({ kind: 'noSubject', name: wanted.subject })
  return found({
    subjectId,
    standardIds: standardsLike(gb, sectionId, subjectId, wanted.standardIds),
  })
}

// The class's own copy of one test, for a session to be added under.
//
// A session has no class of its own -- it belongs to a test, and the test belongs to the
// class. So a class can only take a session of a test it already has, and the group is
// asked first: two classes may have renamed their copies of one screener apart, and they
// are still the same screener.
export function benchmarkInClass(
  gb: Gradebook,
  sectionId: SectionId,
  source: Benchmark,
): Resolved<Benchmark> {
  const own = Object.values(gb.benchmarks).filter((b) => b.sectionId === sectionId)
  const byGroup =
    source.copyGroupId === undefined
      ? undefined
      : own.find((b) => b.copyGroupId === source.copyGroupId)
  const match = byGroup ?? own.find((b) => sameName(b.name, source.name))
  return match === undefined ? missing({ kind: 'noBenchmark', name: source.name }) : found(match)
}

// Every copy of one piece of work, the one asked about included, in no particular order.
//
// A row with no group is in one class and is its own only member. Everything that reads a
// group goes through here, so that "kept in several classes" is one idea in one place
// rather than the same filter written out at each call.
// Asks for the group and nothing else, which is all it reads.
//
// It used to ask for an id as well, and never looked at one: the filter is on the group,
// because a group names no row. That mattered the moment a day off became something a
// teacher could keep in several classes, since a day is keyed by its class and its date
// rather than by an id -- so the constraint was refusing a row the body handles perfectly
// well. pruneLoneGroups beside it never asked for an id, and now the two agree.
export function groupOf<T extends { copyGroupId?: CopyGroupId | undefined }>(
  rows: Record<string, T>,
  row: T,
): T[] {
  if (row.copyGroupId === undefined) return [row]
  const group = row.copyGroupId
  return Object.values(rows).filter((other) => other.copyGroupId === group)
}

// Drops a copy group that only one row is left in.
//
// A group of one is not a group: work that is in a single class says so by having no group
// at all, and one left standing would have the interface report a piece of work as kept in
// one class. Called after anything that removes rows wholesale -- removing a class takes
// every assignment and test in it without going through the actions that would tidy up
// after themselves, and bringing two copies of a gradebook together can drop one member of
// a pair the same way.
//
// Here beside groupOf rather than with the actions that call it, because this and that are
// the same idea from two sides and "kept in several classes" should be one thing in one
// place. It is also the only way the merge can reach it, since nothing in the domain may
// import from the store.
export function pruneLoneGroups(
  rows: Record<string, { copyGroupId?: CopyGroupId | undefined }>,
): void {
  const counts = new Map<CopyGroupId, number>()
  for (const row of Object.values(rows))
    if (row.copyGroupId !== undefined)
      counts.set(row.copyGroupId, (counts.get(row.copyGroupId) ?? 0) + 1)
  for (const row of Object.values(rows))
    if (row.copyGroupId !== undefined && counts.get(row.copyGroupId) === 1) delete row.copyGroupId
}

export function assignmentGroup(gb: Gradebook, assignment: Assignment): Assignment[] {
  return groupOf(gb.assignments, assignment)
}

// The three schedule rows a teacher can keep in more than one class.
//
// The easiest customers this mechanism has. What makes the rest of this file delicate is
// resolving a subject, a category or a scale by name in the class a copy is landing in,
// with an Unavailable reason when nothing matches. None of that applies here: a pullout is
// a name and a number, and a day off is a date, and a date resolves against nothing.
//
// A day is keyed by its class and its date, so its copies are rows under different keys
// that carry the same group -- which groupOf already handles, because it filters on the
// group rather than looking anything up by id.
export function pulloutGroup(gb: Gradebook, pullout: Pullout): Pullout[] {
  return groupOf(gb.pullouts, pullout)
}

export function rotationGroup(gb: Gradebook, rotation: Rotation): Rotation[] {
  return groupOf(gb.rotations, rotation)
}

export function dayPlanGroup(gb: Gradebook, plan: DayPlan): DayPlan[] {
  return groupOf(gb.dayPlans, plan)
}

// The class's own cycle, where it can be the same cycle as another class's.
//
// Matched rather than made. A rotation is the school's, so two classes running it are two
// rows saying the same thing -- but a class that runs no cycle is not running this one, and
// writing one into it would be the app deciding a thing about a class the teacher never
// said. The check is the number of steps, because that is what makes two cycles the same
// cycle: a six-day cycle and a seven-day cycle are different rhythms whatever they are
// called.
//
// The names are not compared and are not copied. One school's Day 3 is another room's
// "C", and a teacher who writes A-F in one class and 1-6 in another is describing one
// cycle in two vocabularies: the group joins step to step, and each class keeps its own
// words for them.
export function rotationLike(
  gb: Gradebook,
  sectionId: SectionId,
  wanted: Rotation,
): Resolved<Rotation> {
  const theirs = Object.values(gb.rotations).find((row) => row.sectionId === sectionId)
  if (theirs === undefined) return missing({ kind: 'noCycle' })
  if (theirs.dayCount !== wanted.dayCount) {
    return missing({ kind: 'otherCycle', days: theirs.dayCount })
  }
  return found(theirs)
}

export function blockGroup(gb: Gradebook, block: TimeBlock): TimeBlock[] {
  return groupOf(gb.timeBlocks, block)
}

// What a class's own copy of a block would say, and what it has to be given first.
//
// Two answers rather than one because this file only reads. An activity the destination has
// not got has to be created there before the block can name it, and creating is the store's
// to do -- so the reading half says which one is wanted and the writing half makes it.
export type BlockTopicHere = {
  topic: BlockTopic
  // The activity to copy into the destination, by id in the class it came from: no close name
  // matched there, so the destination needs its own row before a block can point at one. The
  // id rather than the name, because the row carries the name and the copy group to join.
  fromActivity?: PulloutId
}

// What one class would have to hold to keep a copy of a block, or why it cannot.
//
// Only the topic has to be resolved. A block's times, days and dates mean the same thing in
// any class -- which is the whole point of sharing one: lunch is at the same time in all
// five -- and a block names no category and no scale, because it enters no grade.
//
// A block for some students is not offered across classes at all, and so has no case here:
// it names children who are on one class's roster, and the picker does not show it. See the
// note in block-panel.
export function blockTopicFor(
  gb: Gradebook,
  sectionId: SectionId,
  wanted: BlockTopic,
): Resolved<BlockTopicHere> {
  // Each half resolved by name in the other class, and both have to land: a block that says
  // Math and Speech is only that block in a class that has both, and giving it half of what
  // it says would put a block on the week that is not the one being copied.
  //
  // The two halves are not resolved the same way, and the difference is what each of them
  // costs to invent. A subject carries a color, a code and a place in the report card, and
  // making one up puts a subject in a gradebook the teacher never asked for -- so a class
  // without it is refused, with the name said, exactly as before. An activity is a name and
  // an optional number of minutes, and the editor already creates one in every class from its
  // add row, so refusing to carry a block into a class for want of the word "Assembly" was
  // the app being strict about the cheaper of the two. Where no close name matches, this says
  // which activity is wanted and the action that writes creates it.
  //
  // The label needs no resolving. It belongs to nothing.
  const wants: { subjectId?: SubjectId; pulloutId?: PulloutId; label?: string } = {}
  let fromActivity: PulloutId | undefined
  if (wanted.subjectId !== undefined) {
    const name = gb.subjects[wanted.subjectId]?.name ?? ''
    const subjectId = subjectFor(gb, sectionId, name)
    if (subjectId === undefined) return missing({ kind: 'noSubject', name })
    wants.subjectId = subjectId
  }
  if (wanted.pulloutId !== undefined) {
    const name = gb.pullouts[wanted.pulloutId]?.name ?? ''
    const pullout = Object.values(gb.pullouts).find(
      (row) => row.sectionId === sectionId && sameName(row.name, name),
    )
    if (pullout === undefined) fromActivity = wanted.pulloutId
    else wants.pulloutId = pullout.id
  }
  if (wanted.label !== undefined) wants.label = wanted.label
  return found({
    topic: wants,
    ...(fromActivity === undefined ? {} : { fromActivity }),
  })
}

export function benchmarkGroup(gb: Gradebook, benchmark: Benchmark): Benchmark[] {
  return groupOf(gb.benchmarks, benchmark)
}

export function windowGroup(gb: Gradebook, window: BenchmarkWindow): BenchmarkWindow[] {
  return groupOf(gb.benchmarkWindows, window)
}

// The classes an assignment is in, as ids, so a form can start with them ticked.
export function classesOf(gb: Gradebook, assignment: Assignment): SectionId[] {
  return assignmentGroup(gb, assignment).map((a) => a.sectionId)
}

// How much marking is on one piece of work. Asked before every delete and every save that
// drops a class, to decide whether it is worth a question first.
export function scoresOn(gb: Gradebook, assignmentId: Assignment['id']): number {
  return Object.values(gb.scores).filter((s) => s.assignmentId === assignmentId).length
}

// How much of the marking on one assignment is a number.
//
// Beside scoresOn rather than replacing it, because the two are asked by different
// questions. Deleting takes every row with it, missing and excused included, so scoresOn is
// what it counts. Changing how the work is scored converts numbers and leaves missing and
// excused alone, so counting those in would tell a teacher that twelve scores are about to
// be converted when three of them are papers that never arrived.
export function scoredOn(gb: Gradebook, assignmentId: Assignment['id']): number {
  return Object.values(gb.scores).filter(
    (s) => s.assignmentId === assignmentId && s.status.kind === 'scored',
  ).length
}

// The marks a change of scoring would convert or discard, counted the way the change
// itself works: across every class the piece of work was set for.
//
// Asking scoredOn about the open copy alone was the count behind the warning, while
// setAssignmentClasses rescores every member of the group. A teacher who set one quiz for
// two classes, marked the second, then opened it from the first and switched it to done
// or not done saw no warning at all -- the class they were looking at had no marks -- and
// the other class's column was emptied. The warning beside this one about unticking a
// class already counts across the group; see scoresLostBy.
export function scoredAcrossCopies(gb: Gradebook, assignment: Assignment): number {
  return assignmentGroup(gb, assignment).reduce((n, member) => n + scoredOn(gb, member.id), 0)
}

export function resultsOnWindow(gb: Gradebook, windowId: BenchmarkWindow['id']): number {
  return Object.values(gb.benchmarkResults).filter((r) => r.windowId === windowId).length
}

export function resultsOnBenchmark(gb: Gradebook, benchmarkId: Benchmark['id']): number {
  const windows = Object.values(gb.benchmarkWindows).filter((w) => w.benchmarkId === benchmarkId)
  return Object.values(gb.benchmarkResults).filter((r) => windows.some((w) => w.id === r.windowId))
    .length
}

// What a save is about to erase, and where.
//
// Asked before the save rather than reported after it, because marking in a class the
// teacher is not looking at is not on the screen: nothing about its loss is visible, and
// that is what earns a question first. An empty list means there is nothing to ask about.
//
// records rather than scores, because the three panels that ask this lose different
// things -- an assignment its scores, a test and a session their results -- and the
// question is the same shape in all three.
export type ClassLoss = { sectionId: SectionId; className: string; records: number }

function lossesIn(
  gb: Gradebook,
  members: readonly { sectionId: SectionId }[],
  keeping: readonly SectionId[],
  countIn: (index: number) => number,
): ClassLoss[] {
  const losses: ClassLoss[] = []
  members.forEach((member, i) => {
    if (keeping.includes(member.sectionId)) return
    losses.push({
      sectionId: member.sectionId,
      className: gb.sections[member.sectionId]?.name ?? '',
      records: countIn(i),
    })
  })
  return losses
}

export function scoresLostBy(
  gb: Gradebook,
  assignment: Assignment,
  keeping: readonly SectionId[],
): ClassLoss[] {
  const members = assignmentGroup(gb, assignment)
  return lossesIn(gb, members, keeping, (i) => {
    const member = members[i]
    return member === undefined ? 0 : scoresOn(gb, member.id)
  })
}

export function resultsLostByBenchmark(
  gb: Gradebook,
  benchmark: Benchmark,
  keeping: readonly SectionId[],
): ClassLoss[] {
  const members = benchmarkGroup(gb, benchmark)
  return lossesIn(gb, members, keeping, (i) => {
    const member = members[i]
    return member === undefined ? 0 : resultsOnBenchmark(gb, member.id)
  })
}

// A session's class comes through its test, so its members have to be paired with one
// before they can be asked about at all.
export function resultsLostByWindow(
  gb: Gradebook,
  window: BenchmarkWindow,
  keeping: readonly SectionId[],
): ClassLoss[] {
  const members = windowGroup(gb, window)
    .map((w) => ({ window: w, sectionId: gb.benchmarks[w.benchmarkId]?.sectionId }))
    .filter(
      (m): m is { window: BenchmarkWindow; sectionId: SectionId } => m.sectionId !== undefined,
    )
  return lossesIn(gb, members, keeping, (i) => {
    const member = members[i]
    return member === undefined ? 0 : resultsOnWindow(gb, member.window.id)
  })
}

// Which classes hold a test, and which hold a session, for a form to start with them
// chosen. The session's classes come through its test.
export function classesOfBenchmark(gb: Gradebook, benchmark: Benchmark): SectionId[] {
  return benchmarkGroup(gb, benchmark).map((b) => b.sectionId)
}

export function classesOfWindow(gb: Gradebook, window: BenchmarkWindow): SectionId[] {
  return windowGroup(gb, window)
    .map((w) => gb.benchmarks[w.benchmarkId]?.sectionId)
    .filter((id): id is SectionId => id !== undefined)
}
