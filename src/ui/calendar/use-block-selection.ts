import { useCallback, useMemo, useState } from 'react'

import type { CalendarDate } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'

// Which blocks a teacher has picked out, to act on together.
//
// The selected thing is an occurrence -- one block on one date -- and not a block. Three
// things force that and none of them is a preference:
//
//   Every scope decision needs the date. dropOccurrence and editOccurrence both take one,
//   and there is no date-free way to say "just this one".
//
//   The panel is already an occurrence: { kind: 'block', blockId, date }. A selection keyed
//   any other way would disagree with the thing it opens.
//
//   A sweep across Tuesday and Wednesday of a five-day block means two occurrences, not the
//   whole row. Blocks are rows; what is on the screen is occurrences.
//
// A set of keys rather than the grid's anchor/head rectangle. That shape presumes a lattice
// where every address exists and "between" means something -- rows and columns. Blocks are
// sparse, different heights, laned around each other and split across two tracks, so there
// is no occurrence between two others and a range would have nothing to range over. Shift
// adds one; it does not sweep from the last.

export type Occurrence = { readonly blockId: TimeBlockId; readonly date: CalendarDate }

// The pair as one string, which is what the set holds. Two ids that cannot contain the
// separator, so the key parses back unambiguously and two different pairs cannot collide.
export const occurrenceKey = (blockId: TimeBlockId, date: CalendarDate): string =>
  `${blockId}|${date}`

export type BlockSelection = {
  // Whether this exact occurrence is picked.
  readonly has: (blockId: TimeBlockId, date: CalendarDate) => boolean
  // Whether any occurrence of this block is picked, on any date.
  //
  // What the faint ring is drawn from. A block that repeats is one row on five days, and a
  // teacher who picked Tuesday's copy is owed both answers at once: this is the one I
  // chose, and these others are the same row. Without the second the week stops saying that
  // five boxes are one thing; without the first a sweep that caught one Tuesday would light
  // up all five and misrepresent what Delete is about to do.
  readonly hasAnyOf: (blockId: TimeBlockId) => boolean
  readonly size: number
  readonly all: readonly Occurrence[]
  readonly only: (at: Occurrence) => void
  readonly add: (at: Occurrence) => void
  readonly toggle: (at: Occurrence) => void
  readonly replaceAll: (with_: readonly Occurrence[]) => void
  readonly clear: () => void
}

export function useBlockSelection(): BlockSelection {
  const [chosen, setChosen] = useState<readonly Occurrence[]>([])

  const keys = useMemo(
    () => new Set(chosen.map((at) => occurrenceKey(at.blockId, at.date))),
    [chosen],
  )
  const blocks = useMemo(() => new Set(chosen.map((at) => at.blockId)), [chosen])

  const has = useCallback(
    (blockId: TimeBlockId, date: CalendarDate) => keys.has(occurrenceKey(blockId, date)),
    [keys],
  )
  const hasAnyOf = useCallback((blockId: TimeBlockId) => blocks.has(blockId), [blocks])

  const only = useCallback((at: Occurrence) => {
    setChosen([at])
  }, [])
  const add = useCallback((at: Occurrence) => {
    setChosen((was) =>
      was.some((one) => one.blockId === at.blockId && one.date === at.date) ? was : [...was, at],
    )
  }, [])
  const toggle = useCallback((at: Occurrence) => {
    setChosen((was) =>
      was.some((one) => one.blockId === at.blockId && one.date === at.date)
        ? was.filter((one) => !(one.blockId === at.blockId && one.date === at.date))
        : [...was, at],
    )
  }, [])
  const replaceAll = useCallback((with_: readonly Occurrence[]) => {
    setChosen([...with_])
  }, [])
  const clear = useCallback(() => {
    setChosen((was) => (was.length === 0 ? was : []))
  }, [])

  return useMemo(
    () => ({
      has,
      hasAnyOf,
      size: chosen.length,
      all: chosen,
      only,
      add,
      toggle,
      replaceAll,
      clear,
    }),
    [has, hasAnyOf, chosen, only, add, toggle, replaceAll, clear],
  )
}
