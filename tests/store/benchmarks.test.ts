import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { benchmarkResultFor, whatAMoveChanges, windowsForBenchmark } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import { benchmarkResultKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Benchmark, BenchmarkBand, Gradebook, Section } from '@/domain/schema'
import { actions } from '@/store'
import type { NewBenchmark } from '@/store/actions'

const at = instant('2026-10-20T09:00:00.000Z')

// Every step is parsed, because the point of most of these is that the document stays
// valid: a window left pointing at a deleted test would stop the gradebook opening.
function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

const bands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0, color: '#e34948' },
  { label: 'Below', minScore: 40, color: '#eb6834' },
  { label: 'At', minScore: 70, color: '#1baf7a' },
]

const springBands: BenchmarkBand[] = [
  { label: 'Well below', minScore: 0 },
  { label: 'Below', minScore: 70 },
  { label: 'At', minScore: 87 },
]

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const reading = b.subject('Reading', '#2a78d6')
  const standard = b.standard(reading, 'RF.2.4', 'Read with fluency')
  const ana = b.student('Ana', 'Lee')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(section, [ana, ben])
  const orf = b.benchmark({
    section,
    subject: reading,
    name: 'DIBELS ORF',
    bands,
    unit: 'wcpm',
    standards: [standard],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  b.benchmarkResult(ana, autumn, 52)
  b.benchmarkResult(ben, autumn, 80)
  return { gb: b.build(), section, reading, standard, orf, autumn, ana, ben }
}

// Two periods of one course, both teaching Reading with the same standard, and only the
// first with the test set up. What the class picker on a test or a session is for.
function twoClasses() {
  const b = new GradebookBuilder('t', '2026-27', 'manyClassesOneSubject')
  const p1 = b.section('Period 1', 2, { tabs: { benchmarks: true } })
  b.term(p1, 'Quarter 1', '2026-09-01', '2026-10-31')
  const readingP1 = b.subject('Reading', '#2a78d6')
  const standardP1 = b.standard(readingP1, 'RF.2.4', 'Read with fluency')
  const ana = b.student('Ana', 'Lee')
  b.enroll(p1, [ana])
  const p3 = b.section('Period 3', 2, { tabs: { benchmarks: true } })
  b.term(p3, 'Quarter 1', '2026-09-01', '2026-10-31')
  const readingP3 = b.subject('Reading', '#2a78d6')
  b.standard(readingP3, 'RF.2.4', 'Read with fluency')
  const ben = b.student('Ben', 'Ortiz')
  b.enroll(p3, [ben])
  const orf = b.benchmark({
    section: p1,
    subject: readingP1,
    name: 'DIBELS ORF',
    bands,
    unit: 'wcpm',
    standards: [standardP1],
  })
  const autumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-14')
  b.benchmarkResult(ana, autumn, 52)
  return { gb: b.build(), p1, p3, readingP1, readingP3, orf, autumn, ana, ben }
}

// What the panel hands the store: the fields a teacher filled in, and nothing that says
// which row this is. Written out rather than spread, because a whole Benchmark carries an
// id, and a patch carrying an id would rename the row it was applied to.
const asNew = (x: Benchmark): NewBenchmark => ({
  sectionId: x.sectionId,
  subjectId: x.subjectId,
  name: x.name,
  bands: x.bands.map((band) => ({ ...band })),
  standardIds: [...x.standardIds],
  ...(x.unit === undefined ? {} : { unit: x.unit }),
  ...(x.max === undefined ? {} : { max: x.max }),
  ...(x.description === undefined ? {} : { description: x.description }),
})

describe('one test in several classes', () => {
  const test = (gb: Gradebook, section: Section) =>
    Object.values(gb.benchmarks).find((x) => x.sectionId === section.id)

  it('gives the second class its own subject and its own copy of the ranges', () => {
    const { gb: gb0, p1, p3, orf, readingP3 } = twoClasses()
    const gb = apply(gb0, (d) => {
      const source = d.benchmarks[orf.id]
      if (source === undefined) throw new Error('fixture changed')
      actions.setBenchmarkClasses(d, orf.id, asNew(source), [p1.id, p3.id], at)
    })
    const copy = test(gb, p3)
    expect(copy?.name).toBe('DIBELS ORF')
    expect(copy?.subjectId).toBe(readingP3.id)
    expect(copy?.standardIds.map((id) => gb.standards[id]?.sectionId)).toEqual([p3.id])
    expect(copy?.bands).toEqual(gb.benchmarks[orf.id]?.bands)
    expect(copy?.bands).not.toBe(gb.benchmarks[orf.id]?.bands)
    expect(copy?.copyGroupId).toBeDefined()
    expect(copy?.copyGroupId).toBe(gb.benchmarks[orf.id]?.copyGroupId)
    // The sitting is not carried over: the other class has not sat the test yet.
    expect(Object.values(gb.benchmarkWindows).filter((w) => w.benchmarkId === copy?.id)).toEqual([])
  })

  it('an edit to the test reaches every class', () => {
    const { gb: gb0, p1, p3, orf } = twoClasses()
    let gb = apply(gb0, (d) => {
      const source = d.benchmarks[orf.id]
      if (source === undefined) throw new Error('fixture changed')
      actions.setBenchmarkClasses(d, orf.id, asNew(source), [p1.id, p3.id], at)
    })
    gb = apply(gb, (d) => {
      const source = d.benchmarks[orf.id]
      if (source === undefined) throw new Error('nothing to edit')
      actions.setBenchmarkClasses(
        d,
        orf.id,
        { ...asNew(source), name: 'DIBELS ORF (2nd ed.)' },
        [p1.id, p3.id],
        at,
      )
    })
    expect(Object.values(gb.benchmarks).map((x) => x.name)).toEqual([
      'DIBELS ORF (2nd ed.)',
      'DIBELS ORF (2nd ed.)',
    ])
  })

  it('stays out of a class that does not teach the subject', () => {
    const { gb: gb0, p1, p3, orf, readingP3 } = twoClasses()
    // The other class teaches something else entirely, so there is nothing to hang a
    // reading screener from.
    const elsewhere: Gradebook = {
      ...gb0,
      subjects: Object.fromEntries(
        Object.entries(gb0.subjects).filter(([id]) => id !== readingP3.id),
      ),
      standards: Object.fromEntries(
        Object.entries(gb0.standards).filter(([, s]) => s.subjectId !== readingP3.id),
      ),
    }
    const gb = apply(elsewhere, (d) => {
      const source = d.benchmarks[orf.id]
      if (source === undefined) throw new Error('fixture changed')
      actions.setBenchmarkClasses(d, orf.id, asNew(source), [p1.id, p3.id], at)
    })
    expect(Object.keys(gb.benchmarks)).toHaveLength(1)
    expect(gb.benchmarks[orf.id]?.copyGroupId).toBeUndefined()
  })
})

describe('one session in several classes', () => {
  // A test in both classes first, because a session can only be added to a class that has
  // the test: there would be nothing to record it against.
  function bothHaveTheTest() {
    const built = twoClasses()
    const gb = apply(built.gb, (d) => {
      const source = d.benchmarks[built.orf.id]
      if (source === undefined) throw new Error('fixture changed')
      actions.setBenchmarkClasses(d, built.orf.id, asNew(source), [built.p1.id, built.p3.id], at)
    })
    const inP3 = Object.values(gb.benchmarks).find((x) => x.sectionId === built.p3.id)
    if (inP3 === undefined) throw new Error('the copy is there')
    return { ...built, gb, inP3 }
  }

  it('adds the sitting under the copy of the test each class owns', () => {
    const { gb: gb0, p1, p3, orf, inP3 } = bothHaveTheTest()
    const gb = apply(gb0, (d) => {
      actions.addWindowToClasses(
        d,
        { benchmarkId: orf.id, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        [p1.id, p3.id],
        at,
      )
    })
    const winters = Object.values(gb.benchmarkWindows).filter((w) => w.label === 'Winter')
    expect(winters).toHaveLength(2)
    expect(winters.map((w) => w.benchmarkId).sort()).toEqual([orf.id, inP3.id].sort())
    expect(new Set(winters.map((w) => w.copyGroupId)).size).toBe(1)
    expect(winters[0]?.copyGroupId).toBeDefined()
  })

  it('unticking a class takes that sitting and the results recorded in it', () => {
    const { gb: gb0, p1, p3, orf, ben, inP3 } = bothHaveTheTest()
    let gb = apply(gb0, (d) => {
      actions.addWindowToClasses(
        d,
        { benchmarkId: orf.id, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        [p1.id, p3.id],
        at,
      )
    })
    const inTheOther = Object.values(gb.benchmarkWindows).find(
      (w) => w.label === 'Winter' && w.benchmarkId === inP3.id,
    )
    const mine = Object.values(gb.benchmarkWindows).find(
      (w) => w.label === 'Winter' && w.benchmarkId === orf.id,
    )
    if (inTheOther === undefined || mine === undefined) throw new Error('nothing added')

    gb = apply(gb, (d) => {
      actions.applyBenchmarkInput(d, ben.id, inTheOther.id, { kind: 'set', score: 71 }, at)
    })
    expect(gb.benchmarkResults[benchmarkResultKey(ben.id, inTheOther.id)]).toBeDefined()

    gb = apply(gb, (d) => {
      actions.setWindowClasses(
        d,
        mine.id,
        { benchmarkId: orf.id, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        [p1.id],
        at,
      )
    })
    expect(gb.benchmarkWindows[inTheOther.id]).toBeUndefined()
    expect(gb.benchmarkResults[benchmarkResultKey(ben.id, inTheOther.id)]).toBeUndefined()
    expect(gb.benchmarkWindows[mine.id]).toBeDefined()
    expect(gb.benchmarkWindows[mine.id]?.copyGroupId).toBeUndefined()
  })

  it('stays out of a class that has not set the test up', () => {
    const { gb: gb0, p1, p3, orf } = twoClasses()
    const gb = apply(gb0, (d) => {
      actions.addWindowToClasses(
        d,
        { benchmarkId: orf.id, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        [p1.id, p3.id],
        at,
      )
    })
    const winters = Object.values(gb.benchmarkWindows).filter((w) => w.label === 'Winter')
    expect(winters).toHaveLength(1)
    expect(winters[0]?.copyGroupId).toBeUndefined()
  })
})

describe('benchmark result actions', () => {
  it('sets, changes, and clears a result, keeping the note across a change', () => {
    const { gb: gb0, ana, autumn } = setup()
    const key = benchmarkResultKey(ana.id, autumn.id)

    let gb = apply(gb0, (d) => {
      actions.setBenchmarkNote(d, ana.id, autumn.id, 'tested in the hall', at)
    })
    expect(gb.benchmarkResults[key]?.note).toBe('tested in the hall')

    gb = apply(gb, (d) => {
      actions.applyBenchmarkInput(d, ana.id, autumn.id, { kind: 'set', score: 61 }, at)
    })
    expect(gb.benchmarkResults[key]?.score).toBe(61)
    expect(gb.benchmarkResults[key]?.note).toBe('tested in the hall')

    gb = apply(gb, (d) => {
      actions.applyBenchmarkInput(d, ana.id, autumn.id, { kind: 'clear' }, at)
    })
    expect(gb.benchmarkResults[key]).toBeUndefined()
  })
})

describe('benchmark windows', () => {
  it('adds the next sitting, copying the ranges in force and no results', () => {
    const { gb: gb0, orf, autumn, ana } = setup()
    // The autumn used the test's own ranges, so there is no override to copy forward.
    let gb = apply(gb0, (d) => {
      actions.addNextWindow(
        d,
        orf.id,
        { label: 'Winter', givenDate: calendarDate('2027-01-20') },
        at,
      )
    })
    let windows = windowsForBenchmark(gb, orf.id)
    expect(windows.map((w) => w.label)).toEqual(['Autumn', 'Winter'])
    const winter = windows[1]
    expect(winter?.bands).toBeUndefined()
    expect(benchmarkResultFor(gb, ana.id, winter?.id as never)).toBeUndefined()

    // Once a window sets its own, the next one starts from those rather than the test's.
    gb = apply(gb, (d) => {
      actions.updateBenchmarkWindow(d, winter?.id as never, { bands: springBands }, at)
      actions.addNextWindow(
        d,
        orf.id,
        { label: 'Spring', givenDate: calendarDate('2027-05-02') },
        at,
      )
    })
    windows = windowsForBenchmark(gb, orf.id)
    expect(windows[2]?.bands).toEqual(springBands)
    // A copy, not the same array, so editing one window does not edit the other.
    expect(windows[2]?.bands).not.toBe(windows[1]?.bands)
    expect(autumn.bands).toBeUndefined()
  })

  it('clearing the override falls back to the test ranges', () => {
    const { gb: gb0, autumn } = setup()
    let gb = apply(gb0, (d) => {
      actions.updateBenchmarkWindow(d, autumn.id, { bands: springBands }, at)
    })
    expect(gb.benchmarkWindows[autumn.id]?.bands).toEqual(springBands)

    gb = apply(gb, (d) => {
      actions.updateBenchmarkWindow(d, autumn.id, { bands: undefined }, at)
    })
    expect(Object.hasOwn(gb.benchmarkWindows[autumn.id] ?? {}, 'bands')).toBe(false)
  })

  it('deletes a sitting together with its results, leaving the test alone', () => {
    const { gb: gb0, orf, autumn } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeBenchmarkWindow(d, autumn.id, at)
    })
    expect(gb.benchmarkWindows[autumn.id]).toBeUndefined()
    expect(Object.keys(gb.benchmarkResults)).toHaveLength(0)
    expect(gb.benchmarks[orf.id]).toBeDefined()
  })
})

describe('benchmark tests', () => {
  it('deletes a test together with every sitting and result under it', () => {
    const { gb: gb0, orf } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeBenchmark(d, orf.id, at)
    })
    expect(gb.benchmarks[orf.id]).toBeUndefined()
    expect(Object.keys(gb.benchmarkWindows)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkResults)).toHaveLength(0)
  })

  it('clears the ceiling and the units rather than storing undefined', () => {
    const { gb: gb0, orf } = setup()
    const gb = apply(gb0, (d) => {
      actions.updateBenchmark(d, orf.id, { max: 200 }, at)
    })
    expect(gb.benchmarks[orf.id]?.max).toBe(200)

    const cleared = apply(gb, (d) => {
      actions.updateBenchmark(d, orf.id, { max: undefined, unit: undefined }, at)
    })
    expect(Object.hasOwn(cleared.benchmarks[orf.id] ?? {}, 'max')).toBe(false)
    expect(Object.hasOwn(cleared.benchmarks[orf.id] ?? {}, 'unit')).toBe(false)
  })
})

