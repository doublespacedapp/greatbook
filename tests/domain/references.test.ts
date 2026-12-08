import { describe, expect, it } from 'vitest'

import { calendarDate, instant } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { lessonKey, newId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'
import { type EntityMapName, type Gradebook, ENTITY_MAPS, REFERENCES } from '@/domain/schema'

// The reference table says which rows point at which other rows, and the merge repairs
// what a union of two copies would otherwise leave dangling. If the table drifts from what
// the schema enforces, the merge either repairs something nobody minds or -- far worse --
// fails to repair something that makes a gradebook refuse to open.
//
// Every entry is exercised against a real document, and no writer is needed to do it: an
// entry can already find the id a row points at, so taking that row's target out of the
// document produces exactly the dangling reference the entry describes.
//
// What is asserted is the path of the complaint, not merely that there was one. Removing a
// class breaks everything that names it at once, so "the document was refused" would be
// satisfied by some other rule entirely -- which is how the four references the schema
// does not check first looked as though it did.

type Rows = Record<string, unknown>

const at = instant('2026-09-01T00:00:00.000Z')

// The fixtures leave parts of the schema unused: nobody has imported a framework, no work
// is marked against levels, and there are no report cards. Those rows are added here
// rather than to the fixtures, which other tests read and compare against.
function alsoTheRarerRows(gb: Gradebook): Gradebook {
  const subject = Object.values(gb.subjects)[0]
  const student = Object.values(gb.students)[0]
  const masteryScale = Object.values(gb.scales).find((s) => s.kind === 'mastery')
  const assignment = Object.values(gb.assignments).find((a) => a.subjectId === subject?.id)
  // A block to hang a plan on, and a standard for the plan to name.
  const block = Object.values(gb.timeBlocks)[0]
  const standard = Object.values(gb.standards).find((x) => x.parentStandardId !== undefined)
  if (
    subject === undefined ||
    student === undefined ||
    masteryScale === undefined ||
    assignment === undefined ||
    block === undefined ||
    standard === undefined
  )
    throw new Error(
      'the fixture is missing a subject, a student, a mastery scale, work, a block or a standard',
    )

  const planned = lessonKey(block.id, '2026-09-08')
  const frameworkId = newId.framework()
  const reportId = newId.report()
  const cardId = newId.reportCard()

  return {
    ...gb,
    frameworks: {
      ...gb.frameworks,
      [frameworkId]: {
        id: frameworkId,
        name: 'State standards',
        importedAt: at,
      },
    },
    // A standard that came from that framework, so source has somewhere to point.
    standards: {
      ...gb.standards,
      ...Object.fromEntries(
        Object.entries(gb.standards)
          .slice(0, 1)
          .map(([id, standard]) => [
            id,
            { ...standard, source: { frameworkId, externalId: 'RL.3.1' } },
          ]),
      ),
    },
    // Work marked against levels, so scoreType has a scale to name. Its marks go, because
    // a points score is out of range once the work is read against a scale.
    assignments: {
      ...gb.assignments,
      [assignment.id]: {
        ...assignment,
        scoreType: { kind: 'masteryLevel' as const, scaleId: masteryScale.id },
      },
    },
    scores: Object.fromEntries(
      Object.entries(gb.scores).filter(([, score]) => score.assignmentId !== assignment.id),
    ),
    reports: {
      ...gb.reports,
      [reportId]: {
        id: reportId,
        sectionId: subject.sectionId,
        name: 'Autumn report',
        startDate: '2026-09-01',
        endDate: '2026-12-18',
        includes: {},
        sortOrder: 0,
      },
    },
    // Finalized, with the frozen account a printed card carries, because that account
    // names standards and a card a parent already has must go on saying what it said.
    reportCards: {
      ...gb.reportCards,
      [cardId]: {
        id: cardId,
        studentId: student.id,
        reportId,
        subjects: [
          {
            subjectId: subject.id,
            computed: {
              subjectId: subject.id,
              name: subject.name,
              grade: { percent: 0.8, earned: 40, possible: 50 },
              standards: Object.values(gb.standards)
                .filter((s) => s.subjectId === subject.id && s.parentStandardId !== undefined)
                .slice(0, 1)
                .map((s) => ({ standardId: s.id, percent: 0.8, evidenceCount: 3 })),
            },
          },
        ],
        finalizedAt: at,
        updatedAt: at,
      },
    },
    // A plan for one meeting of that block, so that all four edges out of a lesson are
    // pointed along by a row in a document that parses. Nothing in the fixtures plans
    // anything, so without this the table would carry four entries the test below could
    // say nothing about.
    lessons: {
      ...gb.lessons,
      [planned]: {
        key: planned,
        sectionId: block.sectionId,
        timeBlockId: block.id,
        date: calendarDate('2026-09-08'),
        objective: 'What the block is for',
        standardIds: [standard.id],
        assignmentIds: [assignment.id],
        createdAt: at,
      },
    },
  } as Gradebook
}

function documents(): Gradebook[] {
  return [alsoTheRarerRows(buildSecondaryGradebook()), alsoTheRarerRows(buildElementaryGradebook())]
}

// A row that really does point at something through this reference, in a document that
// parses before anything is taken out of it.
function findOnePointing(reference: (typeof REFERENCES)[number]) {
  for (const gb of documents()) {
    for (const [rowId, row] of Object.entries(gb[reference.from] as Rows)) {
      const present = reference
        .idsIn(row)
        .filter((id) => Object.hasOwn(gb[reference.to] as Rows, id))
      const pointsAt = present[0]
      if (pointsAt !== undefined) return { gb, rowId, pointsAt }
    }
  }
  return undefined
}

function withoutRow(gb: Gradebook, map: keyof Gradebook, id: string): unknown {
  const rows = Object.fromEntries(Object.entries(gb[map] as Rows).filter(([rowId]) => rowId !== id))
  return { ...gb, [map]: rows }
}

describe('the reference table', () => {
  it('starts from documents that are themselves valid', () => {
    for (const gb of documents()) expect(parseGradebook(gb).isOk()).toBe(true)
  })

  for (const reference of REFERENCES) {
    const named = `${reference.from}.${reference.field} -> ${reference.to}`

    describe(named, () => {
      it('is exercised by a document', () => {
        // A reference nothing points through is a reference the test below proves nothing
        // about, and it would sit in the table untested for as long as that stayed true.
        expect(findOnePointing(reference)).toBeDefined()
      })

      it('is complained about at the path it says, or not at all', () => {
        const found = findOnePointing(reference)
        if (found === undefined) return

        const parsed = parseGradebook(withoutRow(found.gb, reference.to, found.pointsAt))
        const complaints = parsed.isErr() ? parsed.error.issues.map((i) => i.path) : []

        expect(complaints.includes(`${reference.from}.${found.rowId}.${reference.field}`)).toBe(
          reference.refused,
        )
      })
    })
  }

  it('has no two entries describing the same reference', () => {
    const named = REFERENCES.map((r) => `${r.from}.${r.field} -> ${r.to}`)

    expect([...new Set(named)].sort()).toEqual([...named].sort())
  })
})

// Which row a complaint is about, from the path the schema reports.
//
// The path is the map, then the row's id, then where on the row -- but ids contain dots and
// a score's key contains a colon, so it cannot be split on punctuation. It is resolved
// against the ids the document actually holds instead, which is exact.
function whatTheComplaintIsAbout(
  gb: Gradebook,
  path: string,
): { map: EntityMapName; rowId: string; field: string } | undefined {
  const cut = path.indexOf('.')
  if (cut < 0) return undefined
  const map = path.slice(0, cut)
  if (!(ENTITY_MAPS as readonly string[]).includes(map)) return undefined
  const rest = path.slice(cut + 1)
  // The longest id that fits, not the first. A standard's id ends in its code, so the
  // document holds both "…-4.NBT" and "…-4.NBT.A.1", and taking the shorter one leaves
  // "A.1.subjectId" as the field -- a reference that looks missing and is not. This is the
  // lossy-path trap the table's own header warns about, met in the first thing that read
  // one back.
  const rowId = Object.keys(gb[map as EntityMapName] as Rows)
    .filter((id) => rest === id || rest.startsWith(`${id}.`))
    .sort((a, b) => b.length - a.length)[0]
  if (rowId === undefined) return undefined
  return {
    map: map as EntityMapName,
    rowId,
    field: rest === rowId ? '' : rest.slice(rowId.length + 1),
  }
}

describe('the reference table covers every reference the schema enforces', () => {
  // The tests above are generated from the table, so a missing entry means fewer tests
  // rather than a failure -- five entries could be deleted with the whole suite green,
  // which is exactly the drift this table's header calls its whole risk.
  //
  // This asks the other way round, and asks the schema rather than a person: take a row
  // out, read what it complains about, and insist the table already knew. Nothing here is
  // written by hand, so it cannot be out of date.
  it('knows about every complaint that taking a row out produces', () => {
    const gb = aGradebookWithSomethingEverywhere()
    expect(parseGradebook(gb).isOk()).toBe(true)

    const missing: string[] = []
    let checked = 0

    for (const emptied of ENTITY_MAPS) {
      const rows = Object.keys(gb[emptied])
      for (const gone of rows.slice(0, 2)) {
        const parsed = parseGradebook(withoutRow(gb, emptied, gone))
        if (parsed.isOk()) continue
        for (const issue of parsed.error.issues) {
          const about = whatTheComplaintIsAbout(gb, issue.path)
          // A complaint with no row behind it is one of the schema's own key checks, which
          // is not about a reference at all.
          if (about === undefined || about.field === '') continue
          checked += 1
          const known = REFERENCES.some(
            (r) => r.from === about.map && r.to === emptied && r.field === about.field,
          )
          if (!known) missing.push(`${about.map}.${about.field} -> ${emptied}`)
        }
      }
    }

    expect([...new Set(missing)]).toEqual([])
    // And it really did find complaints to check, rather than none.
    expect(checked).toBeGreaterThan(20)
  })
})

// A finalized card names standards twice over: on its own lines, and on each frozen
// benchmark as the lines it was drawn under. Both are the card's reference to a standard,
// so a standard that two computers each made and a merge brings together has to be
// repointed in both places, or the benchmark is left under a line the card no longer has.
describe('a finalized card names the standards its benchmarks were drawn under', () => {
  const reference = REFERENCES.find((r) => r.from === 'reportCards' && r.to === 'standards')
  const card = () => {
    const gb = documents()
      .flatMap((d) => Object.values(d.reportCards))
      .find((c) => c.subjects.some((s) => (s.computed?.standards.length ?? 0) > 0))
    if (gb === undefined) throw new Error('a document has a finalized card')
    return gb
  }

  it('counts them among what the card points at, and repoints them with the lines', () => {
    if (reference === undefined) throw new Error('the table has the reference')
    const plain = card()
    const line = plain.subjects.flatMap((s) => s.computed?.standards ?? [])[0]?.standardId
    if (line === undefined) throw new Error('the card has a line')
    const other = newId.standard()
    const withBenchmark = {
      ...plain,
      subjects: plain.subjects.map((s) =>
        s.computed === undefined
          ? s
          : {
              ...s,
              computed: {
                ...s.computed,
                benchmarks: [
                  { name: 'ORF', standardIds: [line, other], sittings: [] },
                  { name: 'Untagged', sittings: [] },
                ],
              },
            },
      ),
    }

    const ids = reference.idsIn(withBenchmark)
    expect([...ids].sort()).toEqual([line, other].sort())

    const moved = newId.standard()
    const after = reference.replace(withBenchmark, line, moved) as typeof withBenchmark
    const frozen = after.subjects.flatMap((s) => s.computed?.benchmarks ?? [])
    expect(frozen[0]?.standardIds).toEqual([moved, other])
    // One frozen before tags were kept stays without them.
    expect(frozen[1]).toEqual({ name: 'Untagged', sittings: [] })
    expect(after.subjects.flatMap((s) => s.computed?.standards ?? [])[0]?.standardId).toBe(moved)
  })
})
