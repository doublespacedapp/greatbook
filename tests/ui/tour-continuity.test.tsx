// @vitest-environment jsdom
// These tests read inline styles back (color-mix among them), and happy-dom does not keep
// the declarations they assert on.

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createUiPrefsStore } from '@/store'
import type { Stop } from '@/ui/tour/steps'
import { TourHost } from '@/ui/tour/tour-host'

// Going on from one stop to the next is a move, not a blink.
//
// The runner used to be keyed on the stop's id, which reset every measurement by
// remounting -- and took the dimming, the ring and the card off the screen with it on
// every press of Next. The screen went bright, the card vanished, and both came back
// somewhere else: a flicker on every stop.
//
// Nothing here can check what that looked like. What it can check is the thing that
// caused it: whether the elements on screen are the same elements afterwards.

const SOMEWHERE: DOMRect = {
  top: 40,
  left: 60,
  width: 200,
  height: 30,
  bottom: 70,
  right: 260,
  x: 60,
  y: 40,
  toJSON: () => ({}),
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(SOMEWHERE)
})

afterEach(() => {
  vi.restoreAllMocks()
})

// Two stops that both point at something on screen, so neither is waiting for anything.
const stops: Stop[] = [
  { id: 'one', view: null, anchor: 'tab-strip', title: 'The first', body: '.' },
  { id: 'two', view: null, anchor: 'class-picker', title: 'The second', body: '.' },
]

function setUp() {
  const prefs = createUiPrefsStore(`test-${String(Math.random())}`)
  render(
    <>
      <nav data-tour="tab-strip">strip</nav>
      <div data-tour="class-picker">picker</div>
      <TourHost
        stops={stops}
        prefs={prefs}
        onSeen={() => {
          // Not what these tests are about.
        }}
        onEnd={() => {
          // Nor this.
        }}
      />
    </>,
  )
}

describe('going on to the next stop', () => {
  it('keeps the same card on the screen rather than replacing it', async () => {
    const user = userEvent.setup()
    setUp()

    const card = await screen.findByRole('dialog')
    expect(card).toHaveTextContent('The first')

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('The second')
    })
    // The same element, with new words in it.
    expect(screen.getByRole('dialog')).toBe(card)
  })

  it('keeps the same ring, so the dimming never lifts', async () => {
    const user = userEvent.setup()
    setUp()
    await screen.findByRole('dialog')

    const ring = document.querySelector('.tour-moves')
    expect(ring).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('The second')
    })
    expect(document.querySelector('.tour-moves')).toBe(ring)
  })

  // Which is what makes the move a move: the ring is somewhere else afterwards, and it
  // is the same ring that went there.
  it('moves it to the next thing', async () => {
    const user = userEvent.setup()
    setUp()
    await screen.findByRole('dialog')

    const ring = document.querySelector('.tour-moves')
    expect(ring).toHaveStyle({ outline: '1px solid var(--primary)' })

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('The second')
    })
    expect(document.querySelector('.tour-moves')).toHaveStyle({
      outline: '1px solid var(--primary)',
    })
  })
})
