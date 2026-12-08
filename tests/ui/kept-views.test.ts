import { describe, expect, it } from 'vitest'

import type { SectionId } from '@/domain/ids'
import type { TabKey } from '@/domain/schema'
import { type Kept, keepStep, nothingKept } from '@/ui/shell/kept-views'

// Which tabs the shell keeps mounted, as a function of what it kept before and what is on
// the screen now.

const room1 = 'room-1' as SectionId
const room2 = 'room-2' as SectionId
const bar: TabKey[] = ['setup', 'grid', 'behaviors', 'calendar']

const after = (steps: [SectionId, TabKey | undefined, TabKey[]][]): Kept =>
  steps.reduce(
    (kept, [section, shown, drawn]) => keepStep(kept, section, shown, drawn),
    nothingKept,
  )

describe('keepStep', () => {
  it('keeps a tab from the first time it is shown', () => {
    expect(after([[room1, 'grid', bar]]).keys).toEqual(['grid'])
  })

  it('goes on keeping a tab the teacher has left', () => {
    const kept = after([
      [room1, 'grid', bar],
      [room1, 'calendar', bar],
      [room1, 'grid', bar],
    ])
    expect(kept.keys).toEqual(['grid', 'calendar'])
  })

  it('keeps every tab through a screen that is not a tab', () => {
    const kept = after([
      [room1, 'grid', bar],
      [room1, 'calendar', bar],
      [room1, undefined, bar],
    ])
    expect(kept.keys).toEqual(['grid', 'calendar'])
  })

  it('lets go of every tab but the one on screen when the class changes', () => {
    const kept = after([
      [room1, 'grid', bar],
      [room1, 'calendar', bar],
      [room2, 'calendar', bar],
    ])
    expect(kept).toEqual({ sectionId: room2, keys: ['calendar'] })
  })

  it('lets go of a tab the class has switched off', () => {
    const kept = after([
      [room1, 'behaviors', bar],
      [room1, 'grid', bar],
      [room1, 'grid', ['setup', 'grid', 'calendar']],
    ])
    expect(kept.keys).toEqual(['grid'])
  })

  // The shell tells that nothing changed by identity, and sets state when it did. A new
  // object for the same answer would be a render that never settles.
  it('answers with what it was given when nothing changed', () => {
    const kept = after([
      [room1, 'grid', bar],
      [room1, 'calendar', bar],
    ])
    expect(keepStep(kept, room1, 'grid', [...bar])).toBe(kept)
    expect(keepStep(kept, room1, undefined, [...bar])).toBe(kept)
  })
})
