import type { EntityMapName, Gradebook } from './gradebook'

// Which rows point at which other rows.
//
// This is knowledge the app already had and could not use. checkReferences enforces it,
// but as thirty-nine hand-written checks in one long function, so the only thing that can
// ask "what does this row point at" is that function, and the only answer it gives is a
// list of complaints about a finished document.
//
// Bringing two copies of a gradebook together needs the same knowledge the other way
// round. Two computers that both moved on produce a union of rows, and a union can break
// a reference no row is individually wrong about: they take a child off the roster while
// marks are entered for her here, and the result holds a score pointing at a student who
// is not there. Repairing that means walking the references, so the references have to be
// something a program can walk.
//
// Declared beside the schema rather than inside the merge, because it describes the
// document and not what any one reader wants from it.

// Whether a document holding a dangling reference of this kind is refused when it is
// opened, which is not the same question as whether the reference is real.
//
// Four of them are real and not refused: a subject, a standard, a category and a scale all
// name the class they belong to, and nothing checks that the class is still there. The
// schema's own notes say why it is shy of adding checks -- a rule here turns a gradebook
// that saved into one that cannot be opened, which is worse than a few stale rows -- and
// that trade is not being revisited here.
//
// But a merge must not make those either, because a subject whose class is gone is not a
// stale row a teacher can tidy: it is invisible, it shows up in nothing, and nothing in
// the app will ever mention it again. So the merge honors every reference below and this
// flag only tells its tests which ones parseGradebook will complain about.
export type ReferenceIsRefused = boolean

type RowOf<M extends EntityMapName> = Gradebook[M] extends Record<string, infer R> ? R : never

// What honoring a removal does to a row that leans on the removed one.
//
// Read off what the app's own delete actions do, because a teacher settling a difference
// between two copies must get the same outcome they would have got doing both things on one
// computer. The three are genuinely different and the difference is not cosmetic: a merge
// that treated them all as the first would delete a piece of work where removing a standard
// only untags it, and delete a behavior record that removeAntecedent expressly refuses to
// delete at all.
export type WhenTheTargetGoes<M extends EntityMapName> =
  // The row cannot exist without it, so it goes too -- what removeAssignment does to its
  // scores and removeReport does to its cards. The default, and the conservative reading:
  // it is the only one of the three that can lose a row, so a reference that says nothing
  // is treated as the one the merge is most careful about.
  | { kind: 'takesTheRowWithIt' }
  // The row stays, with the reference taken out of it: removeStandard strips the tag from
  // every assignment and benchmark, and removeSubject prunes the subject off a report card.
  // The writer says which, because only the field knows.
  | { kind: 'theRowStays'; without: (row: RowOf<M>, goneId: string) => RowOf<M> }
  // The app refuses to remove the target at all while anything is using it -- every one of
  // removeBehavior, removeAntecedent, removeConsequence and removeContactMethod returns
  // false rather than taking records with it, and removeCategory insists on a replacement
  // to move the work to. So the removal is the thing that gives way, and the target stays.
  | { kind: 'theRemovalIsRefused' }

type Declared<M extends EntityMapName> = {
  readonly from: M
  readonly to: EntityMapName
  // Where on the row the reference is, written exactly as checkReferences writes it in the
  // path of the complaint it raises about that reference -- so "source" rather than
  // "source.frameworkId", and "subjects" rather than "subjects[].subjectId".
  //
  // Deliberately the same string as the schema's own, because that is what lets a test
  // prove this entry and that check are talking about the same reference. Anything looser
  // and the table could drift from the rules it claims to describe without a single test
  // noticing, which for this table is the whole risk.
  readonly field: string
  readonly refused: ReferenceIsRefused
  readonly idsIn: (row: RowOf<M>) => readonly string[]
  readonly replace?: (row: RowOf<M>, from: string, to: string) => RowOf<M>
  // Left out where the row cannot exist without its target, which is most of them.
  readonly whenTheTargetGoes?: WhenTheTargetGoes<M>
}

