import { type Result, err, ok } from 'neverthrow'

import { storage } from '@/copy'
import { SCHEMA_VERSION } from '@/domain/schema'

import { PersistenceError } from '../port'

// Each migration takes a document at version N and returns it at version N + 1. Add an
// entry here and bump SCHEMA_VERSION together whenever the stored shape changes.
//
// Version 1 is the first shape this app reads, and anything written before it is refused
// rather than upgraded: the app had no teachers when the shape settled, so carrying a
// reader for what came before would be carrying it for nobody.
//
// A migration is pure and total. It never throws, it reads defensively because what it is
// handed is untrusted and may be half broken, it does not validate because parseGradebook
// does that immediately afterwards, and it contains no randomness and no clock.
//
// That last rule is the one worth guarding. Copies of one gradebook are upgraded
// separately, once on each computer, with no chance to agree first, so a migration that
// invented anything would turn one teacher's year into two different gradebooks that this
// app would then refuse to bring back together.
type Migration = (doc: Record<string, unknown>) => Record<string, unknown>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const migrations: Record<number, Migration> = {
  // Version 2 added benchmarks: the tests, the windows each one is given in, and the
  // results in those windows. A version 1 gradebook has none of any of them, so all three
  // arrive empty. Nothing already in the document is touched, because benchmarks enter no
  // grade and so no grade changes when they appear.
  //
  // The version is bumped rather than the new maps being given defaults, so that a copy of
  // the app that predates benchmarks says plainly that it cannot open the file. The
  // alternative is that it opens it, ignores the three maps it does not know about, and
  // saves the file back without them, which would quietly throw away a year of screening.
  1: (doc) => ({
    ...doc,
    ...emptyBenchmarks,
  }),
  // Version 3 added the link back to a Google Classroom export, on students and on
  // assignments. Both are optional and a version 2 gradebook has neither, so there is
  // nothing to fill in and nothing already in the document is touched.
  //
  // The version is bumped all the same, and this step is the identity function that
  // records the decision. What it buys is the refusal: a copy of the app that predates
  // the import says plainly that it cannot open the file, instead of opening it, ignoring
  // the links it does not know about, and saving it back without them -- which would turn
  // every later import into a fresh set of duplicate students.
  2: (doc) => doc,
  // Version 4 added the behavior log: the names a class watches for, the antecedents it
  // records beside them, and the record of what happened. A version 3 gradebook has none
  // of the three, so all three arrive empty. Nothing already in the document is touched,
  // and nothing could be -- a behavior enters no grade, so no grade moves when the log
  // appears.
  //
  // The version is bumped rather than the maps being given defaults, for the reason
  // version 2 was. A copy of the app that predates behaviors would otherwise open the
  // file, ignore the three maps it does not know about, and save it back without them,
  // quietly throwing away the record a teacher was keeping for a meeting.
  3: (doc) => ({
    ...doc,
    ...emptyBehaviors,
  }),
  // Version 5 moved grading periods from the gradebook to the class. A teacher does not
  // always run one calendar: a year-long class is marked in four quarters while the
  // semester course beside it has two, and one shared set makes one of those two wrong.
  //
  // Every class gets its own copy of every period there was, which is the only reading of
  // the old document that cannot be wrong. The alternative -- giving the periods to one
  // class and leaving the rest without any -- would take a year of work out of every other
  // class on the way in.
  //
  // The new ids are the old period's and the class's, joined. That is the whole reason
  // this is safe: two computers upgrading their own copy of one gradebook have to arrive
  // at the same ids, and a migration may not invent one. Assignments follow the same rule
  // and so land on their own class's copy; report cards follow their subjects to the class
  // they were written for.
  4: (doc) => {
    const terms = asRecord(doc['terms'])
    const sections = asRecord(doc['sections'])
    const subjects = asRecord(doc['subjects'])

    const perClass: Record<string, unknown> = {}
    for (const sectionId of Object.keys(sections)) {
      for (const [termId, term] of Object.entries(terms)) {
        const copy = { ...asRecord(term), id: copyId(termId, sectionId), sectionId }
        perClass[copyId(termId, sectionId)] = copy
      }
    }

    const assignments: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['assignments']))) {
      const a = asRecord(raw)
      const termId = typeof a['termId'] === 'string' ? a['termId'] : ''
      const sectionId = typeof a['sectionId'] === 'string' ? a['sectionId'] : ''
      assignments[id] = { ...a, termId: copyId(termId, sectionId) }
    }

    const reportCards: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['reportCards']))) {
      const rc = asRecord(raw)
      const termId = typeof rc['termId'] === 'string' ? rc['termId'] : ''
      // A card is written for one class, so its first subject names which. A card with no
      // subjects on it has nothing to say and keeps the id it had, which no longer resolves
      // -- and parseGradebook will drop the document rather than open a half-mapped one.
      const first = asRecord(rc['subjects'] instanceof Array ? rc['subjects'][0] : undefined)
      const subjectId = typeof first['subjectId'] === 'string' ? first['subjectId'] : ''
      const sectionId = asRecord(subjects[subjectId])['sectionId']
      reportCards[id] =
        typeof sectionId === 'string' ? { ...rc, termId: copyId(termId, sectionId) } : rc
    }

    return { ...doc, terms: perClass, assignments, reportCards }
  },
  // Version 6 added the contact log: the ways a class reaches families, and the record of
  // each time one was reached. A version 5 gradebook has neither, so both arrive empty,
  // and nothing already in the document is touched -- a contact enters no grade, so no
  // grade moves when the log appears.
  //
  // The version is bumped rather than the maps being given defaults, for the reason
  // version 4 was. A copy of the app that predates contacts would otherwise open the file,
  // ignore the two maps it does not know about, and save it back without them, quietly
  // throwing away the evidence a teacher was keeping of every call they made.
  5: (doc) => ({
    ...doc,
    ...emptyContacts,
  }),
  // Version 7 renamed the kind a teacher watches for and gave a record room for more than
  // one thing on either side of it.
  //
  // "Concerning" became "negative" because that is the word a teacher says. The value is
  // stored on every behavior, so the rename is a rename here as well as on the screen: a
  // document left holding the old word would fail to parse and the teacher would meet the
  // backup screen instead of their year.
  //
  // The single antecedent becomes a list of one, and the consequences list arrives empty
  // beside the antecedents. Nothing is invented and nothing is dropped: a record that had
  // no antecedent gains no key, which is what keeps "nothing was recorded before it"
  // different from "an empty list was recorded before it".
  6: (doc) => {
    const behaviors: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['behaviors']))) {
      const b = asRecord(raw)
      behaviors[id] = b['kind'] === 'concerning' ? { ...b, kind: 'negative' } : b
    }

    const behaviorRecords: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['behaviorRecords']))) {
      const { antecedentId, ...rest } = asRecord(raw)
      behaviorRecords[id] =
        typeof antecedentId === 'string' ? { ...rest, antecedentIds: [antecedentId] } : rest
    }

    return { ...doc, behaviors, behaviorRecords, consequences: {} }
  },
  // Version 8 renamed both kinds again, to the words the teachers using this app actually
  // say: "desired" for what they want more of, "interfering" for what gets in the way of
  // learning. "Positive" and "negative" describe the app's opinion of a child; these
  // describe the behavior's effect on the classroom, which is what a teacher is recording.
  //
  // A rename here for the same reason version 7 was one: the kind is stored on every
  // behavior, so a document left holding the old word would fail to parse and the teacher
  // would meet the backup screen instead of their year.
  7: (doc) => {
    const behaviors: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['behaviors']))) {
      const b = asRecord(raw)
      const renamed =
        b['kind'] === 'negative' ? 'interfering' : b['kind'] === 'positive' ? 'desired' : undefined
      behaviors[id] = renamed === undefined ? b : { ...b, kind: renamed }
    }
    return { ...doc, behaviors }
  },
  // Version 9 stopped an assignment naming the grading period it counts toward. The
  // period is read from the due date now, so the field is dropped.
  //
  // Nothing is checked on the way out and nothing is kept. A stored termId can only ever
  // have been the period its due date already falls in, or a period a teacher deliberately
  // moved it to, and this migration cannot tell those apart -- it has no clock and no
  // opinion, by the rule at the top of this file. Reading the date is the new rule, so the
  // old field is simply gone.
  //
  // Work whose due date falls in no period of its class stops counting toward any
  // period's grade. That is visible rather than silent: the gradebook's integrity check
  // now reports grading periods that leave gaps or overlap, and Setup refuses to save a
  // period that overlaps another.
  8: (doc) => {
    const assignments: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['assignments']))) {
      // Every field except the one being dropped. Written as a filter rather than as a
      // destructure so there is no binding to be flagged as unused.
      assignments[id] = Object.fromEntries(
        Object.entries(asRecord(raw)).filter(([key]) => key !== 'termId'),
      )
    }
    return { ...doc, assignments }
  },
  // Version 10 made a report card a card for a report rather than for a grading period.
  //
  // A teacher was capped at one card per period, because that was the only thing a card
  // could be about. A report is its own entity now -- a name and a stretch of the calendar
  // -- so a class can have as many as it needs: the quarterly cards it always had, plus a
  // progress report inside one of them, plus a summary written for a conference.
  //
  // Every grading period becomes a report of the same name over the same dates, and every
  // card follows its period to the matching report. That keeps every card a teacher has
  // and leaves the quarterly reports they were already issuing exactly where they were.
  //
  // The new ids are derived from the period's, which is the rule this file lives by: two
  // computers upgrading their own copy of one gradebook have to arrive at the same ids,
  // and a migration may not invent one.
  9: (doc) => {
    const reports: Record<string, unknown> = {}
    for (const [termId, raw] of Object.entries(asRecord(doc['terms']))) {
      const term = asRecord(raw)
      reports[reportIdFor(termId)] = {
        id: reportIdFor(termId),
        sectionId: term['sectionId'],
        name: term['name'],
        startDate: term['startDate'],
        endDate: term['endDate'],
        // Written out rather than taken from defaultReportIncludes, so that changing what
        // a new report starts with never changes how an old file upgrades. This is what a
        // card has always shown: grades and any screeners, and neither log.
        includes: {
          grades: true,
          standards: true,
          categories: false,
          benchmarks: true,
          behaviors: false,
          contacts: false,
        },
        sortOrder: term['sortOrder'],
      }
    }

    const reportCards: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['reportCards']))) {
      const { termId, ...kept } = asRecord(raw)
      reportCards[id] = {
        ...kept,
        reportId: typeof termId === 'string' ? reportIdFor(termId) : '',
      }
    }

    return { ...doc, reports, reportCards }
  },
  // Version 11 asks about missing work once instead of twice.
  //
  // A class had a three-option answer for the course grade -- zero, a minimum percent, or
  // left out -- and a separate two-option answer for standard levels. Both are now the one
  // field: it counts as nothing earned, or it counts for nothing at all.
  //
  // A class that had set a minimum percent kept the half of its answer that survives: the
  // paper counted, so it counts, as a zero. The levels answer is dropped rather than
  // reconciled, because the course grade is the one a teacher chose deliberately -- levels
  // defaulted to leaving a missing paper out and most classes never touched it.
  10: (doc) => {
    const sections: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['sections']))) {
      const section = asRecord(raw)
      const policy = asRecord(section['gradingPolicy'])
      // Every field except the one being dropped, written as a filter rather than a
      // destructure so there is no binding to be flagged as unused.
      const kept = Object.fromEntries(
        Object.entries(policy).filter(([key]) => key !== 'standardsMissingTreatment'),
      )
      const missing = asRecord(policy['missingTreatment'])
      sections[id] = {
        ...section,
        gradingPolicy: {
          ...kept,
          missingTreatment: { kind: missing['kind'] === 'exclude' ? 'exclude' : 'zero' },
        },
      }
    }
    return { ...doc, sections }
  },
  // Version 12 let a teacher name their gradebook. The name is optional and a version 11
  // gradebook has none, so there is nothing to fill in and nothing already in the
  // document is touched.
  //
  // The version is bumped all the same, and this step is the identity function that
  // records the decision, for the reason version 3 was. A copy of the app that predates
  // naming would otherwise open the file, drop the name it does not know about, and save
  // it back without it -- and because what the two copies last agreed on is compared by
  // value, the name would then be added and removed again on every exchange between the
  // two computers.
  11: (doc) => doc,
  // Version 13 let a class dock late work. The policy field is defaulted, so a version 12
  // class docks nothing and there is nothing to fill in here.
  //
  // Identity again, and bumped for the reason version 12 was: a copy of the app that
  // predates the penalty would open the file, drop the field it does not know about, and
  // save it back without it, so a teacher's answer would come and go on every exchange
  // between two computers.
  12: (doc) => doc,
  // Version 14 replaced the link a copied assignment kept to the assignment it was copied
  // from with a name shared by every copy of one piece of work.
  //
  // The old field named a row, so the copies had an original and the original could be
  // deleted on its own -- taking the class it was in, and leaving every other copy
  // pointing at nothing, which the gradebook refuses to open. The new field names no row,
  // so losing a class cannot break it.
  //
  // The group is the original's own id. That is what keeps this step free of invention,
  // which two computers upgrading their own copy of one gradebook separately require: an
  // id minted here would give them two different answers and turn one teacher's year into
  // two gradebooks that this app would then refuse to bring back together.
  //
  // A copy that names an original this document does not have is left in no group at all.
  // Version 13 could hold that, because it was only refused when the original was missing
  // from the same document, and a class carried in from a template arrives that way.
  13: (doc) => {
    const assignments: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['assignments']))) {
      const a = { ...asRecord(raw) }
      const from = a['sourceAssignmentId']
      delete a['sourceAssignmentId']
      if (typeof from === 'string' && from in asRecord(doc['assignments'])) a['copyGroupId'] = from
      assignments[id] = a
    }
    // The original is in the group its copies name, which is its own id. Done in a second
    // pass because the first cannot know whether anything pointed at it.
    for (const [id, raw] of Object.entries(assignments)) {
      const a = asRecord(raw)
      if (Object.values(assignments).some((other) => asRecord(other)['copyGroupId'] === id))
        assignments[id] = { ...a, copyGroupId: id }
    }
    return { ...doc, assignments }
  },
  // Version 15 gave a behavior record room for more than one behavior, the way version 7
  // gave it room for more than one antecedent.
  //
  // One thing that happened is rarely one behavior. A child who calls out, leaves their
  // seat and refuses the work did all three in the same moment, and three records would
  // say three things happened.
  //
  // The single behavior becomes a list of one. Nothing is invented and nothing is dropped.
  // Unlike the antecedent in version 7 there is no "gains no key" case: a record has to
  // name a behavior, so one that names nothing usable is left exactly as it is and
  // parseGradebook refuses the document, which is the same answer it would have given
  // before this step existed.
  14: (doc) => {
    const behaviorRecords: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['behaviorRecords']))) {
      const { behaviorId, ...rest } = asRecord(raw)
      behaviorRecords[id] =
        typeof behaviorId === 'string' ? { ...rest, behaviorIds: [behaviorId] } : asRecord(raw)
    }
    return { ...doc, behaviorRecords }
  },
  // Version 16 gave a class a schedule: when it meets, what it is doing, and who is out of
  // the room while it does.
  //
  // Four empty maps and nothing else. There is nothing in an older gradebook to read a
  // week out of, and inventing one would hand every upgrading teacher a day they did not
  // arrange and have to take apart.
  //
  // The step is the bump, which is the point of it. A build that predates this would open a
  // version 16 file, keep none of the four maps it has never heard of, and save it back
  // with a teacher's whole year of schedule quietly gone. Refusing to open it is the only
  // honest answer, and the version number is what lets it refuse.
  15: (doc) => ({ ...doc, ...emptySchedule }),
  // Version 17 gave a class columns of its own: what it calls them, the choices the ones
  // that offer a set hold, and each student's answer.
  //
  // Three empty maps and nothing else. There is nothing in an older gradebook to read a
  // column out of, and a starter set would hand every upgrading teacher columns they did
  // not ask for and have to delete -- which is the reason version 16 invented no week.
  //
  // The step is the bump, and that is the point of it. A build that predates this would
  // open a version 17 file, keep none of the three maps it has never heard of, and save it
  // back with a teacher's columns quietly gone. Refusing to open it is the only honest
  // answer, and the version number is what lets it refuse.
  16: (doc) => ({ ...doc, ...emptyLists }),
  // Version 18 made the tab bar the teacher's. Which tabs a class has was five booleans
  // on its grading policy; it is now one ordered list on the class, covering every tab
  // rather than five of them, and carrying the order the bar draws as well as which rows
  // are in it.
  //
  // Each class keeps exactly the tabs it had. The five that could be switched off take
  // their answer from the boolean that used to hold it, the four that could not are on,
  // and the order is the order the bar stood in at version 17 -- so a teacher upgrading
  // sees the bar they closed the app on, and finds they can now move it.
  //
  // The order is written out here rather than read from the tab registry, so that adding
  // a tab in some later release never changes how a version 17 file upgrades. That is the
  // rule version 9 set for report includes, and the reason is the same: a migration whose
  // output drifts with the app is a migration that two computers on two releases disagree
  // about.
  //
  // The version is bumped rather than the field being defaulted, for the reason version 12
  // was. A build that predates this would open the file, drop the tabs list it has never
  // heard of, and write back the five flags it does understand -- so a teacher's
  // arrangement would come and go every time the file moved between two computers.
  17: (doc) => {
    const sections: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['sections']))) {
      const section = asRecord(raw)
      const policy = asRecord(section['gradingPolicy'])
      const on = (flag: string): boolean => policy[flag] === true
      sections[id] = {
        ...section,
        // Filtered rather than destructured, so there is no binding left over to be
        // flagged as unused. Version 10 does the same.
        gradingPolicy: Object.fromEntries(
          Object.entries(policy).filter(([key]) => !tabFlags.includes(key)),
        ),
        tabs: [
          { tab: 'setup' },
          { tab: 'grid', shown: true },
          { tab: 'benchmarks', shown: on('benchmarksMode') },
          { tab: 'behaviors', shown: on('behaviorsMode') },
          { tab: 'contacts', shown: on('contactsMode') },
          { tab: 'calendar', shown: on('scheduleMode') },
          { tab: 'lists', shown: on('listsMode') },
          { tab: 'trends', shown: true },
          { tab: 'reportCards', shown: true },
        ],
      }
    }
    return { ...doc, sections }
  },

  // Version 19 let a score remember what it was marked out of, for the student who sat a
  // shorter version and for a percent entered as the marks that made it.
  //
  // Nothing to do. The field is optional and absent means the column's own total, which is
  // what every score written before it existed already meant, so an untouched version 18
  // document is a correct version 19 one. The version is still bumped, so that an older
  // copy of the app says plainly that it cannot open the file rather than opening it,
  // dropping the field it does not know about, and saving back a column of marks that have
  // quietly been rescaled to a denominator nobody chose.
  18: (doc) => doc,

  // Version 20 gives a gradebook somewhere to record that a row was deliberately taken
  // out, so that a row the other computer has and this one does not can be told from one
  // this computer removed. It also gives it somewhere to write down what each block is
  // doing on each date, which is the lessons map at the foot of this step.
  //
  // Two changes in one version rather than two versions, because version 20 has not
  // shipped: v0.9.3 is a version 19 document, so there is no gradebook anywhere that has
  // been stamped 20 and would therefore skip this step. Once a version has gone out, a map
  // added to it is a map that no migration will ever fill in -- `migrate` runs no step when
  // the stored version already matches -- so the next one after this has to be 21.
  //
  // Empty, and correct empty. A document written before this has no notes because nothing
  // was recording any, and the absence of a note is read exactly as it should be for such
  // a document: nothing here is known to have been removed, so the app falls back to the
  // copy the two last agreed on, which is what it did for every version up to this one.
  //
  // It also gives a block a second answer about who is there. The students' place was
  // already on it; the teacher's own is now beside it, and the other adults in the room are
  // named from a list the class keeps.
  //
  // Recess and a specialist period were the same row before this. Both are the class away
  // from its room, and the one thing that tells them apart is whether the teacher went with
  // them: one is a duty and the other is forty minutes of prep. The aide covering the room
  // while the teacher is at a meeting could not be written down at all -- the class was
  // here, so the block said the teacher was.
  //
  // Every existing block is read the only way an old document honestly can be: the teacher
  // was with the students while the students were in the room, and was not once they had
  // gone. That is right for a lesson, right for a pull-out and wrong for recess -- and it
  // is wrong in the direction a teacher can see on their own week and put right in one
  // press, where the other reading would quietly claim they had supervised every specialist
  // period of the year.
  //
  // No adults are invented and no block names one. There is nothing in an older document to
  // read a name out of, and a step here may not guess -- see the rule at the top of this
  // file. The list arrives empty and the teacher fills it in, which is what version 16 did
  // with the week itself.
  //
  // Compared against 'away' rather than against 'here', so a row whose place is missing or
  // damaged lands on withThem and is then refused by parseGradebook for the field that is
  // actually wrong, rather than being quietly reinterpreted here.
  //
  // adultIds is written out rather than left to the schema's own default, for the reason
  // the rule at the top of this file gives about agreement: two computers upgrading their
  // own copy of one gradebook have to produce the same rows, and a field whose presence
  // depends on whether a document has been through the parser is a field the merge would
  // read as a difference.
  19: (doc) => saidWhereTheTeacherWas(doc),
  // Version 21 says when a day plan, a service requirement and a lesson were last
  // written. All three fields are optional and a version 20 gradebook has none of them,
  // so there is nothing to fill in and nothing already in the document is touched.
  //
  // The version is bumped all the same, and this step is the identity function that
  // records the decision -- the same call version 3 made, and for a sharper reason. Those
  // three maps are keyed by their content rather than by a minted id, so the key a
  // teacher makes by marking the same date again is the key a removal note was written
  // about, and the stamp is the only thing that tells removals.ts the row is newer than
  // the note. A copy of the app that predates the stamp does not reject a document
  // carrying it: it strips the three fields, because these are plain objects, and saves
  // the document back without them. Every one of those rows then reads as undateable, and
  // an undateable row stays removed -- so a day the teacher had just marked again would
  // be swallowed once more, silently, for as long as the note is kept.
  //
  // What the bump buys is the refusal: that copy of the app now says plainly that it
  // cannot open the file.
  20: (doc) => doc,
  // Version 22 lets a block say whether it is added to the planner. The field is optional
  // and missing means it is, so a version 21 gradebook needs nothing filled in and no
  // existing block is rewritten.
  //
  // The bump is for the refusal, as it was at 21. A copy of the app that predates the field
  // strips it from every block it opens, because a block is a plain object, and saves the
  // document back without it -- so recess would quietly come back into Plan. Bumped, that
  // copy says plainly that it cannot open the file instead.
  21: (doc) => doc,
  // Version 23 lets a category say whether work filed under it counts toward the grade.
  // The field is optional and missing means it counts, so a version 22 gradebook needs
  // nothing filled in and no existing category is rewritten.
  //
  // The bump is for the refusal, as it was at 21 and 22. A copy of the app that predates
  // the field strips it from every category it opens and saves the document back without
  // it, so work a teacher had set aside would quietly come back into every grade.
  22: (doc) => doc,
  // Version 24 has one kind of standard. A standard used to say whether it was a standard
  // or a group, and a group could not be tagged on work or given a level; now every row is
  // a standard, any of them can hold others, and work tagged under one counts for it. A
  // standard may also go without a code.
  //
  // Nothing is rewritten. A row that says `kind: 'group'` is left saying so here, and the
  // schema, which no longer has the field, drops it when the document is parsed -- from
  // the copy on this computer and from the ancestor the merge compares against alike, so
  // the two still agree. Taking the field off in this step would be a rewrite of rows
  // that are already there, which the rule at the top of this file forbids.
  //
  // The bump is for the refusal. A copy of the app that predates this would read a
  // standard with no code, or work tagged with what it still takes for a group, as a
  // damaged gradebook; bumped, it says plainly that it cannot open the file instead.
  23: (doc) => doc,
  // Version 25 lets a benchmark say that a lower score is the better one, and that its
  // score is a time. Both fields are optional and missing means higher is better and a
  // plain number, so a version 24 gradebook needs nothing filled in and no existing
  // benchmark is rewritten.
  //
  // The bump is for the refusal, as it was at 21 to 23. A copy of the app that predates
  // the fields strips them from every benchmark it opens and saves the document back
  // without them, so a timed measure would quietly go back to coloring its fastest
  // students red and showing a mile as 462.
  24: (doc) => doc,
  // Version 26 lets a class go without a grade level. Every version 25 class has one, so
  // nothing needs filling in and no existing class is rewritten.
  //
  // The bump is for the refusal, as it was at 21 to 25. A copy of the app that predates
  // this reads a class with no grade level as a damaged gradebook; bumped, it says plainly
  // that it cannot open the file instead.
  25: (doc) => doc,
}

