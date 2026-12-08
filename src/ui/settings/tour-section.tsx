import { settings } from '@/copy'

import { usePrefs } from '../app-context'
import { Block } from '../components/frames'
import { Button } from '../components/ui/button'
import { tabsTour } from '../tour/tours'
import { useTour } from '../tour/use-tour'

// Where the tour lives once the offer under the top bar has been answered.
//
// Two controls, because they are two different things. Taking the tour runs it from the
// beginning whatever has been seen before, which is what somebody asking for it here
// means. Forgetting is the rarer one: it empties both lists, so the offer comes back and
// every stop counts as new again.
export function TourSection() {
  const seen = usePrefs((p) => p.seenTourStops)
  const declined = usePrefs((p) => p.declinedTourStops)
  const forget = usePrefs((p) => p.forgetTourStops)
  const { start } = useTour()

  const known = seen.length + declined.length > 0

  return (
    <Block
      tourAnchor="settings-tour"
      title={settings.tour.take}
      action={
        <>
          {known && (
            <Button variant="outline" size="sm" onClick={forget}>
              {settings.tour.showEveryStepAgain}
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => {
              start(tabsTour.id)
            }}
          >
            {settings.tour.take}
          </Button>
        </>
      }
    />
  )
}
