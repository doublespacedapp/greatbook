import { type BenchmarkInput, invertBands } from '@/domain/compute'
import {
  benchmarkGroup,
  benchmarkInClass,
  benchmarkPartsFor,
  nextCopyName,
  pruneLoneGroups,
  windowGroup,
} from '@/domain/copies'
import type { Instant } from '@/domain/dates'
import {
  type BenchmarkId,
  type BenchmarkWindowId,
  type SectionId,
  type StudentId,
  benchmarkResultKey,
  newId,
} from '@/domain/ids'
import { applyOrder, nextSortOrderIn } from '@/domain/order'
import type { Benchmark, BenchmarkWindow } from '@/domain/schema'
import { type Draft, copyOf, touch } from './shared'

// Benchmarks: the tests, the windows each one is given in, and one student's result in one
// window. Nothing here touches gb.scores, and nothing in work.ts touches these: a
// benchmark enters no grade, and the two sets of functions not reaching into each other is
// what holds that apart.

export type NewBenchmark = Omit<Benchmark, 'id' | 'sortOrder' | 'createdAt' | 'copyGroupId'>

export function addBenchmark(gb: Draft, input: NewBenchmark, at: Instant): BenchmarkId {
  const benchmark: Benchmark = {
    ...input,
    id: newId.benchmark(),
    // After the last one in its own class, which is the list a teacher arranges.
    sortOrder: nextSortOrderIn(gb.benchmarks, input.sectionId),
    createdAt: at,
  }
  gb.benchmarks[benchmark.id] = benchmark
  touch(gb, at)
  return benchmark.id
}

// One session written again under a test, with or without what the class scored in it.
// Shared by the two duplicates below, which differ only in which test it lands under and
// what it is called there.
//
// It belongs to no group of copies, for the reason a duplicated assignment does not: a
// group is one sitting in several classes, and this is a second sitting in one.
function copyWindow(
  gb: Draft,
  window: BenchmarkWindow,
  into: { benchmarkId: BenchmarkId; label: string },
  withScores: boolean,
  at: Instant,
): BenchmarkWindowId {
  const copyId = newId.benchmarkWindow()
  const copy: BenchmarkWindow = {
    ...copyOf(window),
    id: copyId,
    benchmarkId: into.benchmarkId,
    label: into.label,
    sortOrder: Object.values(gb.benchmarkWindows).filter((w) => w.benchmarkId === into.benchmarkId)
      .length,
  }
  delete copy.copyGroupId
  gb.benchmarkWindows[copyId] = copy

  if (withScores) {
    for (const result of Object.values(gb.benchmarkResults)) {
      if (result.windowId !== window.id) continue
      // Under the copy's own key and written now, as a duplicated assignment's scores are.
      const key = benchmarkResultKey(result.studentId, copyId)
      gb.benchmarkResults[key] = { ...copyOf(result), key, windowId: copyId, updatedAt: at }
    }
  }
  return copyId
}

// The same session again under the same benchmark: its date and any ranges of its own,
// and the scores when asked for.
//
// Beside addNextWindow rather than instead of it. That one starts the next sitting, empty
// and with a new date to give; this one is a second copy of a sitting already recorded,
// for a retest of the same day or a column to rescore without losing the first.
export function duplicateBenchmarkWindow(
  gb: Draft,
  windowId: BenchmarkWindowId,
  opts: { withScores: boolean },
  at: Instant,
): BenchmarkWindowId | undefined {
  const window = gb.benchmarkWindows[windowId]
  if (window === undefined) return undefined
  const label = nextCopyName(
    window.label,
    Object.values(gb.benchmarkWindows)
      .filter((w) => w.benchmarkId === window.benchmarkId)
      .map((w) => w.label),
  )
  const copyId = copyWindow(
    gb,
    window,
    { benchmarkId: window.benchmarkId, label },
    opts.withScores,
    at,
  )
  touch(gb, at)
  return copyId
}

