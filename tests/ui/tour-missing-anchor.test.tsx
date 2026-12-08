import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createUiPrefsStore } from '@/store'
import type { Stop } from '@/ui/tour/steps'
import { TourHost } from '@/ui/tour/tour-host'

// What happens when a stop points at something that is not on the screen.
//
// Every stop is checked against the gradebook before a tour starts, so this should not
// happen; reaching it means a stop names an element that was renamed or removed. That
// makes it a fault, and a fault here must not cost the teacher anything: not a dimmed
// screen with no way forward, and not a step that vanishes out of a count that already
// included it. The stop is read in the middle of the screen instead, with nothing ringed.
//
// Nothing is rendered here but the runner, so the anchors it looks for genuinely are not
// there -- which is the situation, exactly.

function hostFor(stops: readonly Stop[], onEnd: () => void) {
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  render(
    <TourHost
      stops={stops}
      prefs={prefs}
      onSeen={() => {
        // Not what these tests are about.
      }}
      onEnd={onEnd}
    />,
  )
  return prefs
}

// About two seconds of frames, so the wait needs longer than that.
const LONGER_THAN_THE_WAIT = 6000

const missing: Stop = {
  // Nothing in this test renders a band key.
  id: 'points-at-nothing',
  view: null,
  anchor: 'benchmark-band-key',
  title: 'Not here',
  body: '.',
}

beforeEach(() => {
  // Said out loud so a renamed anchor is noticed in development. Silenced here, where it
  // is the thing under test.
  vi.spyOn(console, 'warn').mockImplementation(() => {
    // Nothing.
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a stop whose element never turns up', () => {
  it('is read anyway rather than passed over', async () => {
    hostFor([missing, { id: 'next', view: null, anchor: null, title: 'Here', body: '.' }], () => {
      // Not what this test is about.
    })

    // Its own words, not the next stop's, and still the first of two.
    const card = await screen.findByRole('dialog')
    expect(card).toHaveTextContent('Not here')
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument()
    expect(card).not.toHaveClass('invisible')

    // And it stays that way rather than being advanced past once the wait runs out.
    await new Promise((resolve) => setTimeout(resolve, 3000))
    expect(screen.getByRole('dialog')).toHaveTextContent('Not here')
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument()
  }, 10000)

  it('says so where a developer will see it', async () => {
    hostFor([missing], () => {
      // Not what this test is about.
    })
    await waitFor(
      () => {
        expect(console.warn).toHaveBeenCalled()
      },
      { timeout: LONGER_THAN_THE_WAIT },
    )
  })

  // Nothing is ringed, because there is nothing to ring. The dimming is the ring's own
  // shadow and stays whatever the ring is around, so the screen does not go bright while
  // a stop is looking and dark again when it finds something.
  it('rings nothing while it is looking', () => {
    hostFor([missing], () => {
      // Not what this test is about.
    })
    const ring = document.querySelector('.tour-moves')
    expect(ring).not.toBeNull()
    expect(ring).toHaveStyle({ outline: 'none' })
  })
})