describe('benchmarks and the things that own them', () => {
  it('a deleted class leaves behind no test, sitting, or result', () => {
    const { gb: gb0, section } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeSection(d, section.id, at)
    })
    expect(Object.keys(gb.benchmarks)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkWindows)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkResults)).toHaveLength(0)
  })

  it('a student leaving a class takes their results and leaves everyone else', () => {
    const { gb: gb0, section, ana, ben, autumn, orf } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeStudentFromSection(d, section.id, ana.id, at)
    })
    expect(benchmarkResultFor(gb, ana.id, autumn.id)).toBeUndefined()
    expect(benchmarkResultFor(gb, ben.id, autumn.id)?.score).toBe(80)
    // The test and its sitting are still there for the rest of the class.
    expect(gb.benchmarks[orf.id]).toBeDefined()
    expect(gb.benchmarkWindows[autumn.id]).toBeDefined()
  })
})

// Both of these were found by putting benchmarks in the sample class: a tag or a subject
// left pointing at something deleted is a reference the schema rejects, and the app writes
// without validating, so it would surface as a gradebook that will not open.
describe('benchmarks and the curriculum they point at', () => {
  it('loses the tag when the standard is deleted', () => {
    const { gb: gb0, standard, orf } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeStandard(d, standard.id, at)
    })
    expect(gb.benchmarks[orf.id]?.standardIds).toEqual([])
  })

  it('goes with its subject, taking its sittings and results', () => {
    const { gb: gb0, reading } = setup()
    const gb = apply(gb0, (d) => {
      actions.removeSubject(d, reading.id, at)
    })
    expect(Object.keys(gb.benchmarks)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkWindows)).toHaveLength(0)
    expect(Object.keys(gb.benchmarkResults)).toHaveLength(0)
  })

  it('loses the tag when the standard moves to another subject', () => {
    const b = new GradebookBuilder('mv', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { benchmarks: true } })
    b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
    const reading = b.subject('Reading', '#2a78d6')
    const math = b.subject('Math', '#eb6834')
    const standard = b.standard(reading, 'RF.2.4', 'Read with fluency')
    const orf = b.benchmark({
      section,
      subject: reading,
      name: 'ORF',
      bands,
      standards: [standard],
    })
    b.benchmarkWindow(orf, 'Autumn', '2026-09-14')

    const gb = apply(b.build(), (d) => {
      actions.moveStandardToSubject(d, standard.id, math.id, at)
    })
    // The benchmark stayed in Reading, so it can no longer be tagged with a Math standard.
    expect(gb.benchmarks[orf.id]?.standardIds).toEqual([])
  })
})