// Version 19 to 20, as its own function so that the legacy rescue can run it too.
//
// legacy.ts stamps the current version itself, so migrate() runs no steps after it and
// that file has to carry out by hand whatever the schema now requires. It already does
// that for migrations 9 and 17. This step is the third, and the one that cannot be left
// out: `teacher` is required with no default, so a rescued document holding a block
// without it does not open at all, and a day plan still using the third shape fails the
// union while the dates it stood for are never taken off the blocks -- which is a field
// trip coming back as a full timetable.
//
// Shared rather than copied, because a copy is what goes stale. The tab bars above are
// written out in legacy.ts on purpose -- migration 17's answer must not change when a
// later release adds a tab -- but nothing here is like that: this is a fixed rewriting of
// rows that either have the fields or do not.
export function saidWhereTheTeacherWas(doc: Record<string, unknown>): Record<string, unknown> {
  {
    const timeBlocks: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(asRecord(doc['timeBlocks']))) {
      const block = asRecord(raw)
      timeBlocks[id] = {
        ...block,
        // Filled in only where the block does not already answer, and the same for the two
        // maps below. A step must add what is missing rather than overwrite what is there:
        // a document that already carries an answer reaches this step whenever a copy is
        // read back through the migrations to work out what two computers last agreed on,
        // and a step that rewrote those answers would report that side as having changed.
        teacher: block['teacher'] ?? (block['place'] === 'away' ? 'notWithThem' : 'withThem'),
        adultIds: block['adultIds'] ?? [],
      }
    }

    // And the third day shape goes, with every date that used it taken off the blocks
    // instead -- which is what the shape was a shorthand for.
    //
    // "Not meeting" emptied a date the school ran on. Against an ordinary date with every
    // block taken off it, it spent the rotation's turn the same way and counted towards
    // the minutes the same way, so the two are the same day recorded twice. Turning one
    // into the other is therefore not a change to what the document means, as long as the
    // blocks really do come off: left as an ordinary date, a field trip day would open
    // with a full timetable on it and a teacher would find a week they never taught.
    //
    // The date goes on every block the class has rather than only the ones that fall on
    // it. Working out which those are needs the rotation, the day plans and the whole
    // recurrence rule, which is domain reasoning a step must not carry -- and it is not
    // needed, because a date a block never lands on is a date the resolver never asks
    // about. The list is longer than it has to be and says exactly the same thing.
    const emptiedOn = new Map<string, Set<string>>()
    for (const raw of Object.values(asRecord(doc['dayPlans']))) {
      const plan = asRecord(raw)
      const shape = asRecord(plan['shape'])
      if (shape['kind'] !== 'notMeeting') continue
      const sectionId = typeof plan['sectionId'] === 'string' ? plan['sectionId'] : ''
      const date = typeof plan['date'] === 'string' ? plan['date'] : ''
      if (sectionId === '' || date === '') continue
      const dates = emptiedOn.get(sectionId) ?? new Set<string>()
      dates.add(date)
      emptiedOn.set(sectionId, dates)
    }

    const dayPlans: Record<string, unknown> = {}
    for (const [key, raw] of Object.entries(asRecord(doc['dayPlans']))) {
      const plan = asRecord(raw)
      const shape = asRecord(plan['shape'])
      // The row itself stays, because the note on it is the teacher's own words about the
      // date -- "Field trip to the aquarium" is the whole of what that day was.
      dayPlans[key] =
        shape['kind'] === 'notMeeting' ? { ...plan, shape: { kind: 'asUsual' } } : plan
    }

    const emptied: Record<string, unknown> = {}
    for (const [id, raw] of Object.entries(timeBlocks)) {
      const block = asRecord(raw)
      const sectionId = typeof block['sectionId'] === 'string' ? block['sectionId'] : ''
      const dates = emptiedOn.get(sectionId)
      if (dates === undefined) {
        emptied[id] = block
        continue
      }
      const when = asRecord(block['when'])
      const except = Array.isArray(when['except']) ? (when['except'] as unknown[]) : []
      const already = new Set(except.filter((d): d is string => typeof d === 'string'))
      for (const date of dates) already.add(date)
      emptied[id] = { ...block, when: { ...when, except: [...already].sort() } }
    }

    return {
      ...doc,
      removals: doc['removals'] ?? {},
      timeBlocks: emptied,
      dayPlans,
      adults: doc['adults'] ?? {},
      // What a class files its columns under. Empty, and no column gains one: there is
      // nothing in an older document to read a category out of, and a step may not guess.
      // The same ?? as the maps above, and for the same reason -- a copy read back through
      // the migrations must come out unchanged where it already has an answer.
      listCategories: doc['listCategories'] ?? {},
      // What one block is doing on one date. Empty, and nothing older is read into it:
      // a block's note is about the block on every date it falls on and a day's note is
      // about the whole day, so neither is a plan for one meeting, and a step that
      // guessed otherwise would scatter one sentence across forty Tuesdays.
      //
      // The same `??` as the maps above, and for the same reason.
      lessons: doc['lessons'] ?? {},
    }
  }
}

