import { useEffect, useMemo } from 'react'

import { tour } from '@/copy'

import { useGradebookState, usePremium, usePrefs } from '../app-context'
import { Button } from '../components/ui/button'
import { type StopContext, chooseSource, tourSection, unseenStops, withTabIntros } from './steps'
import { tabsTour } from './tours'
import { useTour } from './use-tour'

// The offer, as a card in the middle of the screen rather than a line under the top bar.
//
// It looks like the tour it is offering, which is the point: the same card, in the same
// place the first stop appears, so pressing the button carries straight on rather than
// moving the teacher's eye somewhere new. A line along the top would also be competing
// with the three other things that can appear there, and read as one more notice to
// scroll past.
//
// What it counts is stops the teacher has neither seen nor waved away, and that can be
// shown right now. All three conditions matter:
//
//   - unseen, so finishing the tour ends the offer,
//   - not declined, so "Not now" is an answer and not a delay,
//   - and showable, so a stop about a feature this class does not use waits quietly
//     instead of nagging about something that is not there.
//
// The last of those is what makes a stop added in a later release work. It is in neither
// list, so it surfaces on its own, once, when it first has something to point at.
export function TourOffer() {
  const gb = useGradebookState((s) => s.gradebook)
  const premium = usePremium((p) => p.premium)
  const sectionId = usePrefs((p) => p.sectionId)
  const seen = usePrefs((p) => p.seenTourStops)
  const declined = usePrefs((p) => p.declinedTourStops)
  const noteDeclined = usePrefs((p) => p.noteTourStopsDeclined)
  const { start, running } = useTour()

  // Both held still between renders, because the Escape handler below depends on the
  // list and would otherwise take itself off and put itself back on every render.
  const ctx: StopContext | undefined = useMemo(
    () => (gb === null ? undefined : { gb, sectionId: tourSection(gb, sectionId), premium }),
    [gb, sectionId, premium],
  )
  const waiting = useMemo(
    () => (ctx === undefined ? [] : unseenStops(tabsTour, ctx, seen, declined)),
    [ctx, seen, declined],
  )
  const showing = !running && waiting.length > 0

  // Exactly what was on offer, and nothing else. Recording the whole tour would silence
  // stops that cannot be shown yet, and those are the ones a later release needs to be
  // able to raise.
  const notNow = () => {
    noteDeclined(waiting.map((s) => s.id))
  }

  // Escape says no, the same as the button does. Above the early return, because a hook
  // cannot be reached on only some renders.
  useEffect(() => {
    if (!showing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      noteDeclined(waiting.map((s) => s.id))
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [noteDeclined, showing, waiting])

  if (!showing || ctx === undefined) return null

  // Whether the whole tour is ahead of them or only a part of it.
  const firstTime = !tabsTour.stops.some((s) => seen.includes(s.id))
  // Asked of the same function the tour itself will ask, so what the card says about the
  // sample class matches what the tour then does.
  const sample = chooseSource(ctx) === 'sampleClass'

  return (
    <>
      {/* Dimmed, and taking the clicks, so the card is answered rather than lost behind
          the first thing the teacher does. Two words answer it either way. */}
      <div
        aria-hidden
        className="fixed inset-0 z-[60] bg-black/45 print:hidden"
        onPointerDown={(e) => {
          e.preventDefault()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-offer-title"
        aria-describedby="tour-offer-body"
        className="bg-card fixed top-1/2 left-1/2 z-[70] w-80 -translate-x-1/2 -translate-y-1/2 rounded-lg border p-4 shadow-lg print:hidden"
      >
        <h2 id="tour-offer-title" className="text-sm font-semibold">
          {tour.offer.title(firstTime)}
        </h2>
        <p id="tour-offer-body" className="text-muted-foreground mt-1 text-sm">
          {tour.offer.body(firstTime, sample)}
        </p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={notNow}>
            {tour.offer.notNow}
          </Button>
          <Button
            size="sm"
            autoFocus
            onClick={() => {
              // Exactly what was counted, and the stop that opens each of their tabs.
              // Pressing this on the offer of new features used to replay the whole tour
              // from the first stop, which is not what either the words or the count
              // said. The intros come along because a single new stop shown alone is a
              // jump onto a control the teacher did not navigate to.
              start(tabsTour.id, {
                only: withTabIntros(tabsTour, waiting).map((s) => s.id),
              })
            }}
          >
            {tour.offer.start}
          </Button>
        </div>
      </div>
    </>
  )
}