// The same benchmark again in the same class: what it is scored in, which way is good,
// its ranges and its standards. With its sessions, every one of them comes too, under the
// names they had and with the scores in them.
//
// In no group of copies, for the reason a duplicated assignment is in none.
export function duplicateBenchmark(
  gb: Draft,
  benchmarkId: BenchmarkId,
  opts: { withSessions: boolean },
  at: Instant,
): BenchmarkId | undefined {
  const benchmark = gb.benchmarks[benchmarkId]
  if (benchmark === undefined) return undefined
  const copyId = newId.benchmark()
  const copy: Benchmark = {
    ...copyOf(benchmark),
    id: copyId,
    name: nextCopyName(
      benchmark.name,
      Object.values(gb.benchmarks)
        .filter((b) => b.sectionId === benchmark.sectionId)
        .map((b) => b.name),
    ),
    sortOrder: nextSortOrderIn(gb.benchmarks, benchmark.sectionId),
    createdAt: at,
  }
  delete copy.copyGroupId
  gb.benchmarks[copyId] = copy

  if (opts.withSessions) {
    // Listed before any is written, so the copies are not themselves found and copied.
    const sessions = Object.values(gb.benchmarkWindows)
      .filter((w) => w.benchmarkId === benchmarkId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    for (const session of sessions)
      copyWindow(gb, session, { benchmarkId: copyId, label: session.label }, true, at)
  }

  touch(gb, at)
  return copyId
}

// The order the teacher dragged the benchmarks into. Scoped to the class, the way its
// assignments are: two classes arrange their own.
export function reorderBenchmarks(
  gb: Draft,
  sectionId: SectionId,
  orderedIds: readonly BenchmarkId[],
  at: Instant,
): void {
  const own = Object.fromEntries(
    Object.entries(gb.benchmarks).filter(([, b]) => b.sectionId === sectionId),
  )
  applyOrder(own, orderedIds)
  touch(gb, at)
}

export function updateBenchmark(
  gb: Draft,
  benchmarkId: BenchmarkId,
  patch: Partial<Omit<Benchmark, 'id' | 'sectionId' | 'createdAt'>>,
  at: Instant,
): void {
  const benchmark = gb.benchmarks[benchmarkId]
  if (benchmark === undefined) return
  const turned =
    'lowerIsBetter' in patch &&
    (patch.lowerIsBetter === true) !== (benchmark.lowerIsBetter === true)
  Object.assign(benchmark, patch)
  // Absent means "no ceiling" and "no unit", so an explicitly cleared field is removed
  // rather than left holding undefined, which would not survive a round trip to a file.
  if ('max' in patch && patch.max === undefined) delete benchmark.max
  if ('unit' in patch && patch.unit === undefined) delete benchmark.unit
  // Absent is also "higher is better", so false is never written down.
  if ('lowerIsBetter' in patch && patch.lowerIsBetter !== true) delete benchmark.lowerIsBetter
  // And absent is a plain number.
  if ('scoreFormat' in patch && patch.scoreFormat === undefined) delete benchmark.scoreFormat
  // The test's own ranges arrive in the patch already turned round, by the panel that
  // showed them that way before the save. A sitting with ranges of its own was never on
  // that panel, and left alone it would go on naming its fastest range the worst.
  if (turned)
    for (const window of Object.values(gb.benchmarkWindows))
      if (window.benchmarkId === benchmarkId && window.bands !== undefined)
        window.bands = invertBands(window.bands)
  touch(gb, at)
}

export function removeBenchmark(gb: Draft, benchmarkId: BenchmarkId, at: Instant): void {
  for (const [id, w] of Object.entries(gb.benchmarkWindows)) {
    if (w.benchmarkId !== benchmarkId) continue
    for (const [key, r] of Object.entries(gb.benchmarkResults))
      if (r.windowId === id) delete gb.benchmarkResults[key]
    delete gb.benchmarkWindows[id]
  }
  delete gb.benchmarks[benchmarkId]
  pruneLoneGroups(gb.benchmarks)
  // The sittings went with it, so a sitting other classes shared with this one may now be
  // in one class.
  pruneLoneGroups(gb.benchmarkWindows)
  touch(gb, at)
}

// The same test in several classes at once, each class holding its own.
//
// A class with no subject by that name is left out: a test with nothing to hang from is
// exactly what insertClass refuses to write, for the same reason.
export function addBenchmarkToClasses(
  gb: Draft,
  input: NewBenchmark,
  sectionIds: readonly SectionId[],
  at: Instant,
): BenchmarkId[] {
  const drafts = sectionIds
    .map((sectionId) => benchmarkDraftFor(gb, input, sectionId))
    .filter((draft): draft is NewBenchmark => draft !== undefined)
  const group = drafts.length > 1 ? newId.copyGroup() : undefined
  return drafts.map((draft) => {
    const id = addBenchmark(gb, draft, at)
    const row = gb.benchmarks[id]
    if (group !== undefined && row !== undefined) row.copyGroupId = group
    return id
  })
}

// This test as one class would hold it: its own subject, and the standards it has by the
// same codes. Undefined when the class does not teach the subject.
function benchmarkDraftFor(
  gb: Draft,
  input: NewBenchmark,
  sectionId: SectionId,
): NewBenchmark | undefined {
  if (sectionId === input.sectionId) return input
  const parts = benchmarkPartsFor(gb, sectionId, {
    subject: gb.subjects[input.subjectId]?.name ?? '',
    standardIds: [...input.standardIds],
  })
  if (!parts.ok) return undefined
  return {
    ...input,
    sectionId,
    subjectId: parts.value.subjectId,
    standardIds: parts.value.standardIds,
    // Copied rather than shared, so that one class correcting a range does not move
    // another's. Editing the test does reach them all; editing one row of it in place
    // would reach them without being asked to.
    bands: input.bands.map((band) => ({ ...band })),
  }
}

// The save behind the class picker on a test. See setAssignmentClasses, which this is the
// same shape as; the difference is that a test carries no scores, so a class dropping out
// loses the results recorded in its sittings rather than nothing.
export function setBenchmarkClasses(
  gb: Draft,
  benchmarkId: BenchmarkId,
  input: NewBenchmark,
  sectionIds: readonly SectionId[],
  at: Instant,
): void {
  const benchmark = gb.benchmarks[benchmarkId]
  if (benchmark === undefined) return
  const members = benchmarkGroup(gb, benchmark)
  const previous = benchmark.copyGroupId
  const holding: BenchmarkId[] = []

  for (const member of members) {
    if (!sectionIds.includes(member.sectionId)) {
      removeBenchmark(gb, member.id, at)
      continue
    }
    const draft = benchmarkDraftFor(gb, input, member.sectionId)
    // unit, max, the direction and how a score is written named explicitly, so that clearing one removes it rather
    // than leaving the old value in place. updateBenchmark tells an absent field from one
    // holding undefined, and a draft built from a form only carries what was filled in.
    if (draft !== undefined)
      updateBenchmark(
        gb,
        member.id,
        {
          ...draft,
          unit: draft.unit,
          max: draft.max,
          lowerIsBetter: draft.lowerIsBetter,
          scoreFormat: draft.scoreFormat,
        },
        at,
      )
    holding.push(member.id)
  }

  const already = new Set(members.map((m) => m.sectionId))
  for (const sectionId of sectionIds) {
    if (already.has(sectionId)) continue
    const draft = benchmarkDraftFor(gb, input, sectionId)
    if (draft !== undefined) holding.push(addBenchmark(gb, draft, at))
  }

  const group = holding.length > 1 ? (previous ?? newId.copyGroup()) : undefined
  for (const id of holding) {
    const row = gb.benchmarks[id]
    if (row === undefined) continue
    if (group === undefined) delete row.copyGroupId
    else row.copyGroupId = group
  }
  touch(gb, at)
}

export type NewBenchmarkWindow = Omit<BenchmarkWindow, 'id' | 'sortOrder' | 'copyGroupId'>

export function addBenchmarkWindow(
  gb: Draft,
  input: NewBenchmarkWindow,
  at: Instant,
): BenchmarkWindowId {
  const siblings = Object.values(gb.benchmarkWindows).filter(
    (w) => w.benchmarkId === input.benchmarkId,
  )
  const window: BenchmarkWindow = {
    ...input,
    id: newId.benchmarkWindow(),
    sortOrder: siblings.length,
  }
  gb.benchmarkWindows[window.id] = window
  touch(gb, at)
  return window.id
}

export function updateBenchmarkWindow(
  gb: Draft,
  windowId: BenchmarkWindowId,
  patch: Partial<Omit<BenchmarkWindow, 'id' | 'benchmarkId'>>,
  at: Instant,
): void {
  const window = gb.benchmarkWindows[windowId]
  if (window === undefined) return
  Object.assign(window, patch)
  // Clearing the override means falling back to the test's own ranges, which is the
  // absence of the field rather than an empty list.
  if ('bands' in patch && patch.bands === undefined) delete window.bands
  touch(gb, at)
}

export function removeBenchmarkWindow(gb: Draft, windowId: BenchmarkWindowId, at: Instant): void {
  for (const [key, r] of Object.entries(gb.benchmarkResults))
    if (r.windowId === windowId) delete gb.benchmarkResults[key]
  delete gb.benchmarkWindows[windowId]
  pruneLoneGroups(gb.benchmarkWindows)
  touch(gb, at)
}

// Which class a sitting is in, which it never says itself: it belongs to a test, and the
// test belongs to the class.
function classOfWindow(gb: Draft, window: BenchmarkWindow): SectionId | undefined {
  return gb.benchmarks[window.benchmarkId]?.sectionId
}

// The same sitting in several classes at once: three periods taking the autumn screener,
// each recorded against its own class's copy of the test.
//
// A class that has not set the test up is left out. There is nothing to add the sitting
// to, and inventing the test would be inventing the ranges a teacher scores against.
export function addWindowToClasses(
  gb: Draft,
  input: NewBenchmarkWindow,
  sectionIds: readonly SectionId[],
  at: Instant,
): BenchmarkWindowId[] {
  const drafts = sectionIds
    .map((sectionId) => windowDraftFor(gb, input, sectionId))
    .filter((draft): draft is NewBenchmarkWindow => draft !== undefined)
  const group = drafts.length > 1 ? newId.copyGroup() : undefined
  return drafts.map((draft) => {
    const id = addBenchmarkWindow(gb, draft, at)
    const row = gb.benchmarkWindows[id]
    if (group !== undefined && row !== undefined) row.copyGroupId = group
    return id
  })
}

// This sitting under one class's own copy of the test, or undefined when that class has
// not got the test.
function windowDraftFor(
  gb: Draft,
  input: NewBenchmarkWindow,
  sectionId: SectionId,
): NewBenchmarkWindow | undefined {
  const source = gb.benchmarks[input.benchmarkId]
  if (source === undefined) return undefined
  if (sectionId === source.sectionId) return input
  const found = benchmarkInClass(gb, sectionId, source)
  if (!found.ok) return undefined
  return {
    ...input,
    benchmarkId: found.value.id,
    // Its own ranges only where the sitting had them, and copied so that one class
    // correcting a number does not move another's.
    ...(input.bands === undefined ? {} : { bands: input.bands.map((band) => ({ ...band })) }),
  }
}

// The save behind the class picker on a sitting.
export function setWindowClasses(
  gb: Draft,
  windowId: BenchmarkWindowId,
  input: NewBenchmarkWindow,
  sectionIds: readonly SectionId[],
  at: Instant,
): void {
  const window = gb.benchmarkWindows[windowId]
  if (window === undefined) return
  const members = windowGroup(gb, window)
  const previous = window.copyGroupId
  const holding: BenchmarkWindowId[] = []

  for (const member of members) {
    const sectionId = classOfWindow(gb, member)
    if (sectionId === undefined || !sectionIds.includes(sectionId)) {
      removeBenchmarkWindow(gb, member.id, at)
      continue
    }
    const draft = windowDraftFor(gb, input, sectionId)
    // bands named explicitly, for the reason unit and max are above: switching the
    // sitting's own ranges off means the field going, not the field holding undefined.
    if (draft !== undefined)
      updateBenchmarkWindow(gb, member.id, { ...draft, bands: draft.bands }, at)
    holding.push(member.id)
  }

  const already = new Set(members.map((m) => classOfWindow(gb, m)))
  for (const sectionId of sectionIds) {
    if (already.has(sectionId)) continue
    const draft = windowDraftFor(gb, input, sectionId)
    if (draft !== undefined) holding.push(addBenchmarkWindow(gb, draft, at))
  }

  const group = holding.length > 1 ? (previous ?? newId.copyGroup()) : undefined
  for (const id of holding) {
    const row = gb.benchmarkWindows[id]
    if (row === undefined) continue
    if (group === undefined) delete row.copyGroupId
    else row.copyGroupId = group
  }
  touch(gb, at)
}

// One class's own copy of a test, as an id, or undefined when it has not set it up.
function testInClass(gb: Draft, sectionId: SectionId, test: Benchmark): BenchmarkId | undefined {
  if (sectionId === test.sectionId) return test.id
  const found = benchmarkInClass(gb, sectionId, test)
  return found.ok ? found.value.id : undefined
}

// A sitting recorded under the wrong test, put under the right one.
//
// The results are keyed by the sitting and the child, so they come with it untouched. What
// changes is what they are read against: a sitting with no ranges of its own takes the
// ranges of the test it lands under, which the panel says before the save.
//
// Within one class only. The results are that class's children, and another class's test
// is another class's roster.
//
// Every class that sat it moves with it, each to its own copy of the test. A class that has
// not set that test up keeps its sitting where it was and stops being a copy of this one:
// nothing of its is erased, and a group never holds sittings of two different tests.
export function moveBenchmarkWindow(
  gb: Draft,
  windowId: BenchmarkWindowId,
  toBenchmarkId: BenchmarkId,
  at: Instant,
): void {
  const window = gb.benchmarkWindows[windowId]
  const target = gb.benchmarks[toBenchmarkId]
  if (window === undefined || target === undefined) return
  if (window.benchmarkId === target.id) return
  if (classOfWindow(gb, window) !== target.sectionId) return

  for (const member of windowGroup(gb, window)) {
    const sectionId = classOfWindow(gb, member)
    const destination = sectionId === undefined ? undefined : testInClass(gb, sectionId, target)
    if (destination === undefined) {
      delete member.copyGroupId
      continue
    }
    member.sortOrder = Object.values(gb.benchmarkWindows).filter(
      (w) => w.benchmarkId === destination,
    ).length
    // Ranges of its own were named for the test it is leaving. Under one that reads the
    // other way they keep their scores and swap ends, as they would had that test turned.
    const turned =
      (gb.benchmarks[member.benchmarkId]?.lowerIsBetter === true) !==
      (gb.benchmarks[destination]?.lowerIsBetter === true)
    if (turned && member.bands !== undefined) member.bands = invertBands(member.bands)
    member.benchmarkId = destination
  }
  pruneLoneGroups(gb.benchmarkWindows)
  touch(gb, at)
}

// The next sitting of a test, with no results carried over. The ranges come from the
// window before it, because a published screener's goals move through the year and the
// previous window's numbers are the closest thing to a starting point; a test whose bands
// never move has no override to copy and keeps using its own.
export function addNextWindow(
  gb: Draft,
  benchmarkId: BenchmarkId,
  input: { label: string; givenDate: BenchmarkWindow['givenDate'] },
  at: Instant,
): BenchmarkWindowId | undefined {
  const benchmark = gb.benchmarks[benchmarkId]
  if (benchmark === undefined) return undefined
  const previous = Object.values(gb.benchmarkWindows)
    .filter((w) => w.benchmarkId === benchmarkId)
    .sort((a, b) => (a.givenDate < b.givenDate ? -1 : 1))
    .at(-1)
  return addBenchmarkWindow(
    gb,
    {
      benchmarkId,
      label: input.label,
      givenDate: input.givenDate,
      ...(previous?.bands === undefined ? {} : { bands: previous.bands.map((b) => ({ ...b })) }),
    },
    at,
  )
}

export function applyBenchmarkInput(
  gb: Draft,
  studentId: StudentId,
  windowId: BenchmarkWindowId,
  input: BenchmarkInput,
  at: Instant,
): void {
  const key = benchmarkResultKey(studentId, windowId)
  if (input.kind === 'clear') {
    delete gb.benchmarkResults[key]
    touch(gb, at)
    return
  }
  const existing = gb.benchmarkResults[key]
  gb.benchmarkResults[key] = {
    key,
    studentId,
    windowId,
    score: input.score,
    updatedAt: at,
    ...(existing?.note === undefined ? {} : { note: existing.note }),
  }
  touch(gb, at)
}

export function setBenchmarkNote(
  gb: Draft,
  studentId: StudentId,
  windowId: BenchmarkWindowId,
  note: string,
  at: Instant,
): void {
  const result = gb.benchmarkResults[benchmarkResultKey(studentId, windowId)]
  if (result === undefined) return
  if (note.trim() === '') delete result.note
  else result.note = note
  result.updatedAt = at
  touch(gb, at)
}

// Everything benchmark-shaped that belongs to a class. Called when a class goes, so no
// test, window, or result is left pointing at a section that is not there.
export function removeBenchmarksForSection(gb: Draft, sectionId: SectionId): void {
  for (const [id, b] of Object.entries(gb.benchmarks))
    if (b.sectionId === sectionId) removeBenchmarkInPlace(gb, id)
}

function removeBenchmarkInPlace(gb: Draft, benchmarkId: string): void {
  for (const [id, w] of Object.entries(gb.benchmarkWindows)) {
    if (w.benchmarkId !== benchmarkId) continue
    for (const [key, r] of Object.entries(gb.benchmarkResults))
      if (r.windowId === id) delete gb.benchmarkResults[key]
    delete gb.benchmarkWindows[id]
  }
  delete gb.benchmarks[benchmarkId]
}

// One student's benchmark results in one class, for when they leave it.
export function removeBenchmarkResultsForStudent(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
): void {
  for (const [key, r] of Object.entries(gb.benchmarkResults)) {
    if (r.studentId !== studentId) continue
    const window = gb.benchmarkWindows[r.windowId]
    const benchmark = window === undefined ? undefined : gb.benchmarks[window.benchmarkId]
    if (benchmark?.sectionId === sectionId) delete gb.benchmarkResults[key]
  }
}
