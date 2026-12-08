import { z } from 'zod'

import { CalendarDate, Instant, TimeOfDay } from '../dates'
import { ListCategoryId, ListEntryKey, ListId, ListOptionId, SectionId, StudentId } from '../ids'
import { HexColor, NonEmptyString, SortOrder, Symbol } from './common'

// A column a class keeps for itself, and each student's answer to it.
//
// Everything else a class records is one fixed kind of thing: a mark, a screener result, a
// behavior, a contact. What a teacher cannot do anywhere else in this app is write down the
// facts they keep on paper -- which seating group a child is in, whether the slip came
// back, who has been star student, which bus they ride, which accommodations apply. Those
// are all the same shape, so they are one feature rather than five: a named column, one
// answer per student, and the teacher choosing what kind of answer it takes.
//
// The whole file turns on that last part being a union rather than a set of flags. Every
// reader switches over it, so a kind added later cannot be half-added -- the compiler names
// each cell, editor and summary that has not said what it does with the new one.

// What a class files its columns under: seating charts, permission slips, the paperwork
// that comes round every September.
//
// Its own kind of row rather than the Category assignments use. That one carries a weight
// and a drop-lowest count and is read by the grading arithmetic, an assignment must have
// one, and removing one makes the teacher name a replacement -- none of which means
// anything for a column about bus riders. Sharing the map would also mean one picker: the
// assignment editor would start offering "Permission slips" as a kind of work.
//
// A name and nothing else. A column already carries a color and a symbol of its own, and a
// third mark on the same row would be the two-unlabeled-grey-boxes problem the choice rows
// record. What a category is for is being read.
export const ListCategory = z.object({
  id: ListCategoryId,
  sectionId: SectionId,
  name: NonEmptyString,
  sortOrder: SortOrder,
})
export type ListCategory = z.infer<typeof ListCategory>

// One choice in a column that offers a set of them.
//
// A row with its own id rather than a position in an array on the column, which is the
// decision here most worth arguing, because the nearest-looking precedents go the other
// way. A scale's levels and a test's bands are arrays, and a mark points into a scale by
// index -- right for them, because a mastery level is ordered by meaning and nobody drags
// level 3 above level 1. A seating group is not ordered at all, and a teacher will reorder
// one without a second thought, which under an index would silently renumber every
// student's answer.
//
// Once answers name an option, the options have to be rows: references.ts joins one map to
// another, so a target inside another row is a reference the merge cannot be told about --
// and then two computers, one deleting "Group 3" and the other putting Maya in it, would
// produce an answer pointing at nothing with no question raised. ServiceMinutes settled the
// same fork the same way, and said it more briefly: a row cascades, where a map inside a row
// would be a second kind of cleanup written by hand.
//
// An id also makes renaming free. "Group 1" becoming "Window table" is one edit here rather
// than a rewrite of thirty answers, which is why a pullout is a row instead of free text on
// each block.
export const ListOption = z.object({
  id: ListOptionId,
  listId: ListId,
  label: NonEmptyString,
  // Both optional, like a pullout's rather than a subject's required color. A choice reads
  // perfectly well as a word, and a teacher who wants them told apart at a glance picks a
  // color, and an emoji if they pick those for their subjects.
  color: HexColor.optional(),
  symbol: Symbol.optional(),
  sortOrder: SortOrder,
})
export type ListOption = z.infer<typeof ListOption>

