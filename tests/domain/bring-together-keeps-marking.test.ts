import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { type BroughtTogether, bringTogether } from '@/domain/bring-together'
import { type Instant, instant } from '@/domain/dates'
import { parseGradebook } from '@/domain/parse'
import { notesAfter } from '@/domain/removals'
import { type EntityMapName, type Gradebook, ENTITY_MAPS, holdsMarkingIn } from '@/domain/schema'
import { removalKey } from '@/domain/schema'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'

// The promise, checked against cases nobody thought of.
//
// Every other test in this area is a case somebody wrote down after it went wrong, and
// each of the data-loss bugs found so far was a case nobody had. This walks the space
// instead: it builds two copies out of random edits to one ancestor, brings them
// together, and asserts the one thing the merge must never do.
//
// The promise, from bring-together's own header: no marking is ever removed to make two
// copies agree. Stated as something a machine can check -- a marking row that either copy
// holds is in the result, unless the copy that lacks it is on record as having removed
// it. A merge that drops one any other way has broken the promise, whatever route it
// took to get there.
//
// Seeded rather than random, so a failure is a case that can be run again by its number
// rather than one that appeared once in CI and never came back. Widen RUNS to search
// harder; the seeds are independent, so a longer run is strictly more search.
const RUNS = 300
const EDITS_PER_SIDE = 4

const laptop = instant('2026-10-01T09:00:00.000Z')
const desktop = instant('2026-10-01T15:00:00.000Z')

// Deterministic and tiny, because the alternative is a dependency and a test whose
// failures cannot be reproduced from the report alone.
function randomFrom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Rows = Record<string, unknown>
const rowsOf = (gb: Gradebook, map: EntityMapName): Rows => gb[map]

const MARKING = ENTITY_MAPS.filter((map) => holdsMarkingIn(map))

// An edit the way the store commits one, so every deletion carries the note the app would
// have written for it. Without that these copies are documents the app never produces.
function committed(gb: Gradebook, edit: (draft: Gradebook) => void, at: Instant): Gradebook {
  const changed = produce(gb, edit)
  const notes = notesAfter(gb, changed, at)
  return notes === changed.removals
    ? changed
    : produce(changed, (draft) => {
        draft.removals = notes
      })
}

// A handful of shapes of change, drawn at random. Deliberately blunt -- rows are dropped
// and fields are poked rather than actions being called -- because what is being searched
// for is a merge that loses a row, and the merge sees documents rather than intentions.
// Every one of them goes through `committed`, so a dropped row is an explained removal.
function anEdit(gb: Gradebook, pick: () => number, at: Instant, unexplained: boolean): Gradebook {
  const kind = Math.floor(pick() * (unexplained ? 4 : 3))
  if (kind === 0) {
    // Something moved on this side even where nothing was taken out, which is what makes
    // a pair of copies both-changed and so worth merging at all.
    return committed(
      gb,
      (d) => {
        d.meta.name = `Room ${String(Math.floor(pick() * 1000))}`
      },
      at,
    )
  }

  // Only marking, and only rows nothing hangs off. Deleting a section or a subject at
  // random makes a document that does not open, and a merge of two of those is refused
  // before any of this is reached -- so a generator that does it searches nothing. What
  // is being looked for here is a mark lost between two documents that are each fine.
  const map = MARKING[Math.floor(pick() * MARKING.length)]
  if (map === undefined) return gb
  const ids = Object.keys(rowsOf(gb, map))
  const id = ids[Math.floor(pick() * ids.length)]
  if (id === undefined) return gb

  const without = (d: Gradebook): void => {
    const rows = d[map] as unknown as Rows
    ;(d as unknown as Record<string, Rows>)[map] = Object.fromEntries(
      Object.entries(rows).filter(([k]) => k !== id),
    )
  }

  if (kind === 1) {
    // Taken out, with the note the store would have written beside it.
    return committed(gb, without, at)
  }

  if (kind === 3) {
    // Gone, and nothing says why.
    //
    // This is not the app deleting something -- it is the row having been lost some other
    // way, which is the case the whole evidence rule exists for: a restored earlier copy,
    // a sync client swapping in a conflict copy, a Drive revision put back by hand. Made
    // with produce and no note, deliberately, because a generator that only ever produces
    // explained removals cannot search the half of the space where they are unexplained,
    // and that is the half the last bug was in.
    return produce(gb, without)
  }
  // Touched, which is what makes this side count as having changed it.
  return committed(
    gb,
    (d) => {
      const row = (d[map] as unknown as Rows)[id]
      if (typeof row === 'object' && row !== null && 'updatedAt' in row)
        (row as Record<string, unknown>)['updatedAt'] = at
    },
    at,
  )
}

