import { describe, expect, it } from 'vitest'

import { bringTogether, sameRow } from '@/domain/bring-together'
import { canonicalJson } from '@/domain/canonical'
import { buildLargeGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { ENTITY_MAPS } from '@/domain/schema'

// What bringing two copies together costs, on the largest gradebook the app is meant to
// hold, and -- more importantly -- whether the cheap way it compares two rows agrees with
// the app's one definition of two copies holding the same values.
//
// The numbers are printed rather than asserted, for the reason grid-cost gives: a timing
// assertion is flaky on a machine running thirty other test files. The agreement below is
// asserted, because that one is not about timing at all.
//
// The lesson this file exists to keep: the first version answered "are these two rows the
// same" by writing both of them out as text and comparing the text, which is what
// canonicalJson is for at the level of a whole document. Per row it cost four hundred
// milliseconds of a teacher's afternoon -- a hundred thousand small strings built and
// thrown away to answer a question that stops at the first field that differs, and which
// for almost every row in a real merge differs nowhere at all.
const GENEROUS = 60_000

// The same two fields the merge leaves out, taken out the expensive way: whatever
// canonicalJson says about what is left is what the cheap comparison has to agree with.
const asCanonicalText = (row: Record<string, unknown>): string =>
  canonicalJson(
    Object.fromEntries(
      Object.entries(row).filter(
        ([field, value]) => field !== 'updatedAt' && field !== 'sortOrder' && value !== undefined,
      ),
    ),
  )

describe('what bringing two copies together costs', () => {
  it(
    'reports the parts',
    () => {
      const base = buildLargeGradebook()
      const rows = ENTITY_MAPS.reduce(
        (count, map) => count + Object.keys(base[map] as Record<string, unknown>).length,
        0,
      )
      const ours = structuredClone(base)
      const theirs = structuredClone(base)
      // An afternoon of marking on each computer, on different children.
      for (const score of Object.values(ours.scores).slice(0, 200))
        score.status = { kind: 'scored', value: 7 }
      for (const score of Object.values(theirs.scores).slice(200, 400))
        score.status = { kind: 'scored', value: 8 }

      const time = (label: string, fn: () => void) => {
        const started = performance.now()
        fn()
        console.log(label, `${(performance.now() - started).toFixed(0)}ms`)
      }

      console.log('rows', rows)
      // For contrast, and because both are part of what a merge costs: the document is
      // validated on the way out, and writing one out whole is what an open already does
      // twice over.
      time('parseGradebook', () => {
        parseGradebook(base)
      })
      time('canonicalJson', () => {
        canonicalJson(base)
      })
      time('bringTogether', () => {
        bringTogether(base, ours, theirs)
      })

      expect(bringTogether(base, ours, theirs).kind).toBe('together')
    },
    GENEROUS,
  )

  it('compares two rows the same way canonicalJson would', () => {
    // Over every row of a full gradebook, against a copy with real edits in it, so both
    // answers are exercised. A cheap comparison that drifted from the expensive one would
    // show up as a merge quietly disagreeing with the open that had just called two copies
    // identical -- and there would be nothing on any screen to say which was right.
    const gb = buildLargeGradebook()
    const other = structuredClone(gb)
    for (const score of Object.values(other.scores).slice(0, 500))
      score.status = { kind: 'scored', value: 3 }
    for (const student of Object.values(other.students).slice(0, 20))
      student.firstName = `${student.firstName}x`

    let same = 0
    let different = 0
    for (const map of ENTITY_MAPS) {
      const mine = gb[map] as Record<string, Record<string, unknown>>
      const yours = other[map] as Record<string, Record<string, unknown>>
      for (const [id, row] of Object.entries(mine)) {
        const theirRow = yours[id]
        if (theirRow === undefined) continue
        const agreesAsText = asCanonicalText(row) === asCanonicalText(theirRow)
        expect(sameRow(row, theirRow), `${map}.${id}`).toBe(agreesAsText)
        if (agreesAsText) same += 1
        else different += 1
      }
    }

    // Both answers really were exercised, rather than thirty thousand easy ones.
    expect(same).toBeGreaterThan(30_000)
    expect(different).toBeGreaterThan(400)
  })

  it('ignores the two fields it is meant to, and nothing else', () => {
    const row = { id: 'one', title: 'Quiz 3', updatedAt: 'a', sortOrder: 1 }

    expect(sameRow(row, { ...row, updatedAt: 'b', sortOrder: 99 })).toBe(true)
    expect(sameRow(row, { ...row, title: 'Quiz 4' })).toBe(false)
    // A field set to nothing is the same as one that is not there, because that is what
    // writing the document out does to it.
    expect(sameRow(row, { ...row, description: undefined })).toBe(true)
    expect(sameRow(row, { ...row, description: 'x' })).toBe(false)
    // Key order is not a difference a teacher made.
    expect(sameRow({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
    // A nested updatedAt is a value like any other, and is not skipped: only a row's own is.
    expect(sameRow({ inner: { updatedAt: 'a' } }, { inner: { updatedAt: 'b' } })).toBe(false)
    // Lists are compared in order, because some of them carry their meaning in it.
    expect(sameRow({ tags: ['a', 'b'] }, { tags: ['b', 'a'] })).toBe(false)
    // A field added inside a nested value is a difference as well, and counting the fields
    // on both sides is the only thing that notices: walking one side's fields finds every
    // one of them present on the other and says the two agree. The row's own fields were
    // counted and the nested ones were not, so a standard that gained the code it came from
    // under source, or a mark that gained a reason under status, read as no change at all.
    expect(sameRow({ inner: { a: 1 } }, { inner: { a: 1, b: 2 } })).toBe(false)
    expect(sameRow({ inner: { a: 1, b: 2 } }, { inner: { a: 1 } })).toBe(false)
    expect(sameRow({ inner: { a: 1, b: undefined } }, { inner: { a: 1 } })).toBe(true)
  })
})
