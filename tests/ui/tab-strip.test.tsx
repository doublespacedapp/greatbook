import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { View } from '@/store'
import { TabStrip } from '@/ui/shell/tab-strip'
import { tabsFor } from '@/ui/shell/tabs'

// The tab strip draws every tab and wraps when the row is too narrow. It does not scroll.
//
// jsdom lays nothing out, so whether nine tabs fit a given window is checked in a browser
// by scripts/tab-bar-walk.mjs. What is checked here is what the strip is made of: one
// button per tab, the open one marked, and no scrolling machinery on the row.

const tabs = tabsFor(undefined)

function strip(view: View, onPick: (key: View) => void = () => undefined) {
  render(<TabStrip tabs={tabs} view={view} onPick={onPick} />)
  return screen.getByRole('navigation')
}

describe('the tab strip', () => {
  it('draws one button per tab, in order', () => {
    const nav = strip('grid')

    const drawn = within(nav)
      .getAllByRole('button')
      .map((b) => b.textContent)

    expect(drawn).toEqual(tabs.map((t) => t.label))
    expect(drawn.length).toBeGreaterThan(1)
  })

  it('marks the open tab, and only that one, as the current page', () => {
    const nav = strip('grid')

    const current = within(nav)
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-current') === 'page')

    expect(current.map((b) => b.textContent)).toEqual(['Grades'])
  })

  it('hands the tab that was clicked to the caller', () => {
    const onPick = vi.fn()
    const nav = strip('grid', onPick)

    fireEvent.click(within(nav).getByRole('button', { name: 'Setup' }))

    expect(onPick).toHaveBeenCalledWith('setup')
  })

  it('wraps and does not scroll', () => {
    const nav = strip('grid')

    expect(nav.className).toContain('flex-wrap')
    expect(nav.className).not.toContain('overflow')
  })

  // The strip used to turn a vertical wheel into sideways scrolling and cancel it. With
  // nothing to scroll, the wheel belongs to the page.
  it('leaves the wheel to the page', () => {
    const nav = strip('grid')

    const e = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    nav.dispatchEvent(e)

    expect(e.defaultPrevented).toBe(false)
  })
})
