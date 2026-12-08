import { useContext } from 'react'

import { shell } from '@/copy'
import { leftUnfinished } from '@/store/busy-store'

import { BusyScope, useUnfinished } from '../hooks/use-hold-while-busy'
import { HoverHint } from './hover-hint'

// The dot that says something was left open somewhere the teacher is not looking: on a
// tab in the bar, on the other choice of a switch, on a row of the Setup rail.
//
// A dot, because none of those has room for a word; it says what it means on hover and to
// a screen reader. It is never on the place being looked at, where the open thing is in
// plain sight.
export function UnfinishedMark({ on }: { on: string }) {
  return (
    <HoverHint hint={shell.keptTab.unfinished(on)}>
      <span data-unfinished="" className="text-primary ml-1">
        <span aria-hidden>●</span>
        <span className="sr-only">{shell.keptTab.unfinished(on)}</span>
      </span>
    </HoverHint>
  )
}

// Whether a part of the tab this is drawn on was left with something open on it, asked by
// the part's name. The tab is whichever one is around the asker, so a switch or a rail
// does not have to be told where it is. See KeptPart.
export function usePartUnfinished(): (part: string) => boolean {
  const tab = useContext(BusyScope)?.split(':')[0]
  const unfinished = useUnfinished()
  return (part) => tab !== undefined && leftUnfinished(unfinished, `${tab}:${part}`)
}