// A session recorded under the wrong test. The results are keyed by the session and the
// child, so the whole of a move is the session naming a different test -- and, where other
// classes sat it too, each of theirs naming their own copy of that test.
describe('moving a session to another test', () => {
  const maze = (sectionId: Section['id'], subjectId: Benchmark['subjectId']): NewBenchmark => ({
    sectionId,
    subjectId,
    name: 'Maze',
    bands: springBands.map((band) => ({ ...band })),
    standardIds: [],
  })

  it('takes its results with it, untouched, and goes after the sessions already there', () => {
    const { gb: gb0, section, reading, orf, autumn, ana, ben } = setup()
    let mazeId: Benchmark['id'] | undefined
    let gb = apply(gb0, (d) => {
      mazeId = actions.addBenchmark(d, maze(section.id, reading.id), at)
      actions.addBenchmarkWindow(
        d,
        { benchmarkId: mazeId, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        at,
      )
    })
    if (mazeId === undefined) throw new Error('nothing added')
    const to = mazeId
    const before = gb.benchmarkResults

    gb = apply(gb, (d) => {
      actions.moveBenchmarkWindow(d, autumn.id, to, at)
    })
    expect(gb.benchmarkWindows[autumn.id]?.benchmarkId).toBe(to)
    expect(gb.benchmarkWindows[autumn.id]?.sortOrder).toBe(1)
    expect(windowsForBenchmark(gb, orf.id)).toEqual([])
    // The same rows under the same keys, not rows written again.
    expect(gb.benchmarkResults).toBe(before)
    expect(benchmarkResultFor(gb, ana.id, autumn.id)?.score).toBe(52)
    expect(benchmarkResultFor(gb, ben.id, autumn.id)?.score).toBe(80)
  })

  // Both classes with DIBELS and a Winter session of it sat by both. Maze is set up in the
  // classes named, which is the difference between the two cases below.
  function sharedWinter(mazeIn: 'both' | 'first') {
    const built = twoClasses()
    let gb = apply(built.gb, (d) => {
      const source = d.benchmarks[built.orf.id]
      if (source === undefined) throw new Error('fixture changed')
      actions.setBenchmarkClasses(d, built.orf.id, asNew(source), [built.p1.id, built.p3.id], at)
      actions.addBenchmarkToClasses(
        d,
        maze(built.p1.id, built.readingP1.id),
        mazeIn === 'both' ? [built.p1.id, built.p3.id] : [built.p1.id],
        at,
      )
      actions.addWindowToClasses(
        d,
        { benchmarkId: built.orf.id, label: 'Winter', givenDate: calendarDate('2027-01-15') },
        [built.p1.id, built.p3.id],
        at,
      )
    })
    const testIn = (section: Section, name: string) =>
      Object.values(gb.benchmarks).find((x) => x.sectionId === section.id && x.name === name)
    const winterOf = (test: Benchmark | undefined) =>
      Object.values(gb.benchmarkWindows).find(
        (w) => w.label === 'Winter' && w.benchmarkId === test?.id,
      )
    const orfP3 = testIn(built.p3, 'DIBELS ORF')
    const mazeP1 = testIn(built.p1, 'Maze')
    const mazeP3 = testIn(built.p3, 'Maze')
    const mine = winterOf(gb.benchmarks[built.orf.id])
    const theirs = winterOf(orfP3)
    if (orfP3 === undefined || mazeP1 === undefined || mine === undefined || theirs === undefined)
      throw new Error('fixture changed')
    gb = apply(gb, (d) => {
      actions.applyBenchmarkInput(d, built.ben.id, theirs.id, { kind: 'set', score: 71 }, at)
    })
    return { ...built, gb, orfP3, mazeP1, mazeP3, mine, theirs }
  }

  it('moves in every class that sat it, each to its own copy of the test', () => {
    const { gb: gb0, mazeP1, mazeP3, mine, theirs, ben } = sharedWinter('both')
    if (mazeP3 === undefined) throw new Error('fixture changed')
    const gb = apply(gb0, (d) => {
      actions.moveBenchmarkWindow(d, mine.id, mazeP1.id, at)
    })
    expect(gb.benchmarkWindows[mine.id]?.benchmarkId).toBe(mazeP1.id)
    expect(gb.benchmarkWindows[theirs.id]?.benchmarkId).toBe(mazeP3.id)
    expect(gb.benchmarkWindows[mine.id]?.copyGroupId).toBeDefined()
    expect(gb.benchmarkWindows[theirs.id]?.copyGroupId).toBe(
      gb.benchmarkWindows[mine.id]?.copyGroupId,
    )
    expect(benchmarkResultFor(gb, ben.id, theirs.id)?.score).toBe(71)
  })

  it('leaves a class without the test where it was, and no longer a copy', () => {
    const { gb: gb0, p3, orfP3, mazeP1, mine, theirs, ben } = sharedWinter('first')
    const told = whatAMoveChanges(gb0, mine, mazeP1, undefined)
    expect(told.stayingBehind).toEqual([{ sectionId: p3.id, name: 'Period 3' }])

    const gb = apply(gb0, (d) => {
      actions.moveBenchmarkWindow(d, mine.id, mazeP1.id, at)
    })
    expect(gb.benchmarkWindows[mine.id]?.benchmarkId).toBe(mazeP1.id)
    expect(gb.benchmarkWindows[theirs.id]?.benchmarkId).toBe(orfP3.id)
    expect(benchmarkResultFor(gb, ben.id, theirs.id)?.score).toBe(71)
    expect(gb.benchmarkWindows[mine.id]?.copyGroupId).toBeUndefined()
    expect(gb.benchmarkWindows[theirs.id]?.copyGroupId).toBeUndefined()
  })

  it("refuses another class's test, whose children these results are not", () => {
    const { gb: gb0, mazeP3, mine } = sharedWinter('both')
    if (mazeP3 === undefined) throw new Error('fixture changed')
    const gb = apply(gb0, (d) => {
      actions.moveBenchmarkWindow(d, mine.id, mazeP3.id, at)
    })
    // Nothing written at all, which immer reports by handing the same document back.
    expect(gb).toBe(gb0)
  })
})
