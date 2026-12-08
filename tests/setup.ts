/* eslint-disable @typescript-eslint/no-empty-function */
import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'

import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// Without globals, Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup()
})

// The sample class is dated to the 2026-27 school year: its Quarter 1 runs 2026-09-08 to
// 2026-10-30, Quarter 2 starts 2026-11-02, its assignments fall on 2026-10-02 through
// 2026-10-15, and every row is stamped FIXTURE_TIME, 2026-10-16T12:00Z. Which grading
// period a tab opens on, what counts as late, and which day the calendar shows all come
// from the clock, so the clock is pinned to a Tuesday inside Quarter 1 that is after the
// last assignment and after FIXTURE_TIME in every time zone. Without this, the suite reads
// a different gradebook once the real date leaves Quarter 1: on 2026-11-02 every grid test
// began opening on a Quarter 2 with nothing in it.
//
// Without vi.useFakeTimers this fakes Date alone, not timers. A test that calls
// vi.useFakeTimers starts its clock at this time; one that calls vi.useRealTimers drops the
// pin, so it is set again before each test. It is also set here at load so that what a
// test module reads while it is imported agrees with what the code under test reads.
const PINNED_TIME = new Date('2026-10-20T12:00:00')
vi.setSystemTime(PINNED_TIME)
beforeEach(() => {
  vi.setSystemTime(PINNED_TIME)
})

// How long findBy waits before giving up, which is one second by default.
//
// Most of what these tests wait for is a tab view arriving: the shell fetches them one at a
// time (see the lazy imports in tabs.tsx), and a fetch that takes longer than a second on a
// busy machine failed as "the button is not there" -- an assertion about the interface,
// reported against a test that was right and an app that was working. Ten seconds is
// still short enough that a view which genuinely never arrives fails the run rather than
// hanging it. It was three until a full run on twenty workers took longer than that to
// fetch the Tabs and Setup views.
configure({ asyncUtilTimeout: 10_000 })

// jsdom has no ResizeObserver; the virtualized grid asks for one.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub
}

// jsdom lays nothing out, so the grid's scroll container measures 0 by 0 and the
// virtualizer renders no rows. Give the grid a Chromebook-sized viewport.
const gridSize = (el: HTMLElement, own: number, value: number) =>
  el.getAttribute('role') === 'grid' || el.hasAttribute('data-grid-scroller') ? value : own
const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get(this: HTMLElement) {
    const own = (originalOffsetWidth?.get?.call(this) as number | undefined) ?? 0
    return gridSize(this, own, 1366)
  },
})
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get(this: HTMLElement) {
    const own = (originalOffsetHeight?.get?.call(this) as number | undefined) ?? 0
    return gridSize(this, own, 768)
  },
})

// jsdom has no file dialogs, and the app now turns away a browser that cannot be given a
// file to write to. That check is what stands between a teacher and keeping a year of
// work in browser storage alone, so it runs before anything is drawn -- which would mean
// every test of every view rendering the "open this in Chrome or Edge" screen instead.
//
// So jsdom is presented as a browser that has the dialogs, because the thing it is
// standing in for is Chrome and not Safari. The stubs throw if anything actually opens
// one: no test should reach a real dialog, and a test that starts to should say so rather
// than quietly get undefined back.
const noDialogsHere = () => {
  throw new Error('a test opened a real file dialog; hand in a fake place instead')
}
const withPickers = window as typeof window & {
  showSaveFilePicker?: () => never
  showOpenFilePicker?: () => never
}
withPickers.showSaveFilePicker ??= noDialogsHere
withPickers.showOpenFilePicker ??= noDialogsHere

// Radix popovers call these; jsdom does not implement them.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}
if (typeof Element.prototype.hasPointerCapture !== 'function') {
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.setPointerCapture = () => {}
}
