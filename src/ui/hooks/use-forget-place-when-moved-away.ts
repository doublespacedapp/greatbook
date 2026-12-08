import { createContext, useContext, useState } from 'react'

// How many times the tab this is drawn in has come back to find things changed: the
// gradebook, the dates, or its own filters. Said by the shell around each tab it keeps.
export const MovedAway = createContext(0)

// Lets go of where the teacher was in a grid when they come back to a tab and what it
// shows is not what they left.
//
// A grid remembers where it is by position, and a position means a child and a piece of
// work only for as long as the rows and columns stay put. See useForgetPlaceOnNewWork,
// which is the same argument for work arriving from another computer; this is the case a
// kept tab adds. A teacher chooses a cell, goes to Setup, adds a student, and comes back:
// the ring is on the same row, and the row is now somebody else.
//
// Any change rather than a change to this grid's own rows, because telling the two apart
// is a comparison each grid would have to write and get right, and the cost of being
// cautious is a ring to put back. Looking something up on another tab changes nothing,
// and the ring is still there on return.
//
// It covers work from another computer too. A tab off the screen has its effects stopped,
// so the hook that listens for that never hears it; the gradebook having changed is what
// is noticed instead.
//
// Adjusted while rendering rather than in an effect, so there is no frame in which the
// ring is drawn on the wrong child. See useFittedSelection for why that is allowed.
export function useForgetPlaceWhenMovedAway(forget: () => void): void {
  const moved = useContext(MovedAway)
  const [seen, setSeen] = useState(moved)
  if (seen !== moved) {
    setSeen(moved)
    forget()
  }
}
