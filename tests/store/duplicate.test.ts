import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { nextCopyName } from '@/domain/copies'
import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { benchmarkResultKey, newId, scoreKey } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

// Every step is parsed: a copy that left a score under the wrong key, or two rows from one
// Classroom assignment in a class, is a gradebook that will not open.
function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

describe('nextCopyName', () => {
  it('appends 2, then the next number nothing beside it has', () => {
    expect(nextCopyName('Quiz', ['Quiz'])).toBe('Quiz 2')
    expect(nextCopyName('Quiz', ['Quiz', 'Quiz 2', 'quiz 3'])).toBe('Quiz 4')
  })
})

// An assignment carrying everything a copy must not: a place in a group of copies kept
// across classes, and the mark of the Classroom assignment it came from.
function withAssignment() {
  const base = buildElementaryGradebook()
  const scored = Object.values(base.scores)[0]
  if (scored === undefined) throw new Error('the fixture has scores')
  const id = scored.assignmentId
  const gb = apply(base, (d) => {
    const row = d.assignments[id]
    if (row === undefined) return
    row.copyGroupId = newId.copyGroup()
    row.source = { system: 'googleClassroom', externalId: 'Quiz 4' }
    row.description = 'Chapters 1 to 3'
    const score = d.scores[scored.key]
    if (score !== undefined) score.comment = 'Retake on Friday.'
  })
  const original = gb.assignments[id]
  if (original === undefined) throw new Error('the assignment is there')
  const scores = Object.values(gb.scores).filter((s) => s.assignmentId === id)
  return { gb, original, scores }
}

describe('duplicating an assignment', () => {
  it('makes a second one like the first, last in its class and named with a number', () => {
    const { gb, original } = withAssignment()
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateAssignment(d, original.id, { withScores: false }, at)
    })

    const copy = after.assignments[copyId ?? '']
    expect(copy).toBeDefined()
    expect(copy?.id).not.toBe(original.id)
    expect(copy?.title).toBe(`${original.title} 2`)
    expect(copy?.createdAt).toBe(at)
    for (const field of [
      'sectionId',
      'subjectId',
      'categoryId',
      'scoreType',
      'standardIds',
      'dueDate',
      'countsTowardGrade',
      'extraCredit',
      'description',
    ] as const)
      expect(copy?.[field], field).toEqual(original[field])
    const inClass = Object.values(after.assignments)
      .filter((a) => a.sectionId === original.sectionId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    expect(inClass.at(-1)?.id).toBe(copyId)
    // The original is as it was.
    expect(after.assignments[original.id]).toEqual(original)
  })

  it('joins no group of copies and carries no Classroom mark', () => {
    const { gb, original } = withAssignment()
    expect(original.copyGroupId).toBeDefined()
    expect(original.source).toBeDefined()
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateAssignment(d, original.id, { withScores: false }, at)
    })

    const copy = after.assignments[copyId ?? '']
    expect(copy !== undefined && 'copyGroupId' in copy).toBe(false)
    expect(copy !== undefined && 'source' in copy).toBe(false)
  })

  it('brings no scores unless asked', () => {
    const { gb, original, scores } = withAssignment()
    expect(scores.length).toBeGreaterThan(0)
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateAssignment(d, original.id, { withScores: false }, at)
    })

    expect(Object.values(after.scores).filter((s) => s.assignmentId === copyId)).toHaveLength(0)
    expect(Object.keys(after.scores)).toHaveLength(Object.keys(gb.scores).length)
  })

  it('brings every score when asked, under the copy’s own keys and written now', () => {
    const { gb, original, scores } = withAssignment()
    let copyId: ReturnType<typeof actions.duplicateAssignment>
    const after = apply(gb, (d) => {
      copyId = actions.duplicateAssignment(d, original.id, { withScores: true }, at)
    })
    if (copyId === undefined) throw new Error('no copy')

    const copied = Object.values(after.scores).filter((s) => s.assignmentId === copyId)
    expect(copied).toHaveLength(scores.length)
    for (const score of scores) {
      const twin = after.scores[scoreKey(score.studentId, copyId)]
      expect(twin?.status).toEqual(score.status)
      expect(twin?.late).toBe(score.late)
      expect(twin?.comment).toBe(score.comment)
      expect(twin?.updatedAt).toBe(at)
      // And the original's own score is where it was.
      expect(after.scores[score.key]).toEqual(score)
    }
    expect(copied.some((s) => s.comment === 'Retake on Friday.')).toBe(true)
  })

  it('numbers a second duplicate past the first', () => {
    const { gb, original } = withAssignment()
    const after = apply(gb, (d) => {
      actions.duplicateAssignment(d, original.id, { withScores: false }, at)
      actions.duplicateAssignment(d, original.id, { withScores: false }, at)
    })

    const titles = Object.values(after.assignments).map((a) => a.title)
    expect(titles).toContain(`${original.title} 2`)
    expect(titles).toContain(`${original.title} 3`)
  })
})

