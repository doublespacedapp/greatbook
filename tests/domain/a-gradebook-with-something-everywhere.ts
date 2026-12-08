import { calendarDate, instant } from '@/domain/dates'
import { defaultReportIncludes } from '@/domain/defaults'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { lessonKey, listEntryKey, newId } from '@/domain/ids'
import { type Gradebook, ENTITY_MAPS } from '@/domain/schema'

// A gradebook with at least two rows in every one of its maps.
//
// Anything that walks the document a map at a time has to be tried against every map, and
// the fixtures cannot do that on their own: the elementary one leaves four maps with fewer
// than two rows and the secondary one leaves twelve, so a sweep built on either would
// quietly prove nothing about half the document while reporting itself as passing. That is
// the exact shape of mistake this whole area has to be proof against.
//
// Built here rather than added to the fixtures, which other tests read and compare against,
// and which are also what a teacher is shown as a sample class.

const at = instant('2026-09-01T00:00:00.000Z')

export function aGradebookWithSomethingEverywhere(): Gradebook {
  const base = buildElementaryGradebook()
  const firstSection = Object.values(base.sections)[0]
  const students = Object.values(base.students)
  const subject = Object.values(base.subjects)[0]
  if (firstSection === undefined || subject === undefined || students.length < 2)
    throw new Error('the elementary fixture has changed shape')

  const secondSectionId = newId.section()
  const frameworks = [newId.framework(), newId.framework()]
  const templates = [newId.commentTemplate(), newId.commentTemplate()]
  const reportId = newId.report()
  const cards = [newId.reportCard(), newId.reportCard()]
  const firstRotationId = newId.rotation()
  const secondRotationId = newId.rotation()
  const firstAdultId = newId.adult()
  const secondAdultId = newId.adult()
  // A block of the first class's own week, so the adult named on it belongs to the same
  // class -- which is what the document's own check asks for.
  const blockWithAnAdult = Object.values(base.timeBlocks).find(
    (b) => b.sectionId === firstSection.id,
  )?.id
  if (blockWithAnAdult === undefined) throw new Error('the elementary fixture has a week')
  // A standard and a piece of work for the plans below to name, so that the two edges out
  // of a lesson that survive their target going are edges some row actually points along.
  const aStandard = Object.values(base.standards)[0]
  const someWork = Object.values(base.assignments)[0]
  if (aStandard === undefined || someWork === undefined)
    throw new Error('the elementary fixture has standards and work')
  // Two columns, and deliberately not two of the same kind: one offers a set of choices so
  // that a choice is a row something actually points at, and one takes a plain yes or no so
  // that a column with nothing under it is here too.
  const groupListId = newId.list()
  const slipListId = newId.list()
  // Destructured rather than indexed, so each one is an id rather than an id or nothing.
  const [firstOption, secondOption] = [newId.listOption(), newId.listOption()]
  // Two categories, one of which a column is actually filed under -- that pointing column
  // is what exercises the edge from a column to its category, which the references test
  // checks by emptying each map in turn.
  const [seatingCategory, paperworkCategory] = [newId.listCategory(), newId.listCategory()]

  const gb: Gradebook = {
    ...base,
    // A second class, so an order over the whole gradebook has something to order.
    sections: {
      ...base.sections,
      [secondSectionId]: {
        ...firstSection,
        id: secondSectionId,
        name: 'Room 2',
        sortOrder: firstSection.sortOrder + 1,
      },
    },
    frameworks: Object.fromEntries(
      frameworks.map((id, i) => [id, { id, name: `Framework ${String(i + 1)}`, importedAt: at }]),
    ),
    // One standard says it came from the first of them, so a framework is something a row
    // actually points at. Without that, a framework could be removed from a document and
    // break nothing, and anything checking what a removal breaks would learn nothing here.
    standards: Object.fromEntries(
      Object.entries(base.standards).map(([id, standard], i) => [
        id,
        i === 0 && frameworks[0] !== undefined
          ? { ...standard, source: { frameworkId: frameworks[0], externalId: 'RL.4.9' } }
          : standard,
      ]),
    ),
    commentTemplates: Object.fromEntries(
      templates.map((id, i) => [
        id,
        { id, text: `A sentence about progress (${String(i + 1)})`, tags: ['reading'] },
      ]),
    ),
    reports: {
      ...base.reports,
      [reportId]: {
        id: reportId,
        sectionId: firstSection.id,
        name: 'Autumn report',
        startDate: '2026-09-01',
        endDate: '2026-12-18',
        // What a report actually carries. Every switch here is defaulted in the schema, so
        // an empty object parses into the full six -- which meant this row read back
        // differently from how it was written, and a round trip over this document could
        // not tell that apart from something being lost. Every writer in the app supplies
        // all six; so does this.
        includes: defaultReportIncludes(),
        sortOrder: 99,
      },
    },
    // A rotation in each class, so the map has two rows and an order over the gradebook
    // has something to order. The elementary fixture runs none -- an ordinary week is
    // having no rotation at all -- so both of these are made here.
    rotations: {
      [firstRotationId]: {
        id: firstRotationId,
        sectionId: firstSection.id,
        name: 'Six-day cycle',
        dayCount: 6,
        dayNames: ['1', '2', '3', '4', '5', '6'],
        anchorDate: calendarDate('2026-09-01'),
        anchorDay: 0,
      },
      [secondRotationId]: {
        id: secondRotationId,
        sectionId: secondSectionId,
        name: 'A/B days',
        dayCount: 2,
        dayNames: ['A', 'B'],
        anchorDate: calendarDate('2026-09-01'),
        anchorDay: 0,
      },
    },
    // An adult in each class, and one of them named on a block of the first class's week.
    //
    // The block matters as much as the rows do. A sweep over the maps is satisfied by two
    // rows sitting here, but the rule worth proving is the one about a reference -- that an
    // adult who goes is struck off the blocks that name them rather than taking them along
    // -- and with no block naming anybody that rule would be swept over and prove nothing.
    adults: {
      // The fixture's own adults first, because its week already names them: replacing the
      // map rather than adding to it left three blocks pointing at people who no longer
      // existed, and a document that will not open.
      ...base.adults,
      [firstAdultId]: {
        id: firstAdultId,
        sectionId: firstSection.id,
        name: 'Ms Alvarez',
        role: 'Speech',
        sortOrder: 0,
        createdAt: at,
      },
      [secondAdultId]: {
        id: secondAdultId,
        sectionId: secondSectionId,
        name: 'Mr Okafor',
        sortOrder: 0,
        createdAt: at,
      },
    },
    timeBlocks: Object.fromEntries(
      Object.entries(base.timeBlocks).map(([id, block]) => [
        id,
        // Left out of the planner as well, so a block carrying the optional field is here.
        id === blockWithAnAdult
          ? { ...block, adultIds: [firstAdultId], planner: 'leaveOut' as const }
          : block,
      ]),
    ),
    // Two of a class's own columns, with the choices one of them offers and an answer from
    // each of two children.
    //
    // The answers are one of each shape the merge has to be able to repair: the first names
    // a choice, so honoring a removed choice has something to refuse, and the second is a
    // plain yes, so a column with no rows pointing into it is represented as well.
    listCategories: {
      [seatingCategory]: {
        id: seatingCategory,
        sectionId: firstSection.id,
        name: 'Seating charts',
        sortOrder: 0,
      },
      [paperworkCategory]: {
        id: paperworkCategory,
        sectionId: firstSection.id,
        name: 'Paperwork',
        sortOrder: 1,
      },
    },
    lists: {
      [groupListId]: {
        id: groupListId,
        sectionId: firstSection.id,
        name: 'Table group',
        input: { kind: 'choose', pickMany: false },
        // Filed, where the column below deliberately is not: a category nothing points at
        // and a column filed under nothing are both shapes the merge has to carry.
        categoryId: seatingCategory,
        sortOrder: 0,
        createdAt: at,
      },
      [slipListId]: {
        id: slipListId,
        sectionId: firstSection.id,
        name: 'Permission slip',
        input: { kind: 'check' },
        sortOrder: 1,
        createdAt: at,
      },
    },
    listOptions: Object.fromEntries(
      [firstOption, secondOption].map((id, i) => [
        id,
        { id, listId: groupListId, label: `Group ${String(i + 1)}`, sortOrder: i },
      ]),
    ),
    listEntries: Object.fromEntries(
      students.slice(0, 2).map((student, i) => {
        const listId = i === 0 ? groupListId : slipListId
        const value =
          i === 0 ? { kind: 'choose', optionIds: [firstOption] } : { kind: 'check', checked: true }
        return [
          listEntryKey(listId, student.id),
          {
            key: listEntryKey(listId, student.id),
            listId,
            studentId: student.id,
            value,
            setAt: at,
          },
        ]
      }),
    ),
    // The same block planned on two dates, which is what two plans actually are: a lesson
    // is one meeting, so two of them are two days of the same Math rather than two rows
    // about one. Both name a block of the first class, because a plan whose block is
    // missing is refused.
    //
    // Each names a standard and a piece of work, because every reference in the table has
    // to be pointed through by some row in this document: an edge nothing exercises is an
    // edge the reference test cannot say anything about, and it would sit there untested
    // for as long as it took somebody to notice.
    lessons: Object.fromEntries(
      ['2026-09-08', '2026-09-09'].map((date, i) => [
        lessonKey(blockWithAnAdult, date),
        {
          key: lessonKey(blockWithAnAdult, date),
          sectionId: firstSection.id,
          timeBlockId: blockWithAnAdult,
          date: calendarDate(date),
          objective: `Lesson ${String(i + 1)}`,
          standardIds: [aStandard.id],
          assignmentIds: [someWork.id],
          createdAt: at,
        },
      ]),
    ),
    // One card each for two children on the one report, which is the ordinary shape rather
    // than the duplicate the merge has a question about.
    reportCards: Object.fromEntries(
      cards.map((id, i) => [
        id,
        {
          id,
          studentId: students[i]?.id ?? students[0]?.id,
          reportId,
          subjects: [{ subjectId: subject.id }],
          updatedAt: at,
        },
      ]),
    ),
  } as Gradebook

  const thin = ENTITY_MAPS.filter(
    (map) => Object.keys(gb[map] as Record<string, unknown>).length < 2,
  )
  if (thin.length > 0)
    throw new Error(`nothing to merge in: ${thin.join(', ')} -- this helper needs extending`)

  return gb
}
