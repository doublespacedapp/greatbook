import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { bandsFor, benchmarkResultFor, windowsForBenchmark } from '@/domain/compute'
import { instant } from '@/domain/dates'
import { createEmptyGradebook } from '@/domain/defaults'
import { GradebookBuilder } from '@/domain/fixtures'
import type { SectionId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { BenchmarkBand, Gradebook } from '@/domain/schema'
import {
  ALL_PARTS,
  type ClassBundle,
  type ClassParts,
  deserializeClass,
  extractClass,
  insertClass,
  serializeClass,
} from '@/domain/transfer'

// A benchmark travels the same way an assignment does: with a duplicate, into a template
// file, and back out of one somewhere that shares none of its ids. A test left pointing at
// the gradebook it came from is a reference the schema rejects, and the app writes without
// validating, so it would surface as a gradebook that cannot be opened the next morning.
const at = instant('2026-10-01T00:00:00.000Z')

const testBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0, color: '#e34948' },
  { label: 'Below', minScore: 40, color: '#eb6834' },
  { label: 'At', minScore: 70, color: '#1baf7a' },
]
const springBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0 },
  { label: 'Below', minScore: 70 },
  { label: 'At', minScore: 87 },
]

function source() {
  const b = new GradebookBuilder('src', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  const term = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const standard = b.standard(reading, 'RF.2.4', 'Read with fluency')
  const category = b.category('Classwork')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(section, [ana, ben])
  b.assignment({
    section,
    term,
    subject: reading,
    title: 'Fluency check',
    dueDate: '2026-09-20',
    points: 10,
    category,
    standards: [standard],
  })
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands: testBands,
    unit: 'wcpm',
    max: 200,
    standards: [standard],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  const spring = b.benchmarkWindow(orf, 'Spring', '2027-05-02', springBands)
  b.benchmarkResult(ana, autumn, 52)
  b.benchmarkResult(ana, spring, 91)
  b.benchmarkResult(ben, autumn, 80)
  return { gb: b.build(), sectionId: section.id, orf, autumn, spring, ana }
}

function emptyGradebook() {
  return createEmptyGradebook({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
}

// The bundle goes out through a file and comes back, which is what an export and an
// import actually are, and it shares no object with where it came from.
function throughAFile(
  gb: Gradebook,
  sectionId: SectionId,
  parts: ClassParts = ALL_PARTS,
): ClassBundle {
  const bundle = extractClass(gb, sectionId, parts, at)
  if (bundle === undefined) throw new Error('nothing extracted')
  const reread = deserializeClass(serializeClass(bundle))
  if (reread.isErr()) throw new Error(reread.error.message)
  return reread.value
}

function landed(into: Gradebook, bundle: ClassBundle, parts: ClassParts = ALL_PARTS) {
  let sectionId: SectionId | undefined
  const next = produce(into, (d) => {
    sectionId = insertClass(d, bundle, { name: 'Landed', parts }, at)
  })
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  if (sectionId === undefined) throw new Error('nothing inserted')
  return { gb: parsed._unsafeUnwrap(), sectionId }
}

describe('a benchmark through an export and an import', () => {
  it('arrives whole, with its ranges and sittings', () => {
    const { gb, sectionId } = source()
    const bundle = throughAFile(gb, sectionId)
    const { gb: next, sectionId: newSection } = landed(emptyGradebook(), bundle)

    const tests = Object.values(next.benchmarks).filter((b) => b.sectionId === newSection)
    expect(tests).toHaveLength(1)
    const orf = tests[0]
    if (orf === undefined) throw new Error('no benchmark')
    expect(orf.name).toBe('DIBELS ORF')
    expect(orf.unit).toBe('wcpm')
    expect(orf.max).toBe(200)
    expect(orf.bands).toEqual(testBands)

    const windows = windowsForBenchmark(next, orf.id)
    expect(windows.map((w) => w.label)).toEqual(['Autumn', 'Spring'])
    // The autumn used the test's own ranges and the spring replaced them, and that
    // difference is the thing most worth carrying.
    expect(windows[0]?.bands).toBeUndefined()
    expect(windows[1]?.bands).toEqual(springBands)
    expect(bandsFor(orf, windows[0])).toEqual(testBands)
    expect(bandsFor(orf, windows[1])).toEqual(springBands)

    // The sittings came; what students scored in them never travels.
    expect(Object.keys(next.benchmarkResults)).toHaveLength(0)
  })

  it('points its subject and standards at the new class, not the old one', () => {
    const { gb, sectionId } = source()
    const bundle = throughAFile(gb, sectionId)
    const { gb: next, sectionId: newSection } = landed(emptyGradebook(), bundle)

    const orf = Object.values(next.benchmarks).find((b) => b.sectionId === newSection)
    if (orf === undefined) throw new Error('no benchmark')
    expect(next.subjects[orf.subjectId]?.sectionId).toBe(newSection)
    expect(orf.standardIds).toHaveLength(1)
    for (const id of orf.standardIds) {
      expect(next.standards[id]?.sectionId).toBe(newSection)
      expect(next.standards[id]?.subjectId).toBe(orf.subjectId)
    }
    // Nothing kept an id from where it came from.
    expect(Object.keys(gb.benchmarks)).not.toContain(orf.id)
  })

  it('reaches the right students, matched by name, and brings none of their marks', () => {
    const { gb, sectionId, ana } = source()
    const bundle = throughAFile(gb, sectionId)
    const { gb: next, sectionId: newSection } = landed(emptyGradebook(), bundle)

    const orf = Object.values(next.benchmarks).find((b) => b.sectionId === newSection)
    if (orf === undefined) throw new Error('no benchmark')
    const windows = windowsForBenchmark(next, orf.id)
    const anaThere = Object.values(next.students).find(
      (s) => s.firstName === ana.firstName && s.lastName === ana.lastName,
    )
    if (anaThere === undefined) throw new Error('student missing')
    // She is enrolled in the class that landed, which is what carrying a roster means.
    expect(
      Object.values(next.enrollments).some(
        (e) => e.sectionId === newSection && e.studentId === anaThere.id,
      ),
    ).toBe(true)
    const [autumn, spring] = windows
    if (autumn === undefined || spring === undefined) throw new Error('expected two sittings')
    expect(benchmarkResultFor(next, anaThere.id, autumn.id)).toBeUndefined()
    expect(benchmarkResultFor(next, anaThere.id, spring.id)).toBeUndefined()
  })

  it('leaves benchmarks behind when they were not asked for', () => {
    const { gb, sectionId } = source()
    const parts: ClassParts = { ...ALL_PARTS, benchmarks: false }
    const bundle = throughAFile(gb, sectionId, parts)
    expect(bundle.benchmarks).toHaveLength(0)
    expect(bundle.benchmarkWindows).toHaveLength(0)

    const { gb: next } = landed(emptyGradebook(), bundle, parts)
    expect(Object.keys(next.benchmarks)).toHaveLength(0)
    // The assignments still came, so leaving benchmarks out costs nothing else.
    expect(Object.keys(next.assignments).length).toBeGreaterThan(0)
  })

  it('brings the tests and never the results, at every setting', () => {
    const { gb, sectionId } = source()
    const bundle = throughAFile(gb, sectionId, ALL_PARTS)
    expect(bundle.benchmarks).toHaveLength(1)
    expect(bundle.benchmarkWindows).toHaveLength(2)

    const { gb: next } = landed(emptyGradebook(), bundle, ALL_PARTS)
    expect(Object.keys(next.benchmarkWindows)).toHaveLength(2)
    expect(Object.keys(next.benchmarkResults)).toHaveLength(0)
  })

  it('lands twice without the two copies sharing their ranges', () => {
    const { gb, sectionId } = source()
    const bundle = throughAFile(gb, sectionId)
    const first = landed(emptyGradebook(), bundle)
    const second = landed(first.gb, bundle)

    const tests = Object.values(second.gb.benchmarks)
    expect(tests).toHaveLength(2)
    const [a, b] = tests
    if (a === undefined || b === undefined) throw new Error('expected two')
    expect(a.id).not.toBe(b.id)
    expect(a.bands).not.toBe(b.bands)
    expect(a.bands).toEqual(b.bands)
  })

  it('opens a template written before benchmarks existed', () => {
    const { gb, sectionId } = source()
    const bundle = extractClass(gb, sectionId, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    // Exactly what an older app wrote: format 1, and no benchmark fields at all.
    const older = JSON.parse(serializeClass(bundle)) as Record<string, unknown>
    older['formatVersion'] = 1
    delete older['benchmarks']
    delete older['benchmarkWindows']
    delete older['benchmarkResults']

    const reread = deserializeClass(JSON.stringify(older))
    expect(reread.isOk()).toBe(true)
    const value = reread._unsafeUnwrap()
    expect(value.benchmarks).toEqual([])

    const { gb: next } = landed(emptyGradebook(), value)
    expect(Object.keys(next.benchmarks)).toHaveLength(0)
    expect(Object.keys(next.assignments).length).toBeGreaterThan(0)
  })
})

describe('duplicating a class with benchmarks', () => {
  it('gives the copy its own tests and sittings', () => {
    const { gb, sectionId } = source()
    const bundle = extractClass(gb, sectionId, ALL_PARTS, at)
    if (bundle === undefined) throw new Error('nothing extracted')
    const { gb: next, sectionId: copyId } = landed(gb, bundle)

    const original = Object.values(next.benchmarks).filter((b) => b.sectionId === sectionId)
    const copy = Object.values(next.benchmarks).filter((b) => b.sectionId === copyId)
    expect(original).toHaveLength(1)
    expect(copy).toHaveLength(1)
    expect(copy[0]?.id).not.toBe(original[0]?.id)

    // Still the original class's three: a copy brings no marks of its own.
    expect(Object.keys(next.benchmarkResults)).toHaveLength(3)
    // And every window belongs to a test that is still there.
    for (const w of Object.values(next.benchmarkWindows))
      expect(next.benchmarks[w.benchmarkId]).toBeDefined()
  })
})