// A benchmark with more than one session, one of them with ranges of its own, and results
// in them: what the sample class's reading screener is.
function withBenchmark() {
  const base = buildElementaryGradebook()
  const own = Object.values(base.benchmarkWindows).find((w) => w.bands !== undefined)
  if (own === undefined) throw new Error('the fixture has a session with its own ranges')
  const gb = apply(base, (d) => {
    const row = d.benchmarks[own.benchmarkId]
    if (row !== undefined) row.copyGroupId = newId.copyGroup()
    const session = d.benchmarkWindows[own.id]
    if (session !== undefined) session.copyGroupId = newId.copyGroup()
  })
  const original = gb.benchmarks[own.benchmarkId]
  const session = gb.benchmarkWindows[own.id]
  if (original === undefined || session === undefined) throw new Error('they are there')
  const sessions = Object.values(gb.benchmarkWindows).filter((w) => w.benchmarkId === original.id)
  const resultsIn = (doc: Gradebook, windowId: string) =>
    Object.values(doc.benchmarkResults).filter((r) => r.windowId === windowId)
  return { gb, original, session, sessions, resultsIn }
}

describe('duplicating a session', () => {
  it('makes a second one under the same benchmark, with its date and its own ranges', () => {
    const { gb, session } = withBenchmark()
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmarkWindow(d, session.id, { withScores: false }, at)
    })

    const copy = after.benchmarkWindows[copyId ?? '']
    expect(copy?.id).not.toBe(session.id)
    expect(copy?.benchmarkId).toBe(session.benchmarkId)
    expect(copy?.label).toBe(`${session.label} 2`)
    expect(copy?.givenDate).toBe(session.givenDate)
    expect(copy?.bands).toEqual(session.bands)
    expect(copy !== undefined && 'copyGroupId' in copy).toBe(false)
    expect(after.benchmarkWindows[session.id]).toEqual(session)
  })

  it('brings no scores unless asked', () => {
    const { gb, session, resultsIn } = withBenchmark()
    expect(resultsIn(gb, session.id).length).toBeGreaterThan(0)
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmarkWindow(d, session.id, { withScores: false }, at)
    })

    expect(resultsIn(after, copyId ?? '')).toHaveLength(0)
  })

  it('brings every score when asked, under the copy’s own keys and written now', () => {
    const { gb, session, resultsIn } = withBenchmark()
    let copyId: ReturnType<typeof actions.duplicateBenchmarkWindow>
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmarkWindow(d, session.id, { withScores: true }, at)
    })
    if (copyId === undefined) throw new Error('no copy')

    const before = resultsIn(gb, session.id)
    expect(resultsIn(after, copyId)).toHaveLength(before.length)
    for (const result of before) {
      const twin = after.benchmarkResults[benchmarkResultKey(result.studentId, copyId)]
      expect(twin?.score).toBe(result.score)
      expect(twin?.updatedAt).toBe(at)
      expect(after.benchmarkResults[result.key]).toEqual(result)
    }
  })
})

describe('duplicating a benchmark', () => {
  it('makes a second one like the first, last in its class and in no group', () => {
    const { gb, original } = withBenchmark()
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmark(d, original.id, { withSessions: false }, at)
    })

    const copy = after.benchmarks[copyId ?? '']
    expect(copy?.id).not.toBe(original.id)
    expect(copy?.name).toBe(`${original.name} 2`)
    for (const field of ['sectionId', 'subjectId', 'unit', 'max', 'bands', 'standardIds'] as const)
      expect(copy?.[field], field).toEqual(original[field])
    expect(copy !== undefined && 'copyGroupId' in copy).toBe(false)
    const inClass = Object.values(after.benchmarks)
      .filter((b) => b.sectionId === original.sectionId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    expect(inClass.at(-1)?.id).toBe(copyId)
    expect(after.benchmarks[original.id]).toEqual(original)
  })

  it('brings no sessions unless asked', () => {
    const { gb, original } = withBenchmark()
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmark(d, original.id, { withSessions: false }, at)
    })

    expect(
      Object.values(after.benchmarkWindows).filter((w) => w.benchmarkId === copyId),
    ).toHaveLength(0)
    expect(Object.keys(after.benchmarkResults)).toHaveLength(
      Object.keys(gb.benchmarkResults).length,
    )
  })

  it('brings every session and its scores when asked, each under its own name', () => {
    const { gb, original, sessions, resultsIn } = withBenchmark()
    expect(sessions.length).toBeGreaterThan(1)
    let copyId: string | undefined
    const after = apply(gb, (d) => {
      copyId = actions.duplicateBenchmark(d, original.id, { withSessions: true }, at)
    })

    const copies = Object.values(after.benchmarkWindows).filter((w) => w.benchmarkId === copyId)
    expect(copies.map((w) => w.label).sort()).toEqual(sessions.map((w) => w.label).sort())
    for (const session of sessions) {
      const twin = copies.find((w) => w.label === session.label)
      if (twin === undefined) throw new Error(`no copy of ${session.label}`)
      expect(twin.id).not.toBe(session.id)
      expect(twin.givenDate).toBe(session.givenDate)
      expect(twin.bands).toEqual(session.bands)
      expect('copyGroupId' in twin).toBe(false)
      const scores = (windowId: string) =>
        resultsIn(after, windowId)
          .map((r) => `${r.studentId}=${String(r.score)}`)
          .sort()
      expect(scores(twin.id)).toEqual(scores(session.id))
      // The original's results are still its own.
      expect(resultsIn(after, session.id)).toEqual(resultsIn(gb, session.id))
    }
  })
})