// One grading period's report. Derived rather than generated, for the reason copyId is.
function reportIdFor(termId: string): string {
  return `report-${termId}`
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

// One grading period's copy for one class. Derived rather than generated, because two
// computers upgrading the same gradebook separately must agree on every id they write.
function copyId(termId: string, sectionId: string): string {
  return `${termId}-${sectionId}`
}

const emptyBenchmarks = { benchmarks: {}, benchmarkWindows: {}, benchmarkResults: {} }

const emptyBehaviors = { behaviors: {}, antecedents: {}, behaviorRecords: {} }

const emptyContacts = { contactMethods: {}, contactRecords: {} }

// Every map version 16 added, and the count is the thing to check rather than the names:
// serviceMinutes was left out when this was written, so a genuine version 15 document
// upgraded without it and then failed to parse, because the shape requires the key and
// nothing fills it in. A teacher on the previous release met the backup screen instead of
// their year, which is the one outcome the version bump exists to prevent.
const emptySchedule = {
  rotations: {},
  timeBlocks: {},
  pullouts: {},
  serviceMinutes: {},
  dayPlans: {},
}

const emptyLists = { lists: {}, listOptions: {}, listEntries: {} }

// The five flags version 18 replaced with a class's tab bar. Named here so the step that
// drops them and the step that reads them cannot fall out of step with each other.
const tabFlags: readonly string[] = [
  'benchmarksMode',
  'behaviorsMode',
  'contactsMode',
  'scheduleMode',
  'listsMode',
]

// Version 2 was reshaped while it was on one tester's machine and nobody else's.
//
// The first version 2 made every sitting of a screener its own benchmark, pointing at a
// separate benchmarkScales entity. That turned out to be the wrong shape: a teacher sets
// up one test and records it several times across the year, so the test is now the
// benchmark and each sitting is a window under it, with the ranges on the test and
// overridable per window.
//
// Rather than carry a reader for a shape that existed for one afternoon, a document
// written by that build has its benchmarks dropped and everything else left exactly as it
// is. benchmarkScales is the fingerprint: only the old shape ever wrote it. Deliberately
// lossy, and safe to delete once that tester has opened the app again.
function dropFirstDraftBenchmarks(doc: Record<string, unknown>): Record<string, unknown> {
  if (!('benchmarkScales' in doc)) return doc
  const next: Record<string, unknown> = { ...doc, ...emptyBenchmarks }
  delete next['benchmarkScales']
  return next
}

// Brings a raw stored or imported document up to the current schema version. Does
// not validate the result; parseGradebook does that next.
export function migrate(raw: unknown): Result<unknown, PersistenceError> {
  if (!isRecord(raw)) {
    return err(new PersistenceError('invalid', storage.version.notAGradebook))
  }
  const version = raw['schemaVersion']
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return err(new PersistenceError('invalid', storage.version.noVersion))
  }
  if (version > SCHEMA_VERSION) {
    return err(new PersistenceError('newerVersion', storage.version.tooNew))
  }
  let doc: Record<string, unknown> = dropFirstDraftBenchmarks(raw)
  for (let v = version; v < SCHEMA_VERSION; v += 1) {
    const step = migrations[v]
    if (step === undefined) {
      return err(
        new PersistenceError('invalid', storage.version.tooOld, [storage.version.tooOldFix]),
      )
    }
    doc = { ...step(doc), schemaVersion: v + 1 }
  }
  return ok(doc)
}
