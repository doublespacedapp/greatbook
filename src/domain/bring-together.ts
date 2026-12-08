import { canonicalJson } from './canonical'

import { pruneLoneGroups } from './copies'
import { applyOrder } from './order'
import { type ParseIssue, parseGradebook } from './parse'
import {
  type EntityMapName,
  type Gradebook,
  ENTITY_MAPS,
  holdsMarkingIn,
  type Reference,
  REFERENCES,
  referencesFrom,
  referencesTo,
  removalKey,
  sourceKey,
} from './schema'

// Bringing two copies of one gradebook back into agreement.
//
// A teacher marks spelling on the laptop and math on the desktop and syncs neither in
// between. Both copies have moved on from the one they last agreed on, and until now that
// was a question: keep this one or use that one, with whichever they did not choose
// recoverable only by hand out of an earlier copy. Nothing was in dispute. Spelling and
// math are different cells, and a mark is its own row keyed by the child and the work, so
// two afternoons of marking cannot collide unless they are on the same cell.
//
// This works out the document the two copies add up to, and the differences that genuinely
// need the teacher. It is pure and it writes nothing: given the same three documents it
// gives the same answer, so every rule below can be read and tested without a network,
// without a clock, and without a gradebook being at risk while it is being tried.
//
// What it is not: this is not a CRDT and does not make the app collaborative. Two teachers
// marking at the same moment is not what it is for. Two computers belonging to one teacher,
// used at different times, is.
//
// The promise it has to keep, and every rule here is subordinate to it: no marking is ever
// removed to make two copies agree. Where honoring a removal would take marking with it,
// the marking wins and the removal is what gets asked about.
//
// Marking is wider than a score, and the promise is only worth what that word covers. It
// is every row that records what a child did or what happened -- a screening result, an
// incident, a call home, an answer in a column, a plan written for a meeting, the comments
// on a report card -- because none of those can be reconstructed once they are gone. What
// it is not is setup: the classes, the week, the columns themselves. holdsMarking in the
// schema is where each map answers this, once, against the compiler.

// The whole document is handled loosely typed and then validated on the way out, which is
// deliberate. A merge is a union of rows from two documents, and a union can break rules no
// row is individually wrong about, so the result cannot be assumed valid however carefully
// it is built -- and once it has to be validated anyway, parseGradebook handing back a
// typed document is the honest place for the type to come from.
type Row = Record<string, unknown>
type Rows = Record<string, Row>
type Doc = Record<string, unknown>

// Which copy a row or an answer came from, in the words the interface uses.
export type Side = 'here' | 'there'

export type Cell = { readonly map: EntityMapName; readonly id: string }

// Why one difference could not be settled without asking.
//
// A reason has to be added here before it can be raised, and the sentence for it is written
// beside these, the way unavailableSaid does it for work that cannot be shared: adding a
// reason then fails to compile until somebody has said what it means to a teacher.
export type WhyItMustBeAsked =
  // Changed on both computers, differently. The ordinary one, and for a score it is the
  // only way two copies can disagree at all.
  | { kind: 'changedOnBoth'; map: EntityMapName; id: string }
  | { kind: 'changedHereRemovedThere'; map: EntityMapName; id: string }
  | { kind: 'removedHereChangedThere'; map: EntityMapName; id: string }
  // Both computers put things in a different order. One question for the whole list, never
  // one per row, or reordering a roster on two computers would be twenty-five questions
  // about a single action.
  | { kind: 'theOrderOf'; map: EntityMapName; within: string | undefined }
  // Removed on one computer, and something kept on the other leans on it. Honoring the
  // removal would take that with it; refusing it keeps something the teacher meant to be
  // rid of. The rows that lean on it come along so the question can say what is at stake.
  | { kind: 'removedButLeanedOn'; map: EntityMapName; id: string; by: readonly Cell[] }
  // The same thing made separately on both computers, where the document may hold only
  // one of them.
  | { kind: 'madeOnBothComputers'; map: EntityMapName; here: string; there: string }
  // One of the few values the gradebook keeps about itself rather than in a row.
  | { kind: 'aThingAboutTheGradebook'; field: 'name' | 'schoolYear' | 'teachingShape' }
  // Two rows that are each perfectly good and cannot both stand as they are: a mark at a
  // level the scale no longer has, a child standard whose parent has moved to another
  // subject, a sitting scored above the ceiling the test was given. Each came from a
  // different computer, and neither is wrong on its own -- the pair is.
  //
  // Its own reason rather than one more "changed on both", because it is a different
  // sentence to a teacher and because the rows it names are settled together: whichever
  // side is taken, the whole set comes from there, which is safe precisely because that
  // side's own gradebook opened.
  | { kind: 'doNotAgreeWithEachOther'; map: EntityMapName; id: string; with: readonly Cell[] }

export type Question = {
  // Made from the reason, the map and the id and from nothing else.
  //
  // That is what lets an answer outlive the question it was given to. The notice does not
  // stop the teacher marking while they decide, so by the time they press a button the
  // document has moved on and the merge is run again -- and an answer has to find its
  // question in that new run. A question whose row they settled by hand in the meantime is
  // simply gone, which is the right outcome: they answered it themselves.
  readonly key: string
  // Every row this one question governs, which is more than one for an order, and for a
  // removal is the removed row together with everything removed alongside it.
  readonly cells: readonly Cell[]
  // Which ways this one can be settled, which is usually both.
  //
  // It is one way only where the other would erase marking: a child removed on one computer
  // with marks entered for her on this one can be kept, but accepting the removal would
  // take those marks with her, and there is nothing a teacher gains from a button that does
  // that. The interface shows what is here rather than deciding for itself which buttons
  // are safe, and an answer that is not in this list is not honored.
  readonly answers: readonly Side[]
  readonly because: WhyItMustBeAsked
}

// Why two copies cannot be brought together at all, in which case the teacher is asked to
// choose between them whole, exactly as they were before any of this existed.
export type WhyNot =
  // Not two copies of one gradebook. Never something to combine: one of them is a year of
  // work that has nothing to do with the other.
  | { kind: 'differentGradebooks' }
  // The two add up to a document that would not open. The backstop, and the reason the
  // whole thing is safe to attempt: whatever this cannot work out, it refuses to guess at.
  | { kind: 'wouldNotOpen'; issues: readonly ParseIssue[] }

export type BroughtTogether =
  | { kind: 'together'; gradebook: Gradebook }
  | { kind: 'needsTheTeacher'; questions: readonly Question[] }
  | { kind: 'cannotBeDone'; why: WhyNot }

export function questionKey(because: WhyItMustBeAsked): string {
  switch (because.kind) {
    case 'changedOnBoth':
    case 'changedHereRemovedThere':
    case 'removedHereChangedThere':
    case 'removedButLeanedOn':
    case 'doNotAgreeWithEachOther':
      return `${because.kind}:${because.map}:${because.id}`
    case 'theOrderOf':
      return `theOrderOf:${because.map}:${because.within ?? ''}`
    case 'madeOnBothComputers':
      return `madeOnBothComputers:${because.map}:${because.here}:${because.there}`
    case 'aThingAboutTheGradebook':
      return `aThingAboutTheGradebook:${because.field}`
    default: {
      const never: never = because
      throw new Error(`Unhandled reason ${String(never)}`)
    }
  }
}

// Which lists carry an order of their own, and what each order is an order within.
//
// Whether a teacher sets it by hand is the part that matters, and it decides whether a
// difference here is worth a question at all. A roster, and the lists under a class that
// can be dragged, are things a teacher arranged and would want a say in. The rest only ever
// got a number from the order they happened to be added in -- and work, which is the one
// that would be asked about most often, does not even read it except as a last tiebreaker
// after the due date. Asking about those would be asking a teacher about something they
// cannot see and never chose, so those take this computer's order and say nothing.
// Exported only so a test can walk it. A list dropped from the table stops being ordered
// at all, silently, and the only way to notice is to try every entry in it.
export type OrderedList = {
  readonly map: EntityMapName
  // The field naming what the order is within, or undefined for one order over the whole
  // gradebook.
  readonly within: string | undefined
  readonly teacherArrangesIt: boolean
}

