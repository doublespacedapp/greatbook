import { describe, expect, it } from 'vitest'

import { reportCardSummary, snapshotSubject } from '@/domain/compute'
import { GradebookBuilder } from '@/domain/fixtures'
import type { BenchmarkBand, Gradebook } from '@/domain/schema'
import { withTabShown } from '@/domain/tabs'
import type { SectionOptions } from '@/domain/fixtures'
import { SubjectSnapshot } from '@/domain/schema'

// A benchmark appears beside its subject on a card and is counted toward nothing. The
// tests worth having are about which sittings a term's card shows, and that no grade moves
// because a screener exists.

const autumnBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0, color: '#e34948' },
  { label: 'Below', minScore: 40, color: '#eb6834' },
  { label: 'At', minScore: 70, color: '#1baf7a' },
]
const springBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0 },
  { label: 'Below', minScore: 70 },
  { label: 'At', minScore: 87 },
]

function setup(opts: SectionOptions = { tabs: { benchmarks: true } }, screeners = true) {
  const b = new GradebookBuilder('rc', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, opts)
  const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const q4 = b.term(section, 'Quarter 4', '2027-03-29', '2027-06-15')
  const reading = b.subject('Reading', '#2a78d6')
  const standard = b.standard(reading, 'RF.2.4', 'Read with fluency')
  const category = b.category('Classwork')
  const ana = b.student('Ana', 'Lee')
  b.enroll(section, [ana])

  // Graded work in each term, so the subject is on both cards on its own merits.
  for (const [term, due] of [
    [q1, '2026-09-20'],
    [q4, '2027-04-20'],
  ] as const) {
    const assignment = b.assignment({
      section,
      term,
      subject: reading,
      title: `Fluency check ${term.name}`,
      dueDate: due,
      points: 10,
      category,
      standards: [standard],
    })
    b.score(ana, assignment, { kind: 'scored', value: 9 })
  }

  if (screeners) {
    const orf = b.benchmark({
      section,
      subject: reading,
      name: 'DIBELS ORF',
      bands: autumnBands,
      unit: 'wcpm',
      standards: [standard],
    })
    const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
    const spring = b.benchmarkWindow(orf, 'Spring', '2027-05-02', springBands)
    b.benchmarkResult(ana, autumn, 52)
    b.benchmarkResult(ana, spring, 91)
  }
  // A report per grading period, which is what the builder makes and what a teacher
  // upgrading gets. A card is about a report now, so the tests ask for one.
  return {
    gb: b.build(),
    q1: b.reportFor(q1),
    q4: b.reportFor(q4),
    ana,
    reading,
  }
}