function sideFrom(
  base: Gradebook,
  pick: () => number,
  at: Instant,
  unexplained: boolean,
): Gradebook {
  let gb = base
  for (let i = 0; i < EDITS_PER_SIDE; i += 1) gb = anEdit(gb, pick, at, unexplained)
  return gb
}

type Sweep = { merged: number; questioned: number; failures: string[] }

function sweep(base: Gradebook, unexplained: boolean): Sweep {
  const out: Sweep = { merged: 0, questioned: 0, failures: [] }
  for (let seed = 1; seed <= RUNS; seed += 1) {
    const pick = randomFrom(seed)
    const here = sideFrom(base, pick, laptop, unexplained)
    const there = sideFrom(base, pick, desktop, unexplained)
    const outcome = bringTogether(base, here, there)
    if (outcome.kind === 'together') out.merged += 1
    if (outcome.kind === 'needsTheTeacher') out.questioned += 1
    const lost = markingLostBy(outcome, here, there)
    if (lost.length > 0)
      out.failures.push(
        `seed ${String(seed)}: ${lost.map((one) => `${one.map}:${one.id}`).join(', ')}`,
      )
  }
  return out
}

// Which marking rows a merge is allowed to have dropped, and which it is not.
function markingLostBy(
  outcome: BroughtTogether,
  here: Gradebook,
  there: Gradebook,
): { map: EntityMapName; id: string }[] {
  // Only a completed merge makes a claim about a document. Questions are the merge saying
  // it will not decide, which is the outcome the promise asks for.
  if (outcome.kind !== 'together') return []
  const lost: { map: EntityMapName; id: string }[] = []
  for (const map of MARKING) {
    const result = rowsOf(outcome.gradebook, map)
    for (const side of [here, there]) {
      for (const id of Object.keys(rowsOf(side, map))) {
        if (id in result) continue
        // Dropped. Allowed only where the copy that does not have it says it removed it.
        const other = side === here ? there : here
        const saidSo = removalKey(map, id) in other.removals || removalKey(map, id) in side.removals
        if (!saidSo) lost.push({ map, id })
      }
    }
  }
  return lost
}

describe('the merge keeps its promise about marking', () => {
  it(`drops no unexplained marking across ${String(RUNS)} generated pairs`, () => {
    const base = aGradebookWithSomethingEverywhere()
    expect(parseGradebook(base).isOk()).toBe(true)
    // The fixture has to actually carry marking, or every run below passes by holding
    // nothing. This is the check that keeps the whole file from going quiet.
    for (const map of MARKING) expect(Object.keys(rowsOf(base, map)).length).toBeGreaterThan(0)

    // Removals the app itself made, all of them explained. This is the ordinary two-
    // computer afternoon, and the run where most pairs really do merge -- so it is the
    // one that puts the property in front of a document often enough to mean something.
    const ordinary = sweep(base, false)
    // A floor rather than a target: the point is that the property was put in front of a
    // real merged document many times over, not that any particular share of pairs merge.
    // Around a third of them do, and the rest are questions, which is the merge declining
    // to decide -- also a pass, but not one that exercises anything.
    expect(ordinary.merged).toBeGreaterThan(RUNS / 5)
    expect(ordinary.failures).toEqual([])
  })

  it('turns an unexplained absence into a question rather than a silent drop', () => {
    const base = aGradebookWithSomethingEverywhere()

    // The same sweep with rows also going missing for no stated reason, which is what a
    // restored copy or a rolled-back file looks like from here. The promise is the same
    // one; what changes is that honoring these would break it.
    const rolledBack = sweep(base, true)
    expect(rolledBack.failures).toEqual([])
    // Both outcomes really happened, so neither half of the assertion above is resting on
    // a sweep that never reached it.
    expect(rolledBack.questioned).toBeGreaterThan(0)
    expect(rolledBack.merged).toBeGreaterThan(0)
  })
})