// What kind of answer a column takes.
export const ListInput = z.discriminatedUnion('kind', [
  // Yes or no. Slips returned, photo release, library book out, has been star student.
  z.object({ kind: z.literal('check') }),
  // One of a set the class keeps, or several of them.
  //
  // pickMany is a flag on this case rather than a fifth case of the union, and the reason
  // is what a teacher does with it. The set is the same, the editor is the same, and the
  // only difference is how many answers one cell may hold -- so two cases would carry two
  // readers of one option set, and would turn "actually, they can be in two clubs" into a
  // conversion rather than a switch, with the choices the teacher typed at risk inside it.
  z.object({ kind: z.literal('choose'), pickMany: z.boolean().default(false) }),
  // A count or a measure. House points, times been star student, locker number, minutes
  // read, books finished.
  z.object({
    kind: z.literal('number'),
    // What the number is of, shown after it. Optional, because most numbers are a count
    // and "3 points" earns its word where "locker 214 number" does not.
    unit: z.string().optional(),
  }),
  // A written answer. One line by default: name pronunciation, a bus stop, an allergy note.
  //
  // multiline is pickMany's argument again -- one box or several lines is how the answer is
  // typed rather than what it is, so a teacher turning it on keeps every answer they had.
  // What it buys is a standing narrative column, which nothing else in the app holds: what
  // works for this child, what to try before calling home, what was agreed at the
  // conference. A student's notes are one per child across the whole gradebook, and the two
  // logs are shaped around things that happened rather than things that are true.
  z.object({ kind: z.literal('text'), multiline: z.boolean().default(false) }),
  // The paperwork calendar. IEP meeting, 504 review, re-evaluation due, when the slip came
  // back, when the device was issued, a birthday, the day a child joined mid-year.
  //
  // Here rather than deferred because leaving it out does not avoid dates: a teacher with
  // no date column uses a text one and types "9/3", "Sept 3" and "09-03-26" into it across
  // a year, which is unconvertible afterwards. The kind costs a branch in the cell and a
  // branch in the editor, because DateField and formatDate already exist.
  z.object({ kind: z.literal('date') }),
  // The clock facts a class keeps: what time she is collected, when he leaves for resource
  // room on the days it is not on the timetable, when the late bus arrives.
  z.object({ kind: z.literal('time') }),
  // Choose, where the choices are the roster. Reading buddy, partner, peer tutor, and the
  // inverse -- who must not be seated beside whom, which is what pickMany holds.
  //
  // The one kind that is not merely a case in a union: an answer naming a student is a
  // second reference from this map to the roster, which is why it is here in the first pass
  // rather than added later. See references.ts, where it behaves the opposite way from the
  // reference that says whose answer it is.
  z.object({ kind: z.literal('student'), pickMany: z.boolean().default(false) }),
])
export type ListInput = z.infer<typeof ListInput>

// Which kind a column takes, as a name on its own, for the places that offer the choice.
export type ListKind = ListInput['kind']

// The kinds in the order the editor offers them: the two that need no setting up, then the
// set a teacher builds, then the three typed answers, then the roster.
//
// Written out rather than read off the union, because a union has no order and this is one.
// A kind added to ListInput and left out of here is caught by the type.
export const LIST_KINDS: readonly ListKind[] = [
  'check',
  'choose',
  'number',
  'text',
  'date',
  'time',
  'student',
]

export const List = z.object({
  id: ListId,
  sectionId: SectionId,
  name: NonEmptyString,
  input: ListInput,
  // What the column is filed under, where the teacher has said. Optional, because a
  // category a teacher has to invent before they can save a column they have just named is
  // the same box in the way the note refuses to be -- and because every column that existed
  // before categories did is filed under nothing.
  categoryId: ListCategoryId.optional(),
  // Optional for the reason an option's are, and read as the column's own where it has
  // them: a header of thirty words wants telling apart more than a choice does.
  color: HexColor.optional(),
  symbol: Symbol.optional(),
  // What the column is for, where its name does not say so on its own. Never required: a
  // box a teacher has to fill in before they can save a column they have just named is a
  // box in the way.
  note: z.string().optional(),
  sortOrder: SortOrder,
  createdAt: Instant,
  // No copy group, unlike a pullout or a rotation, and deliberately.
  //
  // Students are gradebook-wide but a column belongs to one class, so a child in two of
  // this teacher's classes would have two independent answers to what is really one fact
  // about them. Sharing the definition would make that worse rather than better: it would
  // present one column while holding two answers. A fact about the child rather than about
  // their place in one room is entered twice, and that is a known limit rather than an
  // oversight.
})
export type List = z.infer<typeof List>