export const ORDERED_LISTS: readonly OrderedList[] = [
  { map: 'enrollments', within: 'sectionId', teacherArrangesIt: true },
  { map: 'subjects', within: 'sectionId', teacherArrangesIt: true },
  // Within the subject, not the class, because that is the list a teacher drags: the
  // standards panel reorders one subject's tree at a time. Scoped by the class instead --
  // which is where the number is assigned and read from -- reordering math on one computer
  // and reading on the other looked like one disagreement about one list, and answering it
  // threw the other subject's arrangement away with nothing said.
  { map: 'standards', within: 'subjectId', teacherArrangesIt: true },
  { map: 'categories', within: 'sectionId', teacherArrangesIt: true },
  { map: 'behaviors', within: 'sectionId', teacherArrangesIt: true },
  { map: 'antecedents', within: 'sectionId', teacherArrangesIt: true },
  { map: 'consequences', within: 'sectionId', teacherArrangesIt: true },
  { map: 'contactMethods', within: 'sectionId', teacherArrangesIt: true },
  // What a student leaves the room for, which the class keeps in the order the teacher
  // dragged it into, like its behaviors and its ways of getting in touch.
  { map: 'pullouts', within: 'sectionId', teacherArrangesIt: true },
  { map: 'adults', within: 'sectionId', teacherArrangesIt: true },
  // What a class files those columns under, dragged in the band above them.
  { map: 'listCategories', within: 'sectionId', teacherArrangesIt: true },
  // A class's own columns, dragged in Setup beside its behaviors and its ways of getting in
  // touch.
  { map: 'lists', within: 'sectionId', teacherArrangesIt: true },
  // Within the column rather than the class, for the reason standards are within the
  // subject: the list a teacher drags is one column's choices at a time. Scoped by the
  // class, reordering one column's groups here and reading on the other computer would look
  // like a single disagreement about a single list, and answering it would throw the other
  // columns' choices about with nothing said.
  { map: 'listOptions', within: 'listId', teacherArrangesIt: true },
  { map: 'sections', within: undefined, teacherArrangesIt: false },
  { map: 'terms', within: 'sectionId', teacherArrangesIt: false },
  // Arranged by the teacher now, and within the class: the grid draws its columns in this
  // order and a grip on each header moves them. It was neither -- a running count over the
  // whole gradebook that only ever broke a tie between two pieces of work due on the same
  // day -- so a disagreement about it was not worth carrying across. It is now, because
  // what it holds is a decision somebody made.
  { map: 'assignments', within: 'sectionId', teacherArrangesIt: true },
  // Arranged by the teacher, and within the class, for the reason assignments are: the
  // Benchmarks tab lists them in this order and a grip on each one moves it.
  { map: 'benchmarks', within: 'sectionId', teacherArrangesIt: true },
  { map: 'benchmarkWindows', within: 'benchmarkId', teacherArrangesIt: false },
  { map: 'reports', within: 'sectionId', teacherArrangesIt: false },
]

// The same thing, made separately on each computer.
//
// Two computers that each import Common Core produce two frameworks and every standard
// twice, because each import mints its own ids -- so the standards tree doubles, and a
// teacher's way back is deleting several hundred rows by hand. A behavior or a contact
// method a teacher adds by name on both computers arrives twice for the same reason.
//
// None of that is a disagreement, so none of it is a question. What it needs is the app's
// own answer to "is this the same thing", and the app already has one in three places:
// a standards import matches by its external id or by the code within the subject, and
// findOrCreateAntecedent and its siblings match by name within the class. This is those
// rules, read from the other end.
//
// Only ever applied to rows the ancestor does not have, and only where both computers
// added one. A row that existed before is not a duplicate of anything, and two rows a
// teacher deliberately keeps apart on one computer are none of this rule's business.
type SameThing = {
  readonly map: EntityMapName
  // What makes two of them the same, or undefined for a row this cannot speak for.
  readonly keyOf: (row: Row) => string | undefined
}

// Deliberately stricter than the app's own name matching, which is loose about case,
// spaces, punctuation and the English plural so that one teacher's two classes can share a
// quiz. Being loose is right when a teacher is told what matched and can say no; here
// nobody is asked, so the cost of being wrong is two things silently becoming one. Near
// enough to identical is the only safe reading.
const theSameWordAs = (name: unknown): string | undefined =>
  typeof name === 'string' ? name.toLowerCase().replace(/[^a-z0-9]/g, '') : undefined

const within = (scope: unknown, word: string | undefined): string | undefined =>
  word === undefined || word === '' || typeof scope !== 'string' ? undefined : `${scope}:${word}`