// One entry per reference, each checked against the row type it reads.
export type Reference = {
  readonly from: EntityMapName
  readonly to: EntityMapName
  readonly field: string
  readonly refused: ReferenceIsRefused
  readonly idsIn: (row: unknown) => readonly string[]
  readonly replace: (row: unknown, from: string, to: string) => unknown
  readonly whenTheTargetGoes:
    | { kind: 'takesTheRowWithIt' }
    | { kind: 'theRowStays'; without: (row: unknown, goneId: string) => unknown }
    | { kind: 'theRemovalIsRefused' }
}

// The one cast in this file, and it is confined to this line.
//
// The table is declared a map at a time, so a reader can only ever be handed a row out of
// the map it was declared for; what the cast gives up is the compiler proving that at the
// call site, and what it buys is that every entry below is fully checked where it is
// written. An untyped path string ("gradingPolicy.letterScaleId") would have been shorter
// and would have proved nothing at all.
function declare<M extends EntityMapName>(one: Declared<M>): Reference {
  const goes = one.whenTheTargetGoes ?? { kind: 'takesTheRowWithIt' as const }
  return {
    ...one,
    idsIn: (row) => one.idsIn(row as RowOf<M>),
    replace: (row, from, to) =>
      one.replace === undefined
        ? replaceReferencePath(row, one.field.split('.'), from, to)
        : one.replace(row as RowOf<M>, from, to),
    whenTheTargetGoes:
      goes.kind === 'theRowStays'
        ? { kind: 'theRowStays', without: (row, goneId) => goes.without(row as RowOf<M>, goneId) }
        : goes,
  }
}

// Only declared reference paths are rewritten. A comment or label equal to an id
// is still text, and must never be changed by identity reconciliation.
function replaceReferencePath(
  value: unknown,
  path: readonly string[],
  from: string,
  to: string,
): unknown {
  if (path.length === 0) {
    if (Array.isArray(value))
      return [...new Set(value.map((id: unknown) => (id === from ? to : id)))]
    return value === from ? to : value
  }
  if (typeof value !== 'object' || value === null) return value
  const field = path[0]
  if (field === undefined) return value
  const row = value as Record<string, unknown>
  return { ...row, [field]: replaceReferencePath(row[field], path.slice(1), from, to) }
}

// The two shapes almost every "the row stays" case takes. Written once here so that
// thirteen entries below say which one they are rather than each spelling it out.
type Fields = Record<string, unknown>

// The row keeps everything except the id that has gone, out of a list of them.
function withoutTheId<M extends EntityMapName>(field: string): WhenTheTargetGoes<M> {
  return {
    kind: 'theRowStays',
    without: (row, goneId) => {
      const fields = row as Fields
      const tags = (fields[field] ?? []) as readonly string[]
      return { ...fields, [field]: tags.filter((id) => id !== goneId) } as RowOf<M>
    },
  }
}

// The row keeps everything except the field naming what has gone, which it can do without.
function withoutTheField<M extends EntityMapName>(field: string): WhenTheTargetGoes<M> {
  return {
    kind: 'theRowStays',
    without: (row) =>
      Object.fromEntries(Object.entries(row as Fields).filter(([f]) => f !== field)) as RowOf<M>,
  }
}

const one = (id: string | undefined): readonly string[] => (id === undefined ? [] : [id])

