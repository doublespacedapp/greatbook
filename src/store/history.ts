import type { Gradebook } from '@/domain/schema'

// Undo history over whole gradebook snapshots. Immer produces structurally shared
// objects, so a snapshot costs only the changed path. Capped so a long grading
// session does not grow without bound.

export const HISTORY_LIMIT = 200

export type History = {
  past: Gradebook[]
  future: Gradebook[]
}

export const emptyHistory: History = { past: [], future: [] }

export function record(history: History, previous: Gradebook): History {
  const past = [...history.past, previous]
  if (past.length > HISTORY_LIMIT) past.shift()
  return { past, future: [] }
}

export function stepBack(
  history: History,
  current: Gradebook,
): { history: History; gradebook: Gradebook } | undefined {
  const previous = history.past[history.past.length - 1]
  if (previous === undefined) return undefined
  return {
    history: { past: history.past.slice(0, -1), future: [current, ...history.future] },
    gradebook: previous,
  }
}

export function stepForward(
  history: History,
  current: Gradebook,
): { history: History; gradebook: Gradebook } | undefined {
  const next = history.future[0]
  if (next === undefined) return undefined
  return {
    history: { past: [...history.past, current], future: history.future.slice(1) },
    gradebook: next,
  }
}
