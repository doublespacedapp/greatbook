import { emptyEntityMaps } from '@/domain/defaults'
import { SCHEMA_VERSION } from '@/domain/schema'

import { saidWhereTheTeacherWas } from './migrations'

// Gradebooks saved before a class owned what it teaches with. In the old shape,
// subjects, standards, categories, and scales belonged to the whole gradebook, a
// class listed the subjects it was allowed to use, and a class's grading policy
// carried a rule for combining scores on a standard. One pass converts such a
// document: every class takes its own copy of all four, and everything that pointed
// at a shared copy is repointed at the class's own.
//
// This exists to rescue documents written during development. Once no such document
// can still be open in a browser, delete this file and its call in indexeddb.ts.

type Doc = Record<string, unknown>

const OWNED = [
  ['subjects', 'sub'],
  ['standards', 'std'],
  ['categories', 'cat'],
  ['scales', 'scl'],
] as const

function isRecord(value: unknown): value is Doc {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// True when anything a class should own is still shared by the gradebook.
//
// Recognized by shape rather than by version number. The old shape numbered itself 4
// and the current one is 1, so "not the current number" cannot tell an old document
// apart from one written by a future version of the app -- and treating a future
// document as old would stamp today's version onto it and reparse it, quietly
// discarding whatever the newer app added. A version a migration cannot place is
// refused in migrate(); this decides only whether the old shape is present.
export function isLegacyDocument(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  const sections = raw['sections']
  if (!isRecord(sections)) return false
  // A class that lists the subjects it may use, or carries a rule for combining
  // scores on a standard, is from the old shape. Both survive in a gradebook whose
  // owned maps are all still empty, which the entity check below cannot see.
  for (const section of Object.values(sections)) {
    if (!isRecord(section)) continue
    if (Array.isArray(section['subjectIds'])) return true
    const policy = section['gradingPolicy']
    if (isRecord(policy) && policy['standardAggregation'] !== undefined) return true
  }
  for (const [key] of OWNED) {
    const map = raw[key]
    if (!isRecord(map)) continue
    for (const entity of Object.values(map))
      if (isRecord(entity) && typeof entity['sectionId'] !== 'string') return true
  }
  return false
}

export function upgradeLegacyDocument(raw: Doc): Doc {
  const doc = structuredClone(raw)
  // Fields set to undefined along the way are dropped by this round trip, which is
  // also what a stored document goes through.
  const withoutUndefined = (value: Doc): Doc => JSON.parse(JSON.stringify(value)) as Doc
  const sections = doc['sections']
  // A document with no classes to convert. It still gets the maps and the row work, for
  // the reason the main return does: this stamps the current version, so nothing after it
  // will supply what the schema now requires.
  if (!isRecord(sections))
    return saidWhereTheTeacherWas({
      ...emptyEntityMaps,
      ...doc,
      schemaVersion: SCHEMA_VERSION,
    })

  const owned: Record<(typeof OWNED)[number][0], Doc> = {
    subjects: {},
    standards: {},
    categories: {},
    scales: {},
  }
  // Per class: the old shared id, and the copy that class now owns.
  const copies = new Map<string, Map<string, string>>()

  for (const [sectionId, section] of Object.entries(sections)) {
    if (!isRecord(section)) continue
    const mine = new Map<string, string>()
    copies.set(sectionId, mine)

    // A class that named the subjects it taught keeps only those.
    const listed = section['subjectIds']
    const wanted = Array.isArray(listed) && listed.length > 0 ? new Set(listed) : undefined

    for (const [key, prefix] of OWNED) {
      const source = doc[key]
      if (!isRecord(source)) continue
      for (const [id, entity] of Object.entries(source)) {
        if (!isRecord(entity)) continue
        if (key === 'subjects' && wanted !== undefined && !wanted.has(id)) continue
        const copyId = `${prefix}-${sectionId}-${id}`
        mine.set(id, copyId)
        owned[key][copyId] = { ...entity, id: copyId, sectionId }
      }
    }

    // Within a class, a standard's parent and subject are that class's copies.
    for (const copyId of mine.values()) {
      const standard = owned.standards[copyId]
      if (!isRecord(standard)) continue
      repoint(standard, 'parentStandardId', mine, 'drop')
      repoint(standard, 'subjectId', mine, 'keep')
    }

    const policy = section['gradingPolicy']
    if (isRecord(policy)) {
      delete policy['standardAggregation']
      repoint(policy, 'letterScaleId', mine, 'drop')
      repoint(policy, 'masteryScaleId', mine, 'drop')
    }
    delete section['subjectIds']
  }

  const assignments = doc['assignments']
  if (isRecord(assignments)) {
    for (const assignment of Object.values(assignments)) {
      if (!isRecord(assignment)) continue
      const sectionId = assignment['sectionId']
      const mine = typeof sectionId === 'string' ? copies.get(sectionId) : undefined
      if (mine === undefined) continue
      repoint(assignment, 'subjectId', mine, 'keep')
      repoint(assignment, 'categoryId', mine, 'keep')
      const standardIds = assignment['standardIds']
      if (Array.isArray(standardIds))
        assignment['standardIds'] = standardIds
          .map((id) => (typeof id === 'string' ? mine.get(id) : undefined))
          .filter((id) => id !== undefined)
      const scoreType = assignment['scoreType']
      if (isRecord(scoreType)) repoint(scoreType, 'scaleId', mine, 'keep')
    }
  }

  // Benchmarks name a subject and tag standards, exactly as assignments do, so they are
  // repointed at the copies their own class owns. A document old enough to need this
  // conversion has none, but one converted and then written by a later app does.
  const benchmarks = doc['benchmarks']
  if (isRecord(benchmarks)) {
    for (const benchmark of Object.values(benchmarks)) {
      if (!isRecord(benchmark)) continue
      const sectionId = benchmark['sectionId']
      const mine = typeof sectionId === 'string' ? copies.get(sectionId) : undefined
      if (mine === undefined) continue
      repoint(benchmark, 'subjectId', mine, 'keep')
      const standardIds = benchmark['standardIds']
      if (Array.isArray(standardIds))
        benchmark['standardIds'] = standardIds
          .map((id) => (typeof id === 'string' ? mine.get(id) : undefined))
          .filter((id) => id !== undefined)
    }
  }

  // A block that teaches a subject names it, so it is repointed for the reason a benchmark
  // is. Same caveat as above: a document old enough to need this conversion has no
  // schedule at all, but one converted and then written by a later app does.
  const timeBlocks = doc['timeBlocks']
  if (isRecord(timeBlocks)) {
    for (const block of Object.values(timeBlocks)) {
      if (!isRecord(block)) continue
      const sectionId = block['sectionId']
      const mine = typeof sectionId === 'string' ? copies.get(sectionId) : undefined
      if (mine === undefined) continue
      // Whenever it names one, rather than when it is a block "of kind subject". A topic used
      // to be one of three cases behind a `kind`, and this asked for that tag; it is now an
      // optional subject beside an optional activity, so the tag is gone and the question is
      // simply whether there is a subject to repoint. Asking the old way silently stopped
      // repointing anything, which left every block pointing at the subject its class had
      // before the split -- and a document that will not open.
      const topic = block['topic']
      if (isRecord(topic) && typeof topic['subjectId'] === 'string')
        repoint(topic, 'subjectId', mine, 'keep')
    }
  }

  repointReportCards(doc, copies, owned.subjects)
  repointCardsAtReports(doc)

  // Every entity map, empty where the document has none -- the document's own rows win,
  // because `doc` is spread after.
  //
  // Needed because this stamps the current version, so the migrations never see what comes
  // out of here and cannot add them: a rescued document goes straight to parseGradebook,
  // which asks for every map the schema names. Naming the four schedule maps here by hand
  // left out serviceMinutes and all three list maps, along with benchmarks, behaviors and
  // contacts, so a document genuinely from the old shape gained thirteen fewer maps than
  // it needed and would not open. Sharing one constant with createEmptyGradebook is what
  // stops that recurring: a map added to the schema fails to typecheck there until it is
  // named, and this path gains it in the same edit.
  return withoutUndefined({
    // Where the teacher was on each block, and the third day shape taken off the dates
    // that used it. Migration 19's own work, run here for the reason the tab bars below
    // are built here: this stamps the current version, so no step ever sees a rescued
    // document. Without it a rescued document carrying a schedule does not open at all --
    // `teacher` is required and has no default -- and a day the class was not meeting
    // comes back with a full timetable on it.
    //
    // Run before the maps are spread rather than after, so that what it produces is what
    // the rest of this object is built on.
    ...saidWhereTheTeacherWas({
      ...emptyEntityMaps,
      ...doc,
    }),
    // Every class's tab bar, for the reason the four maps above are here: this stamps the
    // current version, so migration 17 never sees a rescued document and cannot build the
    // bar that the schema now requires of every class.
    sections: withTabBars(doc['sections']),
    subjects: owned.subjects,
    standards: owned.standards,
    categories: owned.categories,
    scales: owned.scales,
    schemaVersion: SCHEMA_VERSION,
  })
}

// Every class given the bar its five old flags describe, in the order the bar stood in
// when those flags were replaced. Written out rather than read from the tab registry, so
// that a tab added in some later release does not change what a rescued document becomes
// -- the rule migration 17 follows, and for the same reason.
function withTabBars(value: unknown): Doc {
  if (!isRecord(value)) return {}
  const out: Doc = {}
  for (const [id, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue
    // A class that already has one keeps it. A rescued document is not always as old as
    // this function's name suggests -- the check that sends one here is a shape, not a
    // version -- so a class may arrive with a bar its teacher arranged, and rebuilding it
    // from flags that are no longer there would flatten it back to the defaults.
    if (Array.isArray(raw['tabs']) && raw['tabs'].length > 0) {
      out[id] = raw
      continue
    }
    const policy = raw['gradingPolicy']
    const flags = isRecord(policy) ? policy : {}
    const on = (flag: string): boolean => flags[flag] === true
    out[id] = {
      ...raw,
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
  return out
}

// A report card names subjects, and those ids moved with everything else. A card
// belongs to a student, who may sit in more than one class, so each entry is matched
// through the classes that student is enrolled in.
function repointReportCards(doc: Doc, copies: Map<string, Map<string, string>>, subjects: Doc) {
  const reportCards = doc['reportCards']
  if (!isRecord(reportCards)) return
  const sectionsOf = new Map<string, string[]>()
  const enrollments = doc['enrollments']
  if (isRecord(enrollments)) {
    for (const enrollment of Object.values(enrollments)) {
      if (!isRecord(enrollment)) continue
      const studentId = enrollment['studentId']
      const sectionId = enrollment['sectionId']
      if (typeof studentId !== 'string' || typeof sectionId !== 'string') continue
      sectionsOf.set(studentId, [...(sectionsOf.get(studentId) ?? []), sectionId])
    }
  }
  for (const [id, card] of Object.entries(reportCards)) {
    if (!isRecord(card)) continue
    const studentId = card['studentId']
    const inSections = typeof studentId === 'string' ? (sectionsOf.get(studentId) ?? []) : []
    const entries = card['subjects']
    if (!Array.isArray(entries)) continue
    const kept = entries.filter((entry) => {
      if (!isRecord(entry)) return false
      const subjectId = entry['subjectId']
      if (typeof subjectId !== 'string') return false
      for (const sectionId of inSections) {
        const mapped = copies.get(sectionId)?.get(subjectId)
        if (mapped !== undefined && subjects[mapped] !== undefined) {
          entry['subjectId'] = mapped
          return true
        }
      }
      return false
    })
    if (kept.length === 0 && card['overallComment'] === undefined) reportCards[id] = undefined
    else card['subjects'] = kept
  }
}

// Points a field at the copy the class owns. 'drop' removes a field whose target did
// not come along; 'keep' leaves the old value for the schema to reject loudly.
function repoint(
  entity: Doc,
  field: string,
  copies: Map<string, string>,
  missing: 'drop' | 'keep',
) {
  const value = entity[field]
  if (typeof value !== 'string') return
  const mapped = copies.get(value)
  if (mapped !== undefined) entity[field] = mapped
  else if (missing === 'drop') entity[field] = undefined
}

// A card named a grading period before reports existed. Turn every period into a report of
// the same name over the same dates, and point each card at the one its period became.
//
// The numbered migrations do exactly this at version 10, and this file has to do it again
// because a rescued document never passes through them: upgradeLegacyDocument stamps the
// current version itself. A file old enough to have the shared-subject shape is old enough
// to have cards that name a period, so without this a teacher's rescued gradebook would
// come back with every card refused.
//
// The ids match the migration's, `report-<termId>`, so the same file rescued here and
// upgraded there arrives identical.
function repointCardsAtReports(doc: Doc): void {
  const reportCards = doc['reportCards']
  if (!isRecord(reportCards)) return
  const old = Object.values(reportCards).some(
    (card) => isRecord(card) && typeof card['termId'] === 'string',
  )
  if (!old) return

  const terms = isRecord(doc['terms']) ? doc['terms'] : {}
  const reports = isRecord(doc['reports']) ? { ...doc['reports'] } : {}
  for (const [termId, term] of Object.entries(terms)) {
    if (!isRecord(term)) continue
    const id = `report-${termId}`
    reports[id] ??= {
      id,
      sectionId: term['sectionId'],
      name: term['name'],
      startDate: term['startDate'],
      endDate: term['endDate'],
      // What a card has always shown. Written out rather than taken from the defaults, so
      // that changing what a new report starts with never changes a rescued file.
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

  for (const card of Object.values(reportCards)) {
    if (!isRecord(card)) continue
    const termId = card['termId']
    if (typeof termId !== 'string') continue
    card['reportId'] = `report-${termId}`
    card['termId'] = undefined
  }
  doc['reports'] = reports
}
