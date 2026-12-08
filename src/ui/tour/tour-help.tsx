import { useContext } from 'react'
import { CircleQuestionMark } from 'lucide-react'

import type { View } from '@/store'

import { HoverHint } from '../components/hover-hint'
import { Button } from '../components/ui/button'
import { OpenSampleContext } from './open-sample'
import { tabsTour } from './tours'
import { useTour } from './use-tour'

// The question mark at the end of a tab's own toolbar, which runs that tab's stops and
// stops there.
//
// One tab's worth, numbered from one, because the button asks a question about the tab in
// front of the teacher and walking them on through the six tabs after it is not an answer
// to it. The first of those stops is the one that opens the tab, so it starts by saying
// what the tab is for.
//
// A teacher who has reached a tab and wants to know what it is for is almost always a
// teacher with work on it, so this is the path that will usually run on their own class
// rather than on the sample.
export function TourHelp({ view, label }: { view: View; label: string }) {
  const { start, running } = useTour()
  // Null everywhere but inside a sample class. See OpenSampleContext: the provider is
  // above the sample and cannot see it, so the press is what carries it.
  const inSample = useContext(OpenSampleContext)
  if (running) return null

  return (
    <HoverHint hint={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        onClick={() => {
          start(tabsTour.id, { view, ...(inSample === null ? {} : { inSample }) })
        }}
      >
        <CircleQuestionMark />
      </Button>
    </HoverHint>
  )
}
