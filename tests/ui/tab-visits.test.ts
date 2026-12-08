import { describe, expect, it } from 'vitest'

import type { Gradebook } from '@/domain/schema'
import { type Showing, firstVisit, visit } from '@/ui/shell/kept-views'

import { aGradebookWithSomethingEverywhere } from '../domain/a-gradebook-with-something-everywhere'

// What a kept tab does on coming back, by what changed while the teacher was elsewhere.

const gb = aGradebookWithSomethingEverywhere()
const range = { kind: 'range' }
const filters = { search: '' }
const then: Showing = { gradebook: gb, range, filters }

// The same gradebook with a student added, and with a subject taken away.
const added: Gradebook = { ...gb, students: { ...gb.students } }
const removed: Gradebook = {
  ...gb,
  subjects: Object.fromEntries(Object.entries(gb.subjects).slice(1)),
}

const back = (now: Showing, unfinished = false) =>
  visit(visit(firstVisit, false, then, false), true, now, unfinished)

describe('a tab coming back', () => {
  it('is exactly as it was when nothing changed', () => {
    expect(back(then)).toEqual(firstVisit)
  })

  it('lets go of the ring, and nothing else, when the gradebook changed', () => {
    expect(back({ ...then, gradebook: added })).toEqual({ ...firstVisit, moved: 1 })
  })

  it('lets go of the ring when the dates changed', () => {
    expect(back({ ...then, range: { kind: 'range' } })).toEqual({ ...firstVisit, moved: 1 })
  })

  it('lets go of the ring when its own filters changed', () => {
    expect(back({ ...then, filters: { search: '' } })).toEqual({ ...firstVisit, moved: 1 })
  })

  it('is built again when something was removed', () => {
    expect(back({ ...then, gradebook: removed })).toEqual({ ...firstVisit, build: 1 })
  })

  // The one case the teacher is told about.
  it('counts what it closed, when it is built again with something open on it', () => {
    expect(back({ ...then, gradebook: removed }, true)).toEqual({
      ...firstVisit,
      build: 1,
      lost: 1,
    })
  })

  it('closes nothing when it is kept, whatever was open on it', () => {
    expect(back({ ...then, gradebook: added }, true).lost).toBe(0)
  })
})

describe('a tab that is not changing sides', () => {
  it('answers with what it was given', () => {
    expect(visit(firstVisit, true, then, false)).toBe(firstVisit)
    const away = visit(firstVisit, false, then, false)
    expect(visit(away, false, { ...then, gradebook: removed }, false)).toBe(away)
  })
})
