import { useEffect } from 'react'

import { useStores } from '../app-context'
import { useForgetPlaceWhenMovedAway } from './use-forget-place-when-moved-away'

// Lets go of where the teacher was in a grid when work arrives from another computer.
//
// A grid remembers where it is by position -- which row, which column -- and that is the
// right way round for everything a teacher does, because a block of cells is a rectangle
// and not a set of children. It stops being right for exactly one event: a gradebook
// arriving from somewhere else can have a student added, removed or reordered, and then
// the row the ring is sitting on is a different child than it was. The next M, L, Delete
// or paste would go to them.
//
// So the ring is dropped rather than followed. The teacher loses their place, which is a
// small annoyance once in a while against a mark landing on the wrong child, and it is
// certain rather than argued: there is no case left where a position means something
// different from what it meant when the teacher chose it.
//
// Keying the ring by student and assignment id instead was the other way to do this. It
// is a worse trade here, because every range, paste and clipboard path in the grid is
// written in positions and would have to translate, so the fix would be spread across all
// of them to save an occasional lost selection.
//
// The same letting go happens when the teacher comes back to a tab and finds what it shows
// has changed, and it is done from here so that a grid which asks for the one gets the
// other. They are one promise -- a position is dropped whenever it may have stopped
// meaning what it meant -- and a grid that kept half of it would be the grid a mark lands
// on the wrong child in. See useForgetPlaceWhenMovedAway.
export function useForgetPlaceOnNewWork(forget: () => void): void {
  const stores = useStores()
  useEffect(() => stores.copies.subscribeTookUpWork(forget), [stores, forget])
  useForgetPlaceWhenMovedAway(forget)
}
