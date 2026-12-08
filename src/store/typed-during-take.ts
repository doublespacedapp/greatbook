import { bringTogether } from '@/domain/bring-together'
import type { Gradebook } from '@/domain/schema'

// A mark typed while take() was writing what came back to the copy on this computer.
//
// take() has already recorded the copy there as agreed and seen, so nothing that comes
// after will find the two apart: leaving what is on screen for autosave to carry out would
// send it back over the other computer's work unasked. So the two are brought together
// here instead, against what was on screen when the pull decided -- the typing on one side,
// what was taken on the other.
//
// A cell changed both there and in the moment of typing goes to the typing, which is the
// later of the two. Undefined only where the two cannot be brought together at all.
export function withWhatWasTyped(
  decidedFrom: Gradebook,
  typed: Gradebook,
  taken: Gradebook,
): Gradebook | undefined {
  const first = bringTogether(decidedFrom, typed, taken)
  if (first.kind === 'together') return first.gradebook
  if (first.kind === 'cannotBeDone') return undefined
  const answers = new Map(first.questions.map((question) => [question.key, 'here' as const]))
  const again = bringTogether(decidedFrom, typed, taken, answers)
  return again.kind === 'together' ? again.gradebook : undefined
}