describe('benchmarks on a report card', () => {
  it('shows only the sittings given by the end of the term', () => {
    const { gb, q1, ana } = setup()
    const autumnCard = reportCardSummary(gb, ana.id, q1.id)
    const reading = autumnCard.subjects[0]
    if (reading === undefined) throw new Error('no subject')

    expect(reading.benchmarks).toHaveLength(1)
    // The spring sitting has not happened by the end of Quarter 1.
    expect(reading.benchmarks[0]?.sittings.map((s) => s.label)).toEqual(['Autumn'])
    expect(reading.benchmarks[0]?.sittings[0]?.score).toBe(52)
    expect(reading.benchmarks[0]?.sittings[0]?.band?.label).toBe('Below')
  })

  it('carries the earlier sittings forward onto a later card', () => {
    const { gb, q4, ana } = setup()
    const springCard = reportCardSummary(gb, ana.id, q4.id)
    const reading = springCard.subjects[0]
    if (reading === undefined) throw new Error('no subject')

    expect(reading.benchmarks[0]?.sittings.map((s) => s.label)).toEqual(['Autumn', 'Spring'])
    // Each sitting is banded by the ranges that applied in it: 91 is At on the autumn
    // ranges and would be Below by the spring ones, and the spring replaced them.
    expect(reading.benchmarks[0]?.sittings.map((s) => s.band?.label)).toEqual(['Below', 'At'])
  })

  it('changes no grade and no standard level', () => {
    const withBenchmarks = setup()
    const without = setup({ tabs: { benchmarks: false } }, false)

    const a = reportCardSummary(withBenchmarks.gb, withBenchmarks.ana.id, withBenchmarks.q4.id)
    const b = reportCardSummary(without.gb, without.ana.id, without.q4.id)
    const one = a.subjects[0]
    const two = b.subjects[0]
    if (one === undefined || two === undefined) throw new Error('no subject')

    expect(one.benchmarks.length).toBeGreaterThan(0)
    expect(two.benchmarks).toHaveLength(0)
    // The grade and the levels are the same either way.
    expect(one.grade).toEqual(two.grade)
    expect(one.standards.map((s) => s.rollup)).toEqual(two.standards.map((s) => s.rollup))
  })

  it('leaves the section off when the class gives no benchmarks', () => {
    const { gb, q4, ana } = setup({ tabs: { benchmarks: false } }, false)
    const card = reportCardSummary(gb, ana.id, q4.id)
    expect(card.subjects[0]?.benchmarks).toHaveLength(0)
  })

  // Switching the tab off keeps the section off the card, the same answer Behaviors and
  // Contacts give. The half that matters is the next test: it hides, it does not clear.
  it('leaves the section off for a class that has switched the tab off', () => {
    const { gb, q4, ana } = setup({ tabs: { benchmarks: false } })
    const card = reportCardSummary(gb, ana.id, q4.id)
    expect(card.subjects[0]?.benchmarks).toHaveLength(0)
  })

  // The whole reason a switch is enough here, with no confirmation in front of it: a
  // teacher who puts the tab away and changes their mind gets everything back. If hiding
  // ever started removing, this is the test that would say so.
  it('hides the section without clearing a thing, and brings it all back', () => {
    const hidden = setup({ tabs: { benchmarks: false } })
    const shown = setup()

    // Print the card first. The order matters and this test was wrong once for getting it
    // the other way round: comparing the maps before anything had read them proved only
    // that the builder had built them, and a version of this that cleared as it printed
    // slipped straight through.
    const withTabOff = reportCardSummary(hidden.gb, hidden.ana.id, hidden.q4.id)
    expect(withTabOff.subjects[0]?.benchmarks).toHaveLength(0)

    // Having printed it, every screener, sitting and mark is still where it was.
    expect(Object.keys(hidden.gb.benchmarks)).toEqual(Object.keys(shown.gb.benchmarks))
    expect(Object.keys(hidden.gb.benchmarkWindows)).toEqual(Object.keys(shown.gb.benchmarkWindows))
    expect(Object.keys(hidden.gb.benchmarkResults)).toEqual(Object.keys(shown.gb.benchmarkResults))
    expect(Object.keys(hidden.gb.benchmarkResults).length).toBeGreaterThan(0)

    // And switching the tab back on prints the section again, with its history intact
    // rather than starting from the day it came back.
    const section = Object.values(hidden.gb.sections)[0]
    if (section === undefined) throw new Error('no class')
    const back: Gradebook = {
      ...hidden.gb,
      sections: {
        ...hidden.gb.sections,
        [section.id]: { ...section, tabs: withTabShown(section.tabs, 'benchmarks', true) },
      },
    }
    const card = reportCardSummary(back, hidden.ana.id, hidden.q4.id)
    expect(card.subjects[0]?.benchmarks[0]?.sittings.map((s) => s.label)).toEqual([
      'Autumn',
      'Spring',
    ])
  })

  it('leaves a test off a student who was never assessed on it', () => {
    const b = new GradebookBuilder('rc2', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    const category = b.category('Classwork')
    const ana = b.student('Ana', 'Lee')
    const ben = b.student('Ben', 'Ortiz')
    b.enroll(section, [ana, ben])
    const assignment = b.assignment({
      section,
      term: q1,
      subject: reading,
      title: 'Fluency check',
      dueDate: '2026-09-20',
      points: 10,
      category,
      standards: [],
    })
    b.score(ana, assignment, { kind: 'scored', value: 9 })
    b.score(ben, assignment, { kind: 'scored', value: 8 })
    const orf = b.benchmark({ section, subject: reading, name: 'ORF', bands: autumnBands })
    const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
    // Only Ana sat it.
    b.benchmarkResult(ana, autumn, 52)
    const report = b.reportFor(q1)
    const gb = b.build()

    expect(reportCardSummary(gb, ana.id, report.id).subjects[0]?.benchmarks).toHaveLength(1)
    expect(reportCardSummary(gb, ben.id, report.id).subjects[0]?.benchmarks).toHaveLength(0)
  })

  it('puts a subject on the card that was screened but not otherwise graded', () => {
    const b = new GradebookBuilder('rc3', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    const ana = b.student('Ana', 'Lee')
    b.enroll(section, [ana])
    const orf = b.benchmark({ section, subject: reading, name: 'ORF', bands: autumnBands })
    const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
    b.benchmarkResult(ana, autumn, 52)
    const report = b.reportFor(q1)
    const gb = b.build()

    const card = reportCardSummary(gb, ana.id, report.id)
    expect(card.subjects.map((s) => s.subject.name)).toEqual(['Reading'])
    expect(card.subjects[0]?.benchmarks).toHaveLength(1)
    // No graded work, so there is no grade to show beside it.
    expect(card.subjects[0]?.grade.kind).toBe('noEvidence')
  })
})

describe('freezing benchmarks onto a finalized card', () => {
  it('keeps the words and numbers the card was finalized with', () => {
    const { gb, q4, ana } = setup()
    const card = reportCardSummary(gb, ana.id, q4.id)
    const reading = card.subjects[0]
    if (reading === undefined) throw new Error('no subject')

    const snapshot = snapshotSubject(reading)
    expect(SubjectSnapshot.safeParse(snapshot).success).toBe(true)
    expect(snapshot.benchmarks).toEqual([
      {
        name: 'DIBELS ORF',
        unit: 'wcpm',
        standardIds: Object.keys(gb.standards),
        sittings: [
          { label: 'Autumn', score: 52, band: 'Below' },
          { label: 'Spring', score: 91, band: 'At' },
        ],
      },
    ])
  })

  it('accepts a card finalized before benchmarks existed', () => {
    const { gb, q4, ana } = setup()
    const card = reportCardSummary(gb, ana.id, q4.id)
    const reading = card.subjects[0]
    if (reading === undefined) throw new Error('no subject')
    const snapshot: Record<string, unknown> = { ...snapshotSubject(reading) }
    delete snapshot['benchmarks']
    expect(SubjectSnapshot.safeParse(snapshot).success).toBe(true)
  })
})

// A card draws a tagged benchmark under its standard, so the standard needs a line there.
// The line is all a tag adds: no level comes from a benchmark.
describe('the standards a benchmark is tagged with', () => {
  function tagged() {
    const b = new GradebookBuilder('rc4', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    const strand = b.standard(reading, 'RF.2', 'Foundational skills')
    const fluency = b.standard(reading, 'RF.2.4', 'Read with fluency', strand)
    const phonics = b.standard(reading, 'RF.2.3', 'Know phonics', strand)
    const ana = b.student('Ana', 'Lee')
    const ben = b.student('Ben', 'Ortiz')
    b.enroll(section, [ana, ben])
    const orf = b.benchmark({
      section,
      subject: reading,
      name: 'ORF',
      bands: autumnBands,
      standards: [fluency],
    })
    // Only Ana sat it.
    b.benchmarkResult(ana, b.benchmarkWindow(orf, 'Autumn', '2026-09-14'), 52)
    const report = b.reportFor(q1)
    return { gb: b.build(), report, ana, ben, strand, fluency, phonics }
  }

  it('gives the standard a line with no level, and what is above it comes along', () => {
    const { gb, report, ana, strand, fluency } = tagged()
    const reading = reportCardSummary(gb, ana.id, report.id).subjects[0]
    if (reading === undefined) throw new Error('no subject')

    expect(reading.standards.map((s) => s.standard.id).sort()).toEqual(
      [strand.id, fluency.id].sort(),
    )
    // Nothing was marked against either, and a benchmark is not a mark.
    expect(reading.standards.map((s) => s.rollup.kind)).toEqual(['noEvidence', 'noEvidence'])
  })

  it('adds no line for a student who was never assessed on the benchmark', () => {
    const { gb, report, ben } = tagged()
    expect(reportCardSummary(gb, ben.id, report.id).subjects).toEqual([])
  })

  it('freezes the tags with the benchmark, in a snapshot the schema accepts', () => {
    const { gb, report, ana, fluency } = tagged()
    const reading = reportCardSummary(gb, ana.id, report.id).subjects[0]
    if (reading === undefined) throw new Error('no subject')
    const frozen = snapshotSubject(reading)

    expect(frozen.benchmarks?.[0]?.standardIds).toEqual([fluency.id])
    expect(SubjectSnapshot.parse(frozen)).toEqual(frozen)
  })

  it('still reads a snapshot frozen before tags were kept', () => {
    const { gb, report, ana } = tagged()
    const reading = reportCardSummary(gb, ana.id, report.id).subjects[0]
    if (reading === undefined) throw new Error('no subject')
    const frozen = snapshotSubject(reading)
    const earlier = {
      ...frozen,
      benchmarks: frozen.benchmarks?.map((b) => ({ name: b.name, sittings: b.sittings })),
    }
    expect(SubjectSnapshot.parse(earlier).benchmarks?.[0]?.standardIds).toBeUndefined()
  })
})
