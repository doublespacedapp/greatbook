import { storage } from '@/copy'
import type { Disagreement } from '@/store'

// The two things the notice under the top bar has to know about the panel.
//
// Their own file because the panel is fetched only when a teacher opens it, and a notice
// that imported them from there would fetch the whole of it to decide whether to offer the
// button at all -- which is the one thing the lazy loading is for.

const said = storage.broughtTogether

// Whether there is anything to go through.
export function howManyDifferences(disagreement: Disagreement): number {
  return disagreement.differences?.questions.length ?? 0
}

// What the notice says above its button: what the app settled on its own, then what is
// left. In one place so that the count and the words about it cannot come apart.
export function differencesSaid(disagreement: Disagreement): string {
  return `${said.mostOfIt} ${said.howMany(howManyDifferences(disagreement))}`
}
