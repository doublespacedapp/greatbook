import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { common } from '@/copy'
import { ColorPicker } from '@/ui/components/color-picker'

// Controlled from outside, as every call site is: the gradebook holds the color and
// the picker is handed it back.
function setup(start = '#112233') {
  const seen: string[] = []
  function Harness() {
    const [color, setColor] = useState(start)
    return (
      <ColorPicker
        value={color}
        onChange={(next) => {
          seen.push(next)
          setColor(next)
        }}
      />
    )
  }
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: common.colorLabel }))
  return {
    seen,
    wheel: () => screen.getByLabelText(common.pickAnyColor),
    swatch: () => screen.getByRole('button', { name: common.colorLabel }),
  }
}

function dragThrough(wheel: HTMLElement, colors: readonly string[]) {
  for (const color of colors) {
    fireEvent.change(wheel, { target: { value: color } })
    act(() => {
      vi.advanceTimersByTime(10)
    })
  }
}

describe('the color picker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('passes up only the color a drag settles on', () => {
    const { seen, wheel } = setup()
    dragThrough(wheel(), ['#aa0000', '#bb0000', '#cc0000', '#dd0000'])
    expect(seen).toEqual([])

    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(seen).toEqual(['#dd0000'])
  })

  it('shows the color under the pointer while the drag is still moving', () => {
    const { wheel, swatch } = setup()
    dragThrough(wheel(), ['#aa0000', '#bb0000'])
    expect(swatch()).toHaveStyle({ background: '#bb0000' })
  })

  it('keeps the color the drag ended on when the picker closes first', () => {
    const { seen, wheel } = setup()
    dragThrough(wheel(), ['#aa0000', '#0000cd'])
    fireEvent.keyDown(screen.getByLabelText(common.pickAnyColor), { key: 'Escape' })
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(seen).toEqual(['#0000cd'])
  })

  it('passes up a suggested color as soon as it is clicked', () => {
    const { seen } = setup()
    const [suggested] = screen.getAllByRole('button', { name: /^#[0-9a-f]{6}$/i })
    if (!suggested) throw new Error('no suggested colors')
    fireEvent.click(suggested)
    expect(seen).toEqual([suggested.getAttribute('aria-label')?.toLowerCase()])
  })
})