export const REFERENCES: readonly Reference[] = [
  // A class's grading policy names the two scales it reads levels and letters against.
  declare<'sections'>({
    from: 'sections',
    to: 'scales',
    field: 'gradingPolicy.letterScaleId',
    refused: true,
    idsIn: (s) => one(s.gradingPolicy.letterScaleId),
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (section) => ({
        ...section,
        gradingPolicy: Object.fromEntries(
          Object.entries(section.gradingPolicy).filter(([f]) => f !== 'letterScaleId'),
        ) as typeof section.gradingPolicy,
      }),
    },
  }),
  declare<'sections'>({
    from: 'sections',
    to: 'scales',
    field: 'gradingPolicy.masteryScaleId',
    refused: true,
    idsIn: (s) => one(s.gradingPolicy.masteryScaleId),
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (section) => ({
        ...section,
        gradingPolicy: Object.fromEntries(
          Object.entries(section.gradingPolicy).filter(([f]) => f !== 'masteryScaleId'),
        ) as typeof section.gradingPolicy,
      }),
    },
  }),

  declare<'enrollments'>({
    from: 'enrollments',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (e) => [e.sectionId],
  }),
  declare<'enrollments'>({
    from: 'enrollments',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (e) => [e.studentId],
  }),

  declare<'terms'>({
    from: 'terms',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (t) => [t.sectionId],
  }),

  // The four the schema does not refuse. See ReferenceIsRefused above.
  declare<'subjects'>({
    from: 'subjects',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (s) => [s.sectionId],
  }),
  declare<'categories'>({
    from: 'categories',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (c) => [c.sectionId],
  }),
  declare<'scales'>({
    from: 'scales',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (s) => [s.sectionId],
  }),
  declare<'standards'>({
    from: 'standards',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (s) => [s.sectionId],
  }),

  declare<'standards'>({
    from: 'standards',
    to: 'subjects',
    field: 'subjectId',
    refused: true,
    idsIn: (s) => [s.subjectId],
  }),
  // A standard under another standard. The merge has to be careful with this one in a way
  // the others do not need: it points inside its own map, so honoring it can walk a chain.
  declare<'standards'>({
    from: 'standards',
    to: 'standards',
    field: 'parentStandardId',
    refused: true,
    idsIn: (s) => one(s.parentStandardId),
    whenTheTargetGoes: withoutTheField<'standards'>('parentStandardId'),
  }),
  declare<'standards'>({
    from: 'standards',
    to: 'frameworks',
    field: 'source',
    refused: true,
    idsIn: (s) => one(s.source?.frameworkId),
    replace: (s, from, to) =>
      s.source?.frameworkId === from
        ? {
            ...s,
            source: { ...s.source, frameworkId: to as NonNullable<typeof s.source>['frameworkId'] },
          }
        : s,
    // The standard stays; it simply no longer says where it was imported from.
    whenTheTargetGoes: withoutTheField<'standards'>('source'),
  }),

  declare<'assignments'>({
    from: 'assignments',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (a) => [a.sectionId],
  }),
  declare<'assignments'>({
    from: 'assignments',
    to: 'subjects',
    field: 'subjectId',
    refused: true,
    idsIn: (a) => [a.subjectId],
  }),
  declare<'assignments'>({
    from: 'assignments',
    to: 'categories',
    field: 'categoryId',
    refused: true,
    idsIn: (a) => [a.categoryId],
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  declare<'assignments'>({
    from: 'assignments',
    to: 'standards',
    field: 'standardIds',
    refused: true,
    idsIn: (a) => a.standardIds,
    // removeStandard strips the tag and keeps the work.
    whenTheTargetGoes: withoutTheId<'assignments'>('standardIds'),
  }),
  // Only work marked against levels names a scale, and the name is inside the union that
  // says so, which is why this is read through the kind rather than off the row.
  declare<'assignments'>({
    from: 'assignments',
    to: 'scales',
    field: 'scoreType.scaleId',
    refused: true,
    idsIn: (a) => (a.scoreType.kind === 'masteryLevel' ? [a.scoreType.scaleId] : []),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),

  // A mark's two references are its key, so a score can never be pointed somewhere else
  // without becoming a different score.
  declare<'scores'>({
    from: 'scores',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (s) => [s.studentId],
  }),
  declare<'scores'>({
    from: 'scores',
    to: 'assignments',
    field: 'assignmentId',
    refused: true,
    idsIn: (s) => [s.assignmentId],
  }),

  declare<'benchmarks'>({
    from: 'benchmarks',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (b) => [b.sectionId],
  }),
  declare<'benchmarks'>({
    from: 'benchmarks',
    to: 'subjects',
    field: 'subjectId',
    refused: true,
    idsIn: (b) => [b.subjectId],
  }),
  declare<'benchmarks'>({
    from: 'benchmarks',
    to: 'standards',
    field: 'standardIds',
    refused: true,
    idsIn: (b) => b.standardIds,
    whenTheTargetGoes: withoutTheId<'benchmarks'>('standardIds'),
  }),

  declare<'benchmarkWindows'>({
    from: 'benchmarkWindows',
    to: 'benchmarks',
    field: 'benchmarkId',
    refused: true,
    idsIn: (w) => [w.benchmarkId],
  }),

  declare<'benchmarkResults'>({
    from: 'benchmarkResults',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (r) => [r.studentId],
  }),
  declare<'benchmarkResults'>({
    from: 'benchmarkResults',
    to: 'benchmarkWindows',
    field: 'windowId',
    refused: true,
    idsIn: (r) => [r.windowId],
  }),

  declare<'behaviors'>({
    from: 'behaviors',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (b) => [b.sectionId],
  }),
  declare<'antecedents'>({
    from: 'antecedents',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (a) => [a.sectionId],
  }),
  declare<'consequences'>({
    from: 'consequences',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (c) => [c.sectionId],
  }),

  declare<'behaviorRecords'>({
    from: 'behaviorRecords',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (r) => [r.studentId],
  }),
  declare<'behaviorRecords'>({
    from: 'behaviorRecords',
    to: 'behaviors',
    field: 'behaviorIds',
    refused: true,
    idsIn: (r) => r.behaviorIds,
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  declare<'behaviorRecords'>({
    from: 'behaviorRecords',
    to: 'antecedents',
    field: 'antecedentIds',
    refused: true,
    idsIn: (r) => r.antecedentIds ?? [],
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  declare<'behaviorRecords'>({
    from: 'behaviorRecords',
    to: 'consequences',
    field: 'consequenceIds',
    refused: true,
    idsIn: (r) => r.consequenceIds ?? [],
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),

  declare<'contactMethods'>({
    from: 'contactMethods',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (m) => [m.sectionId],
  }),
  declare<'contactRecords'>({
    from: 'contactRecords',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (r) => [r.studentId],
  }),
  declare<'contactRecords'>({
    from: 'contactRecords',
    to: 'contactMethods',
    field: 'methodId',
    refused: true,
    idsIn: (r) => [r.methodId],
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),

  // A rotation, the list of what a student leaves the room for, and the days that differ
  // from the usual week. All three belong to a class and none of them is refused when that
  // class is gone, following subjects, standards, categories and scales: a rule here would
  // turn a gradebook that saved into one that cannot be opened.
  declare<'rotations'>({
    from: 'rotations',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (r) => [r.sectionId],
  }),
  declare<'pullouts'>({
    from: 'pullouts',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (s) => [s.sectionId],
  }),
  declare<'adults'>({
    from: 'adults',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (a) => [a.sectionId],
  }),
  declare<'dayPlans'>({
    from: 'dayPlans',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (d) => [d.sectionId],
  }),

  // What one child is owed of one service, which cannot outlive either of them: a figure
  // with no child is not a requirement, and neither is one with no service. So both take the
  // row with them, which is this table's default and the reason the row exists rather than a
  // map of minutes per child sitting inside the pullout -- that would have been a second kind
  // of cleanup, written by hand, for the one case where a child leaves the class.
  //
  // Neither is refused when it dangles, which is the trade the schema's own notes describe:
  // a requirement whose child or whose service has gone shows on no screen and counts toward
  // nothing, and a rule here would turn a gradebook that saved into one that will not open.
  // What is checked instead is the key, because the key is the two ids -- see
  // checkSchedule in gradebook.ts, which does the same for a day.
  declare<'serviceMinutes'>({
    from: 'serviceMinutes',
    to: 'pullouts',
    field: 'pulloutId',
    refused: false,
    idsIn: (m) => [m.pulloutId],
  }),
  declare<'serviceMinutes'>({
    from: 'serviceMinutes',
    to: 'students',
    field: 'studentId',
    refused: false,
    idsIn: (m) => [m.studentId],
  }),

  // A block's own references.
  //
  // Two fewer than it had. A block points at no schedule, because it says when it happens
  // itself, and at no day plan, because there is no longer a kind of block that belongs to
  // one date. What is left is its class, its subject or pullout, and the students it names
  // -- and none of those can leave it stranded and invisible the way a missing owner could.
  declare<'timeBlocks'>({
    from: 'timeBlocks',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (b) => [b.sectionId],
  }),
  // A subject and a pullout both refuse to be removed while a block names them, matching
  // what a category and a contact method already do: the block would otherwise be left
  // with no name to draw and no total to count towards.
  declare<'timeBlocks'>({
    from: 'timeBlocks',
    to: 'subjects',
    field: 'topic.subjectId',
    refused: true,
    idsIn: (b) => (b.topic.subjectId === undefined ? [] : [b.topic.subjectId]),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  declare<'timeBlocks'>({
    from: 'timeBlocks',
    to: 'pullouts',
    field: 'topic.pulloutId',
    refused: true,
    idsIn: (b) => (b.topic.pulloutId === undefined ? [] : [b.topic.pulloutId]),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  // A student leaving the roster is struck off the block rather than taking it with them,
  // the way removing a standard untags the work rather than deleting it. This is why
  // studentIds carries no minimum: the row has to survive being left shorter, and a block
  // left naming nobody is one the editor offers to delete rather than one the file refuses.
  declare<'timeBlocks'>({
    from: 'timeBlocks',
    to: 'students',
    field: 'audience.studentIds',
    refused: true,
    idsIn: (b) => (b.audience.kind === 'theseStudents' ? b.audience.studentIds : []),
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (row, goneId) => {
        const block = row
        if (block.audience.kind !== 'theseStudents') return block
        return {
          ...block,
          audience: {
            kind: 'theseStudents',
            studentIds: block.audience.studentIds.filter((id) => id !== goneId),
          },
        }
      },
    },
  }),

  // An adult is struck off the blocks that name them rather than taking those blocks with
  // them, and their removal is not refused -- which is where this parts company with the
  // subject and the pullout two rules above.
  //
  // The difference is what the block would be left with. A block whose subject has gone has
  // no name to draw and no total to count towards, so the subject refuses; a block whose
  // aide has left is the same lesson with one fewer name on it, and a teacher must not have
  // to visit every Tuesday of the year before they can take a departed aide off the list.
  declare<'timeBlocks'>({
    from: 'timeBlocks',
    to: 'adults',
    field: 'adultIds',
    refused: true,
    idsIn: (b) => b.adultIds,
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (row, goneId) => ({
        ...row,
        adultIds: row.adultIds.filter((id) => id !== goneId),
      }),
    },
  }),

  // A class's own columns, the choices in them, and the answers.
  //
  // A column belongs to a class and is not refused when that class is gone, following
  // subjects, standards, categories, scales, rotations and pullouts, and for the reason the
  // schema's notes give: a rule there turns a gradebook that saved into one that will not
  // open, which is worse than a few rows nothing shows.
  declare<'lists'>({
    from: 'lists',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (l) => [l.sectionId],
  }),
  // What a class files its columns under. Belongs to a class and is not refused when the
  // class is gone, for the reason the column above gives.
  declare<'listCategories'>({
    from: 'listCategories',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (c) => [c.sectionId],
  }),
  // A column's category. Removing a category a column is filed under is refused, and a
  // column left pointing at one that is gone is not a reason to refuse the file.
  //
  // Refused rather than assignments' require-a-replacement. That one exists because an
  // assignment must have a category and the grading arithmetic reads it, so there is no
  // valid document in which one has none and the teacher has to say where the work goes.
  // A column's category is optional, so "filed under nothing" is a real place, and asking
  // for a replacement would be demanding an answer to a question the schema does not ask.
  // Refusing rather than clearing, because clearing ten columns' filing is undone by one
  // undo and then by nothing at all once the app is closed.
  //
  // Not refused by the parser, following the answer that names a gone choice just below:
  // nothing in the app produces a dangling category and only a merge can, the panel simply
  // shows the column filed under nothing, and that is a better answer than the file
  // declining to open. So there is no checkReferences block for this one either.
  declare<'lists'>({
    from: 'lists',
    to: 'listCategories',
    field: 'categoryId',
    refused: false,
    idsIn: (l) => one(l.categoryId),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  // A choice cannot outlive the column that offers it: a choice belonging to no column is
  // on no screen and can be picked from nowhere. Not refused, for the reason above.
  declare<'listOptions'>({
    from: 'listOptions',
    to: 'lists',
    field: 'listId',
    refused: false,
    idsIn: (o) => [o.listId],
  }),
  // An answer cannot outlive either the column or the child, which is what makes the row a
  // row: both take it with them, which is this table's default, and it is the reason the
  // answers are a map rather than a bag of values hanging off each column. That would have
  // been a second kind of cleanup, written by hand, for the one case where a child leaves.
  //
  // Neither is refused, following serviceMinutes, whose entries made the same trade: an
  // answer whose column or whose child has gone shows on no screen and counts toward
  // nothing. What is checked instead is the key, because the key is the two ids.
  declare<'listEntries'>({
    from: 'listEntries',
    to: 'lists',
    field: 'listId',
    refused: false,
    idsIn: (e) => [e.listId],
  }),
  declare<'listEntries'>({
    from: 'listEntries',
    to: 'students',
    field: 'studentId',
    refused: false,
    idsIn: (e) => [e.studentId],
  }),
  // The choices an answer names, which is a different thing from the two above: this is not
  // what identifies the row, it is what the row says. So the removal gives way rather than
  // the answer, matching removeBehavior, removeAntecedent, removeConsequence and
  // removeContactMethod -- a choice a student holds does not go, and the use count is the
  // way through.
  // Not refused when it dangles, unlike the students an answer names below, and the two
  // being different is the point rather than an inconsistency.
  //
  // A name the roster never had is a mistake in the document. A choice that is simply gone
  // is debris, and it can only be arrived at one way: removing a choice a student holds is
  // refused, so nothing in the app produces this and only a merge can. The cell declines to
  // draw a choice it cannot resolve, which is a better answer than the file declining to
  // open -- the trade the schema's own notes describe. checkReferences matches this by
  // reporting an answer that names *another column's* choice and saying nothing about one
  // that has vanished.
  declare<'listEntries'>({
    from: 'listEntries',
    to: 'listOptions',
    field: 'value.optionIds',
    refused: false,
    idsIn: (e) => (e.value.kind === 'choose' ? e.value.optionIds : []),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
  // The students an answer names, in a buddy or partner column, which behaves the opposite
  // way from the studentId above and the contrast is the point. That one is whose answer it
  // is, so losing that child takes the row. This one is whom the answer names, so losing
  // that child strikes the name out and keeps the row: the column still applies to Maya
  // after Sam leaves, it simply has nobody in it.
  //
  // The same pair of rules a block keeps, and the reason studentIds carries no minimum: the
  // row has to survive being left shorter.
  declare<'listEntries'>({
    from: 'listEntries',
    to: 'students',
    field: 'value.studentIds',
    refused: true,
    idsIn: (e) => (e.value.kind === 'student' ? e.value.studentIds : []),
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (row, goneId) => {
        if (row.value.kind !== 'student') return row
        return {
          ...row,
          value: {
            kind: 'student',
            studentIds: row.value.studentIds.filter((id) => id !== goneId),
          },
        }
      },
    },
  }),

  // What one block is doing on one date.
  //
  // The class is recorded and not refused, which is the shyness a day, a pullout and a
  // schedule are all kept in: a plan whose class has gone is on no screen and in no total,
  // and a rule here would turn a gradebook that saved into one that will not open.
  declare<'lessons'>({
    from: 'lessons',
    to: 'sections',
    field: 'sectionId',
    refused: false,
    idsIn: (l) => [l.sectionId],
  }),
  // The block, which is the opposite call from the class above, and the difference is what
  // the row is. A plan is one meeting of one block: with the block gone there is no meeting
  // for it to be about, and the row could never be drawn or reached again. So it goes with
  // it, which is this table's default.
  //
  // Refused when it dangles, unlike the class: a plan naming a block the document does not
  // have cannot be arrived at from the app -- the cascade here is what prevents it -- so one
  // in a file is a fault worth reporting rather than debris to be tolerated.
  declare<'lessons'>({
    from: 'lessons',
    to: 'timeBlocks',
    field: 'timeBlockId',
    refused: true,
    idsIn: (l) => [l.timeBlockId],
  }),
  // What the lesson covers. The tag goes and the plan stays, which is what an assignment's
  // standards already do: a framework re-imported under new codes must not delete a term of
  // planning.
  declare<'lessons'>({
    from: 'lessons',
    to: 'standards',
    field: 'standardIds',
    refused: true,
    idsIn: (l) => l.standardIds,
    whenTheTargetGoes: withoutTheId<'lessons'>('standardIds'),
  }),
  // The work set at this meeting. The same pair of rules the standards keep, and for the
  // same reason: deleting an assignment is an ordinary thing to do, and it must take its
  // mention out of the plan rather than take the plan.
  declare<'lessons'>({
    from: 'lessons',
    to: 'assignments',
    field: 'assignmentIds',
    refused: true,
    idsIn: (l) => l.assignmentIds,
    whenTheTargetGoes: withoutTheId<'lessons'>('assignmentIds'),
  }),

  declare<'reports'>({
    from: 'reports',
    to: 'sections',
    field: 'sectionId',
    refused: true,
    idsIn: (r) => [r.sectionId],
  }),
  declare<'reportCards'>({
    from: 'reportCards',
    to: 'students',
    field: 'studentId',
    refused: true,
    idsIn: (c) => [c.studentId],
  }),
  declare<'reportCards'>({
    from: 'reportCards',
    to: 'reports',
    field: 'reportId',
    refused: true,
    idsIn: (c) => [c.reportId],
  }),
  // Every subject on a card, which the schema also insists belongs to the card's own class.
  declare<'reportCards'>({
    from: 'reportCards',
    to: 'subjects',
    field: 'subjects',
    refused: true,
    idsIn: (c) => c.subjects.map((s) => s.subjectId),
    replace: (c, from, to) => ({
      ...c,
      subjects: c.subjects.map((s) =>
        s.subjectId === from ? { ...s, subjectId: to as typeof s.subjectId } : s,
      ),
    }),
    whenTheTargetGoes: {
      kind: 'theRowStays',
      without: (card, goneId) => ({
        ...card,
        subjects: card.subjects.filter((s) => s.subjectId !== goneId),
      }),
    },
  }),
  // Every standard a card's frozen account names.
  //
  // This one nearly went unrecorded, on the reasoning that a finalized card is a frozen
  // account and reaches into nothing -- which is what the snapshot was built for and is not
  // what the app does with it. subject-section.tsx builds the rows of a printed card from
  // the live standards tree and then looks the snapshot up by id, so the snapshot supplies
  // the numbers and the live standard supplies the row's existence and its code. Delete the
  // standard and the line vanishes from a card a parent already has.
  //
  // So the removal gives way. A card that has been issued has to go on saying what it said,
  // which is the whole promise of finalizing one, and that outranks tidying a standard out
  // of a list. The right fix is in the renderer -- a finalized card should read its own
  // snapshot -- and until then this keeps a merge from being the thing that does the damage.
  //
  // Not refused by the schema: checkReferences never looks inside computed, so a document
  // holding this dangling reference opens perfectly well and prints a line short.
  declare<'reportCards'>({
    from: 'reportCards',
    to: 'standards',
    field: 'subjects',
    refused: false,
    // The lines themselves, and the standards each frozen benchmark was drawn under. The
    // second is a subset of the first on any card this app finalized, since a tagged
    // benchmark gives its standard a line, and is read here all the same so that a
    // repointed standard takes the benchmark under it along.
    idsIn: (card) => [
      ...new Set(
        card.subjects.flatMap((s) => [
          ...(s.computed?.standards.map((x) => x.standardId) ?? []),
          ...(s.computed?.benchmarks?.flatMap((b) => b.standardIds ?? []) ?? []),
        ]),
      ),
    ],
    replace: (c, from, to) => ({
      ...c,
      subjects: c.subjects.map((s) =>
        s.computed === undefined
          ? s
          : {
              ...s,
              computed: {
                ...s.computed,
                standards: s.computed.standards.map((x) =>
                  x.standardId === from ? { ...x, standardId: to as typeof x.standardId } : x,
                ),
                ...(s.computed.benchmarks === undefined
                  ? {}
                  : {
                      benchmarks: s.computed.benchmarks.map((b) =>
                        b.standardIds === undefined
                          ? b
                          : {
                              ...b,
                              standardIds: b.standardIds.map((id) =>
                                id === from ? (to as typeof id) : id,
                              ),
                            },
                      ),
                    }),
              },
            },
      ),
    }),
    whenTheTargetGoes: { kind: 'theRemovalIsRefused' },
  }),
]

// What one row points at, as somewhere to go and look.
//
// Rows that point at nothing answer with an empty list, which is most of them: a student, a
// class and a comment template name nobody.
export function referencesFrom(map: EntityMapName): readonly Reference[] {
  return REFERENCES.filter((reference) => reference.from === map)
}

// What points at a row in this map, which is the direction a deletion has to be read in:
// given a class that is gone, everything that would be left dangling.
export function referencesTo(map: EntityMapName): readonly Reference[] {
  return REFERENCES.filter((reference) => reference.to === map)
}