// In the order they depend on each other. A standard is the same standard as another when
// it has the same code in the same subject, so the subjects have to have been brought
// together first -- otherwise each computer's copy of one subject keeps its own id and no
// two standards ever look alike.
const SAME_THING: readonly SameThing[] = [
  { map: 'subjects', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
  { map: 'categories', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
  { map: 'frameworks', keyOf: (r) => theSameWordAs(r['name']) },
  {
    map: 'standards',
    // By where it came from if it says, which is what a re-import matches on, and otherwise
    // by its code within the subject. Both are what to-standards.ts already does.
    //
    // A standard need not have a code. One without is known by its name, so that is its
    // key -- marked as a name, so that a standard called "RL" on one computer is never
    // folded into the standard whose code is RL on the other.
    keyOf: (r) => {
      const source = r['source'] as { externalId?: string } | undefined
      const external = theSameWordAs(source?.externalId)
      if (external !== undefined) return within(r['subjectId'], external)
      const code = theSameWordAs(r['code'])
      if (code !== undefined && code !== '') return within(r['subjectId'], code)
      const name = theSameWordAs(r['label'])
      return name === undefined || name === '' ? undefined : within(r['subjectId'], `named ${name}`)
    },
  },
  { map: 'behaviors', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
  { map: 'antecedents', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
  { map: 'consequences', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
  { map: 'contactMethods', keyOf: (r) => within(r['sectionId'], theSameWordAs(r['name'])) },
]

// What two rows are compared by.
//
// Two fields are left out, and both would otherwise manufacture disagreements.
//
// A row's own updatedAt moves whenever anything about it is touched, so two teachers typing
// the same 18 into the same cell on two computers would come out as a difference about that
// cell. It decides nothing either: canonical.ts already says timestamps order nothing here,
// not least because undo moves them backwards.
//
// sortOrder is left out because an order is settled for a whole list at once, below. Left
// in, dragging one child up a roster would read as a change to every row it passed.
const NOT_COMPARED = ['updatedAt', 'sortOrder']

// Whether two values are the same value, by the same reckoning canonicalJson uses: the
// order keys happen to sit in is not a difference, and a field that is absent is the same
// as one set to nothing, because that is what writing a document out does to it.
//
// An equality question answered by an equality, rather than by writing both sides out as
// text and comparing the text. The first version did the latter and it cost four hundred
// milliseconds on a full year's gradebook -- a hundred thousand small strings built and
// thrown away to answer a question that can stop at the first field that differs, and
// which for almost every row in a real merge differs nowhere at all.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b) return false
  if (a === null || b === null || typeof a !== 'object') return false

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((inner, i) => sameValue(inner, b[i]))
  }

  const mine = a as Row
  const yours = b as Row
  // Walked rather than gathered into a set of field names first, which is the difference
  // between allocating nothing and allocating a set per row, three times per row, for every
  // row in a gradebook. What it costs instead is saying "the fields that are set" twice.
  let minesFields = 0
  for (const field of Object.keys(mine)) {
    if (mine[field] === undefined) continue
    minesFields += 1
    if (!sameValue(mine[field], yours[field])) return false
  }
  let yoursFields = 0
  for (const field of Object.keys(yours)) if (yours[field] !== undefined) yoursFields += 1
  return minesFields === yoursFields
}

// The same, for two rows, leaving out the two fields a merge must not compare.
//
// A row's own updatedAt moves whenever anything about it is touched, so two teachers typing
// the same 18 into the same cell on two computers would come out as a difference about that
// cell. It decides nothing either: canonical.ts already says timestamps order nothing here,
// not least because undo moves them backwards.
//
// sortOrder is left out because an order is settled for a whole list at once, below. Left
// in, dragging one child up a roster would read as a change to every row it passed.
// Exported for one reason, and nothing else should be deciding anything with it: a second
// reckoning of what "the same values" means is only allowed to exist if it can be shown to
// agree with the app's first one, and showing that means comparing the two over every row
// of a real gradebook. See tests/domain/merge-cost.bench.test.ts.
export function sameRow(a: Row, b: Row): boolean {
  const counts = (row: Row): number => {
    let fields = 0
    for (const field of Object.keys(row))
      if (row[field] !== undefined && !NOT_COMPARED.includes(field)) fields += 1
    return fields
  }
  for (const field of Object.keys(a)) {
    if (a[field] === undefined || NOT_COMPARED.includes(field)) continue
    if (!sameValue(a[field], b[field])) return false
  }
  return counts(a) === counts(b)
}

const rowsOf = (doc: Doc, map: EntityMapName): Rows => (doc[map] ?? {}) as Rows

// A row without its own id, for comparing two rows that are the same thing made twice: the
// ids differ by definition, and everything a teacher did is in the rest of it.
function withoutTheId(row: Row): Row {
  return Object.fromEntries(Object.entries(row).filter(([field]) => field !== 'id'))
}

// Taking rows out, by building the map afresh without them.
function without(doc: Doc, map: EntityMapName, ids: readonly string[]): void {
  doc[map] = Object.fromEntries(
    Object.entries(rowsOf(doc, map)).filter(([id]) => !ids.includes(id)),
  )
}

// Whether a copy carries a note saying it took this row out.
//
// Read off the plain document rather than through wasRemoved, because everything in this
// file works on documents that have not been through the parser: a merge runs over what
// two computers actually hold, including a copy read back through the migrations to work
// out what they last agreed on. A document with no removals map at all -- one written
// before version 20 -- answers false for every row, which is the truthful answer: it
// recorded nothing, so it can corroborate nothing.
function noteIn(doc: Doc, map: EntityMapName, id: string): boolean {
  const notes = doc['removals']
  if (typeof notes !== 'object' || notes === null) return false
  return removalKey(map, id) in (notes as Record<string, unknown>)
}

type Settled = {
  // The row to keep, or undefined where the merge honors a removal.
  readonly row: Row | undefined
  readonly cameFrom: Side | undefined
  readonly question: WhyItMustBeAsked | undefined
}

// The one difference between two copies of one row, worked out from what they last agreed
// on. Every case is here and this is the whole of the rule; everything else in this file is
// about what a row points at or which order it sits in.
function settleOneRow(
  map: EntityMapName,
  id: string,
  inBase: Row | undefined,
  here: Row | undefined,
  there: Row | undefined,
  // Whether each copy is on record as having taken this row out, for the one decision
  // below that is otherwise made from absence alone.
  //
  // Absence against the ancestor is only a removal if the ancestor is really what the two
  // last agreed on. It is not, in more cases than it looks: a teacher restores an earlier
  // copy and nothing clears the record, a sync client rolls a file back to a conflict
  // copy, a Drive revision is put back by hand. Then a row the other side still holds and
  // has not touched is read as one this side deleted, and honoring that takes marking
  // nobody ever asked to remove -- silently, because an honored removal raises nothing.
  //
  // So for marking, absence is not enough: the document says which rows were deliberately
  // taken out, and without a note the absence is unexplained and becomes a question. The
  // promise this file opens with is that the marking wins and the removal is what gets
  // asked about, and this is the one site that was deciding without consulting the only
  // evidence there is.
  saidSoHere: boolean,
  saidSoThere: boolean,
): Settled {
  const kept = (row: Row | undefined, cameFrom: Side | undefined): Settled => ({
    row,
    cameFrom,
    question: undefined,
  })
  const ask = (because: WhyItMustBeAsked): Settled => ({
    // Held at this computer's row while the question stands, so that the rules after this
    // one have a document to look at. Nothing is applied until every question is answered,
    // so this is never what a teacher ends up with.
    row: here ?? there,
    cameFrom: here === undefined ? 'there' : 'here',
    question: because,
  })

  // Neither side has it. Reachable because the maps are walked over the union of all three.
  if (here === undefined && there === undefined) return kept(undefined, undefined)

  // No ancestor, so nobody removed anything: one or both added it.
  if (inBase === undefined) {
    if (here === undefined) return kept(there, 'there')
    if (there === undefined) return kept(here, 'here')
    // The same id added on both computers. Only a row keyed by what it is about can manage
    // this -- a mark is keyed by the child and the work, a screener result by the child and
    // the sitting -- and it is exactly the case this whole feature exists for.
    if (sameRow(here, there)) return kept(here, 'here')
    return ask({ kind: 'changedOnBoth', map, id })
  }

  const changedHere = here === undefined || !sameRow(here, inBase)
  const changedThere = there === undefined || !sameRow(there, inBase)

  // Removed on both, or removed on one and untouched on the other: a removal nobody
  // contradicted, so it is honored.
  if (here === undefined && there === undefined) return kept(undefined, undefined)
  if (here === undefined && !changedThere)
    return saidSoHere
      ? kept(undefined, undefined)
      : ask({ kind: 'removedHereChangedThere', map, id })
  if (there === undefined && !changedHere)
    return saidSoThere
      ? kept(undefined, undefined)
      : ask({ kind: 'changedHereRemovedThere', map, id })

  if (here === undefined) return ask({ kind: 'removedHereChangedThere', map, id })
  if (there === undefined) return ask({ kind: 'changedHereRemovedThere', map, id })

  // One side moved on and the other did not, which is the case a teacher reaches by working
  // on two computers in turn and which used to stop them for no reason at all.
  if (!changedHere && !changedThere) return kept(here, 'here')
  if (!changedHere) return kept(there, 'there')
  if (!changedThere) return kept(here, 'here')
  // Changed on both, to the same thing. Not a disagreement: they agree, they simply took
  // two routes to it.
  if (sameRow(here, there)) return kept(here, 'here')
  return ask({ kind: 'changedOnBoth', map, id })
}

type Working = {
  // Replaced wholesale where two rows turned out to be one thing, rather than written
  // through: see pointedAtInstead.
  doc: Doc
  readonly questions: Question[]
  // Rows some removal already speaks for, whether or not it is still being asked about.
  //
  // Answered or not matters: keeping a child keeps her marks, so once that is settled her
  // marks are settled with it. Built only from the questions, a teacher who answered "keep
  // her" was then asked separately about each mark the other computer's removal had taken
  // with her -- a question about a row whose fate they had just decided.
  readonly spokenFor: Set<string>
  // Where each kept row came from, for the few rules that need to know which copy is the
  // newcomer: keyed map:id.
  readonly cameFrom: Map<string, Side>
}

const bothWays: readonly Side[] = ['here', 'there']

// A row still pointing at something the merge removed, and what honoring that removal
// would do to this row in particular.
type Leaning = Cell & { readonly how: Reference['whenTheTargetGoes'] }

// The rule every rule below owes this one: a question is only ever raised where the two
// answers would reach different results.
//
// It is not tidiness. The only caller accepts nothing but a clean merge, so a question
// about something the two copies already agree on does not merely waste a teacher's
// attention -- it throws away the whole merge and puts the choose-one-copy notice back on
// the screen, which is the thing this file exists to retire. Each rule checks it the cheap
// way, at the point where it knows what the two answers are: the row rule by comparing the
// two rows, the order rule by comparing the two orders, meta by comparing the two values.
// Computing both merges and diffing them would be the general answer and would cost a
// second merge per question.
function raise(
  working: Working,
  because: WhyItMustBeAsked,
  cells: readonly Cell[] = cellsOf(because),
  answers: readonly Side[] = bothWays,
): void {
  working.questions.push({ key: questionKey(because), cells, answers, because })
}

function answerFor(
  answers: ReadonlyMap<string, Side> | undefined,
  because: WhyItMustBeAsked,
): Side | undefined {
  return answers?.get(questionKey(because))
}

function everyRow(
  base: Doc,
  here: Doc,
  there: Doc,
  answers: ReadonlyMap<string, Side> | undefined,
) {
  const doc: Doc = {}
  const questions: Question[] = []
  const cameFrom = new Map<string, Side>()

  for (const map of ENTITY_MAPS) {
    const inBase = rowsOf(base, map)
    const ours = rowsOf(here, map)
    const theirs = rowsOf(there, map)
    const settled: Rows = {}

    for (const id of new Set([
      ...Object.keys(inBase),
      ...Object.keys(ours),
      ...Object.keys(theirs),
    ])) {
      // Only marking is held to the note. Everything else keeps the old reading, where
      // absence against the ancestor is a removal: a subject, a category or a scale going
      // missing costs a setting a teacher can put back in a press, and asking about every
      // one of them would bury the questions that matter. What cannot be put back is a
      // mark, so that is what the evidence is required for -- the same line holdsMarking
      // draws for every other rule in this file.
      const needsANote = holdsMarkingIn(map)
      const outcome = settleOneRow(
        map,
        id,
        inBase[id],
        ours[id],
        theirs[id],
        !needsANote || noteIn(here, map, id),
        !needsANote || noteIn(there, map, id),
      )
      const because = outcome.question

      if (because !== undefined) {
        const answered = answerFor(answers, because)
        if (answered === undefined) {
          questions.push({
            key: questionKey(because),
            cells: cellsOf(because),
            answers: bothWays,
            because,
          })
        } else {
          // Answered, so this is no longer a question. "There" on a removal accepts it,
          // which is the one answer that takes a row out rather than choosing between two.
          const chosen = answered === 'here' ? ours[id] : theirs[id]
          if (chosen !== undefined) {
            settled[id] = chosen
            cameFrom.set(`${map}:${id}`, answered)
          }
          continue
        }
      }

      if (outcome.row !== undefined) {
        settled[id] = outcome.row
        if (outcome.cameFrom !== undefined) cameFrom.set(`${map}:${id}`, outcome.cameFrom)
      }
    }

    doc[map] = settled
  }

  return { doc, questions, cameFrom }
}

// The order of one list, as the ids that all three copies have, in the order they sit in.
//
// Only the ids all three share, which is the whole of the correction this rule needed.
// Comparing every surviving id would call adding a child on the laptop and another on the
// desktop a disagreement about the roster -- two appends, no reordering, and a question
// about something neither computer did.
function sharedOrder(rows: Rows, shared: readonly string[]): string {
  return shared
    .filter((id) => Object.hasOwn(rows, id))
    .sort((a, b) => Number(rows[a]?.['sortOrder'] ?? 0) - Number(rows[b]?.['sortOrder'] ?? 0))
    .join(' ')
}

function scopesOf(list: OrderedList, rows: Rows): readonly (string | undefined)[] {
  if (list.within === undefined) return [undefined]
  return [...new Set(Object.values(rows).map((row) => String(row[list.within ?? ''])))]
}

function inScope(list: OrderedList, rows: Rows, scope: string | undefined): string[] {
  return Object.keys(rows).filter(
    (id) => scope === undefined || String(rows[id]?.[list.within ?? '']) === scope,
  )
}

// The rows one order question is about, in the order a given copy has them.
//
// Not on the question itself, because the rule has no use for them: it settles a whole
// scope at once and names it by the map and what it is within. The interface does have a
// use, and it is not a small one -- a teacher asked which of two orders to keep has to be
// shown the two orders, and without this the panel offered that choice with nothing under
// it at all. Which field a scope is within is written down in ORDERED_LISTS and nowhere
// else, which is why this is here rather than being worked out again in the interface.
export function theRowsInThatOrder(
  because: Extract<WhyItMustBeAsked, { kind: 'theOrderOf' }>,
  gradebook: Gradebook,
): readonly Cell[] {
  const list = ORDERED_LISTS.find((one) => one.map === because.map)
  if (list === undefined) return []
  const rows = rowsOf(gradebook, because.map)
  return inScope(list, rows, because.within)
    .sort((a, b) => Number(rows[a]?.['sortOrder'] ?? 0) - Number(rows[b]?.['sortOrder'] ?? 0))
    .map((id) => ({ map: because.map, id }))
}

function everyOrder(
  working: Working,
  base: Doc,
  here: Doc,
  there: Doc,
  answers: ReadonlyMap<string, Side> | undefined,
): void {
  for (const list of ORDERED_LISTS) {
    const inBase = rowsOf(base, list.map)
    const ours = rowsOf(here, list.map)
    const theirs = rowsOf(there, list.map)
    const settled = rowsOf(working.doc, list.map)

    for (const scope of scopesOf(list, inBase)) {
      const shared = inScope(list, inBase, scope).filter(
        (id) => Object.hasOwn(ours, id) && Object.hasOwn(theirs, id),
      )
      if (shared.length < 2) continue

      const wasAgreed = sharedOrder(inBase, shared)
      const orderHere = sharedOrder(ours, shared)
      const orderThere = sharedOrder(theirs, shared)
      const movedHere = orderHere !== wasAgreed
      const movedThere = orderThere !== wasAgreed
      if (!movedHere && !movedThere) continue

      // Both moved, to the same order. Two computers arranging a roster the same way is
      // agreement, not a disagreement, and asking about it was the most expensive mistake
      // in this file: the only caller takes nothing but a clean merge, so one pointless
      // question threw away an entire afternoon's marking and put the whole-document
      // choice back on the screen. See the rule above every raise site.
      if (movedHere && movedThere && orderHere === orderThere) continue

      let takeFrom: Side = movedHere ? 'here' : 'there'
      if (movedHere && movedThere) {
        const because: WhyItMustBeAsked = {
          kind: 'theOrderOf',
          map: list.map,
          within: scope,
        }
        const answered = answerFor(answers, because)
        if (answered === undefined) {
          if (list.teacherArrangesIt) raise(working, because)
          takeFrom = 'here'
        } else {
          takeFrom = answered
        }
      }

      // The winning copy's own order, over the rows that are still there. Rows the other
      // copy added keep the numbers they came with, which puts them after the ones being
      // renumbered, because a new row is given a number past the end of the list.
      const winner = takeFrom === 'here' ? ours : theirs
      const wanted = inScope(list, winner, scope)
        .filter((id) => Object.hasOwn(settled, id))
        .sort(
          (a, b) => Number(winner[a]?.['sortOrder'] ?? 0) - Number(winner[b]?.['sortOrder'] ?? 0),
        )
      for (const id of wanted) settled[id] = { ...settled[id] }
      applyOrder(settled as Record<string, { sortOrder: number }>, wanted)
    }
  }
}

// Two rows appended to one list on two computers, each with the number after the last.
//
// A new row is given max+1 (see nextSortOrder), so a child added to a roster on each
// computer arrives twice carrying the same number. Nothing is invalid about that -- the
// schema asks only for a non-negative integer -- and the list still draws, in whatever
// order the keys happen to sit in. Which is the problem: that order is not the same on the
// two computers, so the roster reads one way on the laptop and another on the desktop, and
// dragging it on one of them is the only thing that ever settles it.
//
// Renumbered only where two rows in one scope hold the same number, so an arrangement
// nobody disturbed is left exactly as it was. A tie is broken by id, which is arbitrary and
// is the same arbitrary on both computers: each one brings the copies together on its own,
// and two that reached different orders from the same two copies would disagree for good.
function noTwoInOnePlace(working: Working): void {
  for (const list of ORDERED_LISTS) {
    const rows = rowsOf(working.doc, list.map)
    const numberOf = (id: string): number => Number(rows[id]?.['sortOrder'] ?? 0)

    for (const scope of scopesOf(list, rows)) {
      const ids = inScope(list, rows, scope)
      if (new Set(ids.map(numberOf)).size === ids.length) continue

      const wanted = [...ids].sort((a, b) => numberOf(a) - numberOf(b) || (a < b ? -1 : 1))
      // Over copies, for the reason the pruning below gives: these rows are still the very
      // objects one of the two documents holds, and the store's are frozen.
      for (const id of wanted) rows[id] = { ...rows[id] }
      applyOrder(rows as Record<string, { sortOrder: number }>, wanted)
    }
  }
}

// The handful of things a gradebook says about itself.
//
// Never compared as if it were a row, because meta.updatedAt is written on every single
// change a teacher makes, so any two copies that have both been touched differ here and
// comparing it would make every merge look like a disagreement.
function theGradebookItself(
  working: Working,
  base: Doc,
  here: Doc,
  there: Doc,
  answers: ReadonlyMap<string, Side> | undefined,
): void {
  const ours = here['meta'] as Row
  const theirs = there['meta'] as Row
  const wasAgreed = base['meta'] as Row

  // Asked once per value and no more. It can raise a question, so calling it twice for one
  // field would put the same question on the screen twice -- which is exactly what naming
  // the gradebook on both computers used to do.
  const pick = (field: 'name' | 'schoolYear' | 'teachingShape', mine: Doc, yours: Doc): unknown => {
    const a = field === 'name' ? ours['name'] : mine[field]
    const b = field === 'name' ? theirs['name'] : yours[field]
    const wasIt = field === 'name' ? wasAgreed['name'] : base[field]
    if (canonicalJson(a) === canonicalJson(b)) return a
    if (canonicalJson(a) === canonicalJson(wasIt)) return b
    if (canonicalJson(b) === canonicalJson(wasIt)) return a
    const because: WhyItMustBeAsked = { kind: 'aThingAboutTheGradebook', field }
    const answered = answerFor(answers, because)
    if (answered === undefined) {
      raise(working, because)
      return a
    }
    return answered === 'here' ? a : b
  }

  working.doc['schoolYear'] = pick('schoolYear', here, there)
  working.doc['teachingShape'] = pick('teachingShape', here, there)
  working.doc['schemaVersion'] = here['schemaVersion']

  const later = (a: unknown, b: unknown): unknown => {
    if (typeof a !== 'string') return b
    if (typeof b !== 'string') return a
    return Date.parse(a) >= Date.parse(b) ? a : b
  }

  // Both computers' notes about what was taken out, together.
  //
  // A union and never a question. A note is a fact about something that happened on one
  // computer, not an opinion about the gradebook that the other one could hold differently:
  // if this computer removed a student and that one removed an assignment, both were
  // removed, and there is nothing for a teacher to settle. Losing one of the two would
  // only put the app back where it was before there were any, unable to tell that row's
  // absence from an addition somewhere else.
  //
  // Where the same row is noted on both, the later note wins. They say the same thing, so
  // this is only about which instant is kept, and the later one is the one that is still
  // true after the row was removed, put back and removed again.
  const noted: Record<string, unknown> = {}
  for (const side of [here['removals'], there['removals']]) {
    if (side === null || typeof side !== 'object') continue
    for (const [key, note] of Object.entries(side as Rows)) {
      const already = noted[key] as Row | undefined
      const mine = note['at']
      const theirsAt = already?.['at']
      if (already === undefined || later(mine, theirsAt) === mine) noted[key] = note
    }
  }
  working.doc['removals'] = noted

  const name = pick('name', here, there)
  const lastBackupAt = later(ours['lastBackupAt'], theirs['lastBackupAt'])

  working.doc['meta'] = {
    documentId: ours['documentId'],
    // Never moves: it says when the gradebook was started, and neither copy restarted it.
    createdAt: wasAgreed['createdAt'] ?? ours['createdAt'],
    ...(name === undefined ? {} : { name }),
    // Not merged, because it is not a difference anybody made. The later of the two so it
    // never moves backwards against either copy; what it must not be is a tiebreaker, for
    // the reason canonical.ts gives -- it orders nothing and is only ever printed.
    updatedAt: later(ours['updatedAt'], theirs['updatedAt']),
    // A backup is only ever news about one copy, so the later of the two is right and
    // there is nothing here to disagree about.
    ...(lastBackupAt === undefined ? {} : { lastBackupAt }),
  }
}

// Rewrite declared references only. Notes and names can contain the same text as an ID.
function pointedAtInstead(doc: Doc, map: EntityMapName, from: string, to: string): void {
  for (const reference of referencesTo(map)) {
    const rows = rowsOf(doc, reference.from)
    for (const [id, row] of Object.entries(rows)) {
      if (reference.idsIn(row).includes(from)) rows[id] = reference.replace(row, from, to) as Row
    }
  }
}

// Two of one thing, made separately on each computer, settled without asking.
//
// See SameThing for why this is not a question. Kept in the order the table gives, because
// one of these rules depends on the last having run.
function everyThingMadeTwice(working: Working, base: Doc, here: Doc, there: Doc): void {
  for (const sameThing of SAME_THING) {
    const wasThere = rowsOf(base, sameThing.map)
    const ours = rowsOf(here, sameThing.map)
    const theirs = rowsOf(there, sameThing.map)
    const matched = new Set<string>()

    // Until a pass matches nothing. A row can point at another row of the same map -- a
    // standard at its parent -- and it only compares equal once that one has been matched
    // and the pointer rewritten. A child listed before its parent would otherwise survive
    // as a second copy, so the order rows happen to be in must not decide it.
    let matchedThisPass: boolean
    do {
      matchedThisPass = false
      const firstOfItsKind = new Map<string, string[]>()
      const rows = rowsOf(working.doc, sameThing.map)

      // This computer's rows first, so that where two became one it is the newcomer that
      // gives up its id and everything here goes on pointing where it already pointed.
      for (const id of Object.keys(rows).sort(theOnesFromHereFirst(working, sameThing.map))) {
        // Already the one kept for a pair, so it cannot be kept for another.
        if (matched.has(id)) continue
        const row = rowsOf(working.doc, sameThing.map)[id]
        // A row the two copies already agreed on is not a duplicate of anything, whatever it
        // is called: a teacher who deliberately keeps two classes' vocabularies apart has
        // rows that look alike and are not.
        if (row === undefined || Object.hasOwn(wasThere, id)) continue
        const key = sameThing.keyOf(row)
        if (key === undefined) continue

        // Identity is only a candidate match. Rows made on the same computer, or
        // independently configured with different values, must both survive.
        const meaningful = (value: Row): Row =>
          Object.fromEntries(
            Object.entries(value).filter(
              ([field]) => !['id', 'createdAt', 'importedAt'].includes(field),
            ),
          )
        const candidates = firstOfItsKind.get(key) ?? []
        const kept = candidates.find((other) => {
          // Each addition can match at most one opposite-side addition.
          if (matched.has(other)) return false
          const opposite =
            (Object.hasOwn(ours, id) &&
              !Object.hasOwn(theirs, id) &&
              Object.hasOwn(theirs, other) &&
              !Object.hasOwn(ours, other)) ||
            (Object.hasOwn(theirs, id) &&
              !Object.hasOwn(ours, id) &&
              Object.hasOwn(ours, other) &&
              !Object.hasOwn(theirs, other))
          const previous = rowsOf(working.doc, sameThing.map)[other]
          return (
            opposite && previous !== undefined && sameRow(meaningful(row), meaningful(previous))
          )
        })
        if (kept === undefined) {
          firstOfItsKind.set(key, [...candidates, id])
          continue
        }
        matched.add(kept)
        matchedThisPass = true
        without(working.doc, sameThing.map, [id])
        pointedAtInstead(working.doc, sameThing.map, id, kept)
      }
    } while (matchedThisPass)
  }
}

// Two rules about pairs, settled rather than asked.
//
// Both are cases where the document may hold only one of two rows, and in both the obvious
// answer -- ask, and let one answer drop a row -- would destroy marking. That is refused
// outright. See the promise at the top of this file.
function everyPair(working: Working): void {
  // One child enrolled in one class twice, which two computers can do separately. Keeping
  // this computer's enrollment and dropping the other is safe and needs no question at all:
  // nothing in the app refers to an enrollment by its id, so the dropped row leaves nothing
  // pointing at it, and the two rows say the same child is in the same class by definition.
  // What goes with it is a position in the roster and a status, which the order rule and an
  // ordinary one-sided edit would have settled anyway.
  const enrollments = rowsOf(working.doc, 'enrollments')
  const seenPair = new Map<string, string>()
  const twiceEnrolled: string[] = []
  for (const id of Object.keys(enrollments).sort(theOnesFromHereFirst(working, 'enrollments'))) {
    const row = enrollments[id]
    if (row === undefined) continue
    const pair = `${String(row['sectionId'])}:${String(row['studentId'])}`
    if (seenPair.has(pair)) twiceEnrolled.push(id)
    else seenPair.set(pair, id)
  }
  without(working.doc, 'enrollments', twiceEnrolled)

  // The same Google Classroom work imported on both computers. Both assignments are kept,
  // with every mark on both, and the newcomer's link back to Classroom is cleared instead.
  //
  // Asking would have been the obvious thing and would have been wrong: one of the two
  // answers has to drop an assignment, and dropping an assignment drops the marks on it.
  // The cost of this instead is that a later import will not recognize that one copy and
  // will make a third -- two rows a teacher can merge, which is the trade the schema
  // already makes for two spellings of one child's name, in as many words.
  const assignments = rowsOf(working.doc, 'assignments')
  const seenSource = new Map<string, string>()
  for (const id of Object.keys(assignments).sort(theOnesFromHereFirst(working, 'assignments'))) {
    const row = assignments[id]
    if (row?.['source'] === undefined) continue
    const key = `${String(row['sectionId'])} ${sourceKey(row['source'] as never)}`
    if (!seenSource.has(key)) {
      seenSource.set(key, id)
      continue
    }
    assignments[id] = Object.fromEntries(
      Object.entries(row).filter(([field]) => field !== 'source'),
    )
  }
}

// This computer's rows first, so that where one of a pair has to give way it is the one
// that arrived rather than the one already here.
function theOnesFromHereFirst(working: Working, map: EntityMapName) {
  return (a: string, b: string): number => {
    const rank = (id: string) => (working.cameFrom.get(`${map}:${id}`) === 'there' ? 1 : 0)
    return rank(a) - rank(b)
  }
}

// One report card for one child on one report, made on both computers.
//
// The only one of the three pair rules that is a question, because the schema does not
// refuse two of these and so nothing downstream would catch it -- the teacher would simply
// find the card twice -- and because a finalized card carries comments somebody wrote by
// hand, which is not the app's to throw away.
function cardsMadeTwice(working: Working, answers: ReadonlyMap<string, Side> | undefined): void {
  const cards = rowsOf(working.doc, 'reportCards')
  const seen = new Map<string, string>()
  const dropped: string[] = []
  for (const id of Object.keys(cards).sort(theOnesFromHereFirst(working, 'reportCards'))) {
    const row = cards[id]
    if (row === undefined) continue
    const pair = `${String(row['studentId'])}:${String(row['reportId'])}`
    const already = seen.get(pair)
    if (already === undefined) {
      seen.set(pair, id)
      continue
    }
    // Two cards for one child on one report, filled in the same way on both computers.
    // Nothing to choose between them, so one is kept without asking -- the rule above
    // every raise site. Their ids differ by definition, so the comparison leaves the id
    // out; everything a teacher wrote is in the rest of the row.
    const standing = cards[already]
    if (standing !== undefined && sameRow(withoutTheId(standing), withoutTheId(row))) {
      dropped.push(id)
      continue
    }
    const because: WhyItMustBeAsked = {
      kind: 'madeOnBothComputers',
      map: 'reportCards',
      here: already,
      there: id,
    }
    const answered = answerFor(answers, because)
    // Unanswered, the one already here is what stands while the question is on screen.
    if (answered === 'there') dropped.push(already)
    else {
      dropped.push(id)
      if (answered === undefined) raise(working, because)
    }
  }
  without(working.doc, 'reportCards', dropped)
}

// Everything that was removed and is still being leaned on.
//
// A union of rows can break a reference no row is individually wrong about: they take a
// child off the roster while marks are entered for her here, and what comes out holds a
// score pointing at a student who is not there.
//
// It is not repaired silently and it is not dropped. Restoring her quietly would bring back
// somebody the teacher meant to be rid of; dropping the marks is the one thing this must
// never do. So it is a question -- and until it is answered the thing is put back, because
// of the two provisional answers that is the one that cannot lose a teacher's work. The
// question owns everything that went with her, so that keeping her brings her roster row
// back too: a student restored into no class is referentially perfect and invisible in every
// screen in the app, which is the worst of the three outcomes.
//
// Putting it back is also what lets the backstop mean what it says. The rules above hold an
// unanswered difference at this computer's copy so that the rules after them have a document
// to read, and a dangling reference left in that document would fail to parse and send the
// teacher the whole-document choice -- for a difference that had a perfectly good question
// waiting to be asked about it.
function everyThingLeanedOn(
  working: Working,
  base: Doc,
  here: Doc,
  there: Doc,
  answers: ReadonlyMap<string, Side> | undefined,
): void {
  // Putting a row back can leave a further reference dangling -- a restored enrollment
  // names a class, and that class may have gone the same way -- so this settles rather than
  // running once. The bound is the depth of the reference graph and the loop always shrinks
  // the set of missing rows, but it is written as a bound anyway: a rule that repairs a
  // document must not be the thing that hangs the app.
  for (let round = 0; round < 10; round += 1) {
    // Each row that is left leaning, together with what honoring the removal would do to
    // it. Recorded here rather than worked out later, because this is where the reference
    // that is actually dangling is in hand -- a row can point at one map through more than
    // one reference, and they do not all mean the same thing.
    const missing = new Map<string, Leaning[]>()

    for (const reference of REFERENCES) {
      const rows = rowsOf(working.doc, reference.from)
      const targets = rowsOf(working.doc, reference.to)
      for (const [id, row] of Object.entries(rows)) {
        for (const wanted of reference.idsIn(row)) {
          if (Object.hasOwn(targets, wanted)) continue
          // Only a row the merge removed can be put back by asking about it. Anything else
          // would be a reference that was already dangling in one of the two copies, and
          // both of them opened, so there is nothing here that this broke.
          if (!Object.hasOwn(rowsOf(base, reference.to), wanted)) continue
          const at = `${reference.to}:${wanted}`
          missing.set(at, [
            ...(missing.get(at) ?? []),
            { map: reference.from, id, how: reference.whenTheTargetGoes },
          ])
        }
      }
    }

    if (missing.size === 0) return

    for (const [at, leaningOn] of missing) {
      const cut = at.indexOf(':')
      const map = at.slice(0, cut) as EntityMapName
      const id = at.slice(cut + 1)
      const by = leaningOn.map((one) => ({ map: one.map, id: one.id }))
      for (const cell of by) working.spokenFor.add(`${cell.map}:${cell.id}`)
      const because: WhyItMustBeAsked = { kind: 'removedButLeanedOn', map, id, by }
      const wentWithIt = alsoRemovedWith(working, base, { map, id })

      // What accepting the removal would actually do to each row leaning on it, which is
      // not one thing: see WhenTheTargetGoes. Answering used to delete every one of them,
      // which is not what the app does and never was -- removing a standard untags work
      // and keeps it, and removing a behavior is refused outright while a record names it.
      const refuseTheRemoval = leaningOn.some((one) => one.how.kind === 'theRemovalIsRefused')
      const losesRows = leaningOn.filter((one) => one.how.kind === 'takesTheRowWithIt')
      // Offered only where accepting cannot lose marking. The rows it would take are the
      // ones that cannot exist without the target, and a mark is one of those.
      //
      // What counts as marking is declared once, against every map the schema has, rather
      // than named here: see holdsMarking. Written out here it was scores and benchmark
      // results only, which left out the behavior records and the parent conversations a
      // teacher had already lost once, and never gained the lesson plans and list answers
      // added since.
      //
      // At any depth, because a row taken takes what cannot exist without it in turn. A
      // session under a test removed there holds no marking itself, and the results in it
      // are nothing else. Looking one row down, accepting was offered, took the session,
      // found the results leaning on a session that was gone, put it back to keep them, and
      // went round again until the bound -- leaving a document that would not open, after
      // a question the teacher had answered.
      const wouldEraseMarking = marksGoWith(working.doc, losesRows)
      const answered = answerFor(answers, because)
      const canBeAccepted = !wouldEraseMarking && !refuseTheRemoval

      if (answered === 'there' && canBeAccepted) {
        for (const one of leaningOn) {
          if (one.how.kind !== 'theRowStays') continue
          const rows = rowsOf(working.doc, one.map)
          const row = rows[one.id]
          if (row !== undefined) rows[one.id] = one.how.without(row, id) as Row
        }
        for (const one of losesRows) without(working.doc, one.map, [one.id])
        continue
      }

      // Kept: the row comes back from whichever copy still has it, and so does everything
      // that was removed alongside it.
      for (const cell of wentWithIt) {
        const row =
          rowsOf(here, cell.map)[cell.id] ??
          rowsOf(there, cell.map)[cell.id] ??
          rowsOf(base, cell.map)[cell.id]
        if (row !== undefined) rowsOf(working.doc, cell.map)[cell.id] = row
      }

      // Refused outright means there is nothing to ask: the app would not have removed it
      // either while something named it, so keeping it is what doing both things on one
      // computer would have done, and a teacher is not asked to confirm the app's own rule.
      if (refuseTheRemoval) continue

      if (answered !== 'here')
        raise(working, because, wentWithIt, canBeAccepted ? bothWays : ['here'])
    }
  }
}

// Whether taking these rows out would take marking out, counting every row that cannot
// exist without one of them, and every row that cannot exist without those.
function marksGoWith(doc: Doc, taken: readonly Cell[]): boolean {
  const queue: Cell[] = [...taken]
  const seen = new Set<string>(taken.map((cell) => `${cell.map}:${cell.id}`))

  while (queue.length > 0) {
    const one = queue.shift()
    if (one === undefined) break
    if (holdsMarkingIn(one.map)) return true
    for (const reference of referencesTo(one.map)) {
      if (reference.whenTheTargetGoes.kind !== 'takesTheRowWithIt') continue
      for (const [id, row] of Object.entries(rowsOf(doc, reference.from))) {
        if (!reference.idsIn(row).includes(one.id)) continue
        const at = `${reference.from}:${id}`
        if (seen.has(at)) continue
        seen.add(at)
        queue.push({ map: reference.from, id })
      }
    }
  }

  return false
}

// The rows that went with a removal, so that keeping the thing keeps them too.
function alsoRemovedWith(working: Working, base: Doc, cell: Cell): readonly Cell[] {
  const found: Cell[] = [cell]
  const queue: Cell[] = [cell]
  const seen = new Set<string>([`${cell.map}:${cell.id}`])

  while (queue.length > 0) {
    const one = queue.shift()
    if (one === undefined) break
    for (const reference of referencesTo(one.map)) {
      const wasThere = rowsOf(base, reference.from)
      const isThere = rowsOf(working.doc, reference.from)
      for (const [id, row] of Object.entries(wasThere)) {
        if (Object.hasOwn(isThere, id)) continue
        if (!reference.idsIn(row).includes(one.id)) continue
        const at = `${reference.from}:${id}`
        if (seen.has(at)) continue
        seen.add(at)
        const next = { map: reference.from, id }
        found.push(next)
        queue.push(next)
      }
    }
  }

  return found
}

export function bringTogether(
  base: Gradebook,
  here: Gradebook,
  there: Gradebook,
  answers?: ReadonlyMap<string, Side>,
): BroughtTogether {
  // Two copies of one gradebook is the precondition for all of this, and the id exists to
  // make it checkable. Combining two unrelated years of work would destroy one of them.
  if (here.meta.documentId !== there.meta.documentId)
    return { kind: 'cannotBeDone', why: { kind: 'differentGradebooks' } }

  // Nothing is checked about the version, because there is nothing it could say. Both
  // copies are read through the migrations and validated before they reach this, and the
  // schema pins the version to one number, so two copies that got here are at the same
  // one -- the compiler says so, and a comparison would be a branch no test could enter.

  const asDoc = (gb: Gradebook): Doc => gb
  const baseDoc = asDoc(base)
  const hereDoc = asDoc(here)
  const thereDoc = asDoc(there)

  const settled = everyRow(baseDoc, hereDoc, thereDoc, answers)
  const working: Working = {
    doc: settled.doc,
    questions: settled.questions,
    cameFrom: settled.cameFrom,
    spokenFor: new Set<string>(),
  }

  everyOrder(working, baseDoc, hereDoc, thereDoc, answers)
  theGradebookItself(working, baseDoc, hereDoc, thereDoc, answers)
  everyThingMadeTwice(working, baseDoc, hereDoc, thereDoc)
  everyPair(working)
  cardsMadeTwice(working, answers)
  everyThingLeanedOn(working, baseDoc, hereDoc, thereDoc, answers)

  // A group of one is not a group, and removing one of two copies of a piece of work leaves
  // one behind.
  //
  // Over copies of the rows, because this is the one rule here that changes a row rather
  // than choosing between two, and every row in hand is still the very object one of the
  // two documents holds. Mutating one would reach back into the gradebook on screen -- and
  // the store's documents come from immer, which freezes them, so it would not even fail
  // quietly: bringing two copies together would throw the moment one of them happened to
  // have a copy group with a single member left in it.
  // Every map that can carry one. The three that hold work were here from the start; the
  // four the schedule added came later and were missed, so two copies brought together
  // could leave a holiday, a pull-out, a rotation or a block in a group of one -- which the
  // interface reads as kept in several classes when it is kept in one.
  for (const map of [
    'assignments',
    'benchmarks',
    'benchmarkWindows',
    'pullouts',
    'adults',
    'rotations',
    'dayPlans',
    'timeBlocks',
  ] as const) {
    const rows = Object.fromEntries(
      Object.entries(rowsOf(working.doc, map)).map(([id, row]) => [id, { ...row }]),
    )
    pruneLoneGroups(rows)
    working.doc[map] = rows
  }

  // Last of the rules that touch rows, because what it settles is a number over the rows
  // that are left: anything above that removes one would leave a gap behind it.
  noTwoInOnePlace(working)

  // The backstop, and the reason attempting any of this is safe. Whatever the rules above
  // did not anticipate, the answer is the question the teacher was always asked rather than
  // a document that saves and then cannot be opened.
  //
  // Checked before the questions are reported, so a teacher is never asked to settle
  // differences one at a time only to be handed the whole-document choice at the end of it.
  let candidate = parseGradebook(working.doc)
  if (candidate.isErr()) {
    // One try at asking about it instead.
    //
    // The rules above compare whole rows, so none of them can see a rule that spans two:
    // a mark is out of range for the kind of work it is on, a child standard no longer
    // agrees with its parent's subject, a sitting's top band is above the test's ceiling.
    // Every one of those is two rows that each came from a different computer and are each
    // perfectly good on their own, and the pair is what is wrong.
    //
    // Rather than declaring which rows constrain each other -- a second table beside the
    // references, hand-written, and certain to drift from the rules it claims to describe
    // -- the validator is asked. It already names the row it is unhappy about, and the
    // reference table already says what that row leans on, so between them they say which
    // rows cannot both stand as they are.
    //
    // What makes the answer safe is that each copy opened on its own. So taking a whole
    // set of rows from one side is a set that was valid somewhere, which is why both
    // answers to the question below can be relied on rather than hoped for.
    const pairs = pairsAtOddsIn(working, candidate.error.issues, here, there, answers)
    if (pairs.length > 0) candidate = parseGradebook(working.doc)
    if (candidate.isErr())
      return {
        kind: 'cannotBeDone',
        why: { kind: 'wouldNotOpen', issues: candidate.error.issues },
      }
  }

  const asked = onePerThing(working.questions, working.spokenFor)
  if (asked.length > 0) return { kind: 'needsTheTeacher', questions: asked }

  return { kind: 'together', gradebook: candidate.value }
}

// Which row a complaint is about, from the path the schema reports.
//
// The path is the map, then the row's id, then where on the row. It cannot be split on
// punctuation: a score's key contains a colon, and an id can contain dots -- a standard's
// ends in its code, so a document holds both "...-4.NBT" and "...-4.NBT.A.1". So it is
// resolved against the ids the document actually holds, longest first, which is exact.
function whatTheComplaintIsAbout(doc: Doc, path: string): Cell | undefined {
  const cut = path.indexOf('.')
  if (cut < 0) return undefined
  const map = path.slice(0, cut)
  if (!(ENTITY_MAPS as readonly string[]).includes(map)) return undefined
  const rest = path.slice(cut + 1)
  const id = Object.keys(rowsOf(doc, map as EntityMapName))
    .filter((rowId) => rest === rowId || rest.startsWith(`${rowId}.`))
    .sort((a, b) => b.length - a.length)[0]
  return id === undefined ? undefined : { map: map as EntityMapName, id }
}

// Two rows that cannot both stand as they are, and a question about the pair.
//
// The set is grown from the row the validator named, through what that row leans on, and
// stops at rows that came from the same copy: what is left is the smallest set that has to
// be taken from one side or the other. Taking it from one side is safe because that side's
// whole document opened.
//
// Provisionally settled at this computer's rows, like every other unanswered question, so
// that the document can be parsed again and the teacher is told what is being asked rather
// than handed the whole-document choice.
function pairsAtOddsIn(
  working: Working,
  issues: readonly ParseIssue[],
  here: Doc,
  there: Doc,
  answers: ReadonlyMap<string, Side> | undefined,
): readonly Cell[] {
  const settled: Cell[] = []

  for (const issue of issues) {
    const about = whatTheComplaintIsAbout(working.doc, issue.path)
    if (about === undefined) continue
    const at = `${about.map}:${about.id}`
    if (working.spokenFor.has(at)) continue

    // The rows this one leans on, and the rows those lean on. More than one hop because
    // the two halves of a pair are not always neighbors: a mark is out of range for its
    // scale, and a mark does not name a scale -- the work between them does. Bounded,
    // because following every reference to the end would gather half the gradebook and
    // offer a teacher a choice between two of those.
    const leansOn: Cell[] = [about]
    const seen = new Set([at])
    for (let hop = 0; hop < 3; hop += 1) {
      for (const cell of [...leansOn]) {
        const row = rowsOf(working.doc, cell.map)[cell.id]
        if (row === undefined) continue
        for (const reference of referencesFrom(cell.map))
          for (const id of reference.idsIn(row)) {
            const next = `${reference.to}:${id}`
            if (seen.has(next) || !Object.hasOwn(rowsOf(working.doc, reference.to), id)) continue
            seen.add(next)
            leansOn.push({ map: reference.to, id })
          }
      }
    }

    const cameFrom = (cell: Cell): Side | undefined =>
      working.cameFrom.get(`${cell.map}:${cell.id}`)

    // Narrowed to the row the complaint was about and the rows that came from the other
    // copy, which is what the disagreement is made of.
    //
    // The walk above reaches everything within a few references, which for a mark is its
    // child, its work, the class, the subject, the category and the scale. Settling a
    // question about a mark and a scale by taking all ten of those from one computer would
    // quietly undo anything else a teacher had done to any of them -- a subject renamed
    // here would go back, for a question about a scale.
    //
    // Which side a row came from is the right test rather than whether the two copies hold
    // it differently: a row changed on this computer alone differs between them and was
    // settled long before this, by the rule that takes the side that moved. What makes the
    // document invalid is only ever a row from here standing beside a row from there.
    const mine = cameFrom(about)
    const involved = leansOn.filter(
      (cell) =>
        (cell.map === about.map && cell.id === about.id) ||
        (cameFrom(cell) !== undefined && cameFrom(cell) !== mine),
    )

    // If nothing came from the other copy the pair is not a disagreement at all: it is rows
    // this computer produced, and nothing here improves on the whole-document choice.
    if (mine === undefined) continue
    if (!involved.some((cell) => cameFrom(cell) !== undefined && cameFrom(cell) !== mine)) continue

    // Taking the set from one computer means taking its version of every row in it, and a
    // row it does not have is a row that goes. Where that would take marking with it, the
    // answer is not offered -- the same promise the removal rule keeps.
    //
    // Asked of both copies, because both can be taken from. It was asked only of `there`,
    // while `here` is what an unanswered pair falls back to and what an answer of 'here'
    // takes -- so a mark the other computer had entered and this one never held was
    // deleted by the side the guard was not looking at. Silently, too: an answered
    // question raises nothing, so the merge reported that the two had been brought
    // together.
    const wouldErase = (side: Doc): boolean =>
      involved.some(
        (cell) => holdsMarkingIn(cell.map) && rowsOf(side, cell.map)[cell.id] === undefined,
      )
    const takingThereErases = wouldErase(there)
    const takingHereErases = wouldErase(here)

    // Neither copy can be taken without marking going with it, so this is not a pair to
    // mend. Left alone the document does not open and the merge says so, which is the
    // honest answer: a whole-document choice a teacher can see is worse than a merge, and
    // better than a mark deleted to make two copies agree.
    if (takingThereErases && takingHereErases) continue

    const because: WhyItMustBeAsked = {
      kind: 'doNotAgreeWithEachOther',
      map: about.map,
      id: about.id,
      with: involved.filter((cell) => cell.map !== about.map || cell.id !== about.id),
    }
    const answered = answerFor(answers, because)
    // Whichever copy can be taken without losing marking, when only one of them can. An
    // answer already on file is honored only within that: answers persist by key across
    // re-runs, so one recorded while this rule was one-sided must not be carried out now.
    const takeFrom: Side = takingHereErases
      ? 'there'
      : takingThereErases
        ? 'here'
        : answered === 'there'
          ? 'there'
          : 'here'
    const from = takeFrom === 'here' ? here : there

    for (const cell of involved) {
      const row = rowsOf(from, cell.map)[cell.id]
      const rows = rowsOf(working.doc, cell.map)
      if (row === undefined) without(working.doc, cell.map, [cell.id])
      else rows[cell.id] = row
      working.spokenFor.add(`${cell.map}:${cell.id}`)
    }
    settled.push(about)

    if (answered === undefined)
      raise(
        working,
        because,
        involved,
        takingThereErases ? ['here'] : takingHereErases ? ['there'] : bothWays,
      )
  }

  return settled
}

// One question per thing the teacher did, rather than one per row it touched.
//
// Taking a child off a roster removes her marks with her, so a mark that was also entered
// for her on this computer comes up twice: once as itself, changed here and removed there,
// and once as one of the reasons she cannot simply be removed. Two questions, one action,
// and the smaller of the two is unanswerable on its own -- settling it either way says
// nothing about whether she is on the roster.
//
// So a row that some other question already speaks for is not asked about again. Which
// question survives is not a matter of taste: the one that names the child is the one a
// teacher can actually answer.
//
// Found by looking at the page that shows these side by side rather than by any test. A
// unit test asserting two questions passes just as readily as one asserting one.
function onePerThing(
  questions: readonly Question[],
  spokenFor: ReadonlySet<string>,
): readonly Question[] {
  const asked = new Set<string>()
  const once: Question[] = []
  for (const question of questions) {
    // Asked once, whatever raised it. The repair above settles rather than running once,
    // and a row that is still being leaned on after a restore comes round again, so the
    // same question reached the teacher twice with the same two buttons.
    if (asked.has(question.key)) continue
    // The two kinds that own the rows they name are never suppressed by them: they are
    // what put those rows in the set in the first place.
    const ownsItsRows =
      question.because.kind === 'removedButLeanedOn' ||
      question.because.kind === 'doNotAgreeWithEachOther'
    if (ownsItsRows) {
      asked.add(question.key)
      once.push(question)
      continue
    }
    if (question.cells.some((cell) => spokenFor.has(`${cell.map}:${cell.id}`))) continue
    asked.add(question.key)
    once.push(question)
  }
  return once
}

function cellsOf(because: WhyItMustBeAsked): readonly Cell[] {
  switch (because.kind) {
    case 'changedOnBoth':
    case 'changedHereRemovedThere':
    case 'removedHereChangedThere':
    case 'removedButLeanedOn':
      return [{ map: because.map, id: because.id }]
    case 'doNotAgreeWithEachOther':
      return [{ map: because.map, id: because.id }, ...because.with]
    case 'madeOnBothComputers':
      return [
        { map: because.map, id: because.here },
        { map: because.map, id: because.there },
      ]
    case 'theOrderOf':
    case 'aThingAboutTheGradebook':
      return []
    default: {
      const never: never = because
      throw new Error(`Unhandled reason ${String(never)}`)
    }
  }
}