// One student's answer.
//
// The kind literals match ListInput's on purpose, so whether an answer belongs in the
// column it is filed under is one comparison rather than a table -- the same shape as the
// check the gradebook already makes about a mark against its assignment's scoreType. Two
// unions rather than one value carrying every field, because the pairing is exactly what
// there is to check.
export const ListValue = z.discriminatedUnion('kind', [
  // Explicitly false rather than absent meaning no.
  //
  // A row that exists says the teacher answered; no row says they have not looked. The app
  // keeps that difference everywhere else -- a behavior record with no antecedent gains no
  // key precisely so "nothing was recorded" stays different from "an empty list was
  // recorded" -- and here it is what makes "eighteen slips in, six not asked yet" sayable
  // at all rather than collapsing to "eighteen in".
  z.object({ kind: z.literal('check'), checked: z.boolean() }),
  // Always a list, even where only one may be held, because pickMany is a fact about the
  // column rather than a shape of the answer: flipping it changes nothing that is stored,
  // and one reader draws both. Allowed to be empty for the reason studentIds below is.
  z.object({ kind: z.literal('choose'), optionIds: z.array(ListOptionId) }),
  z.object({ kind: z.literal('number'), amount: z.number() }),
  z.object({ kind: z.literal('text'), text: z.string() }),
  // CalendarDate and TimeOfDay rather than one timestamp. The two are separate branded
  // types across the whole document so they cannot be mixed, and a review date is a day
  // while a pickup is a time.
  z.object({ kind: z.literal('date'), date: CalendarDate }),
  z.object({ kind: z.literal('time'), time: TimeOfDay }),
  // Allowed to be empty, for the reason BlockAudience.theseStudents is.
  //
  // Honoring a removal can only ever leave a row shorter -- withoutTheId has no way to
  // delete one -- so a buddy column whose named child left the roster has to survive as an
  // answer naming nobody. A minimum here would make that a gradebook that saves and then
  // will not open, which is the one outcome worth avoiding above tidiness.
  z.object({ kind: z.literal('student'), studentIds: z.array(StudentId) }),
])
export type ListValue = z.infer<typeof ListValue>

export const ListEntry = z.object({
  // Keyed by the column and the student. See ListEntryKey for why it holds no id of its
  // own, and why the column comes first.
  key: ListEntryKey,
  listId: ListId,
  studentId: StudentId,
  value: ListValue,
  // When this answer was last written.
  //
  // Not a log and not trying to be one: one field, overwritten, on a row that was going to
  // be written anyway. What it buys is the question a teacher actually asks of a column
  // like this -- when did she get it, what has changed this week -- without a second map
  // and without a screen that has to be queried.
  //
  // setAt rather than the createdAt its twin ServiceMinutes carries, and the difference is
  // the point. A required number of minutes is a standing figure a teacher occasionally
  // corrects, so when it was first written is the useful fact. A list answer's change is
  // the thing being recorded -- the day she was made star student, the day the slip came
  // back -- so last-written is what would be asked for, and first-written would answer a
  // question nobody has.
  //
  // It is also the one field here that could not be added afterwards: a year of answers
  // written without it have no date left to recover.
  setAt: Instant,
})
export type ListEntry = z.infer<typeof ListEntry>

// Whether an answer is the right shape for the column it is filed under.
//
// Here rather than written out at each call, because three places ask it -- the gradebook's
// integrity check, the action that writes an answer, and the editor that changes a column's
// kind -- and three copies of a rule about matching unions is three places for them to stop
// matching. Exhaustive, so a kind added above fails to compile until it has said what
// counts as a well-formed answer.
export function answerFits(input: ListInput, value: ListValue): boolean {
  if (input.kind !== value.kind) return false
  switch (value.kind) {
    case 'choose':
      // The column decides how many may be held, so an answer holding two where one was
      // asked for is the pairing being wrong rather than either side being wrong.
      return input.kind === 'choose' && (input.pickMany || value.optionIds.length <= 1)
    case 'student':
      return input.kind === 'student' && (input.pickMany || value.studentIds.length <= 1)
    case 'check':
    case 'number':
    case 'text':
    case 'date':
    case 'time':
      return true
    default: {
      const never: never = value
      throw new Error(`Unhandled answer ${String(never)}`)
    }
  }
}
