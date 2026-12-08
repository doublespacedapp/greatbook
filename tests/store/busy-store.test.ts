import { describe, expect, it } from 'vitest'

import { createBusyStore, leftUnfinished } from '@/store/busy-store'

// A tab the teacher has left stops holding off work from another computer, and is
// remembered as left unfinished.

describe('a tab set aside', () => {
  it('is remembered as unfinished by how much was open on it', () => {
    const busy = createBusyStore()
    busy.getState().hold('grid')
    busy.getState().hold('grid')
    busy.getState().hold('setup')

    busy.getState().setAside('grid')

    expect(busy.getState().unfinished).toEqual({ grid: 2 })
  })

  it('is not remembered when nothing was open on it', () => {
    const busy = createBusyStore()
    busy.getState().hold('setup')

    busy.getState().setAside('grid')

    expect(busy.getState().unfinished).toEqual({})
  })

  // The whole point of it: what is waiting on a tab nobody is looking at must not keep
  // another computer's work out.
  it('does not hold once its holds are let go', () => {
    const busy = createBusyStore()
    const release = busy.getState().hold('grid')
    expect(busy.getState().busy()).toBe(true)

    busy.getState().setAside('grid')
    release()

    expect(busy.getState().unfinished).toEqual({ grid: 1 })
    expect(busy.getState().busy()).toBe(false)
  })

  it('is forgotten when it comes back', () => {
    const busy = createBusyStore()
    const release = busy.getState().hold('grid')
    busy.getState().setAside('grid')
    release()

    busy.getState().cameBack('grid')

    expect(busy.getState().unfinished).toEqual({})
  })
})

describe('a hold', () => {
  it('counts whether or not it says which tab it is on', () => {
    const busy = createBusyStore()
    const one = busy.getState().hold()
    const two = busy.getState().hold('grid')
    expect(busy.getState().open).toBe(2)

    one()
    expect(busy.getState().busy()).toBe(true)
    two()
    expect(busy.getState().busy()).toBe(false)
    expect(busy.getState().held).toEqual({})
  })

  it('lets go once, however often it is asked to', () => {
    const busy = createBusyStore()
    const one = busy.getState().hold('grid')
    busy.getState().hold('grid')

    one()
    one()

    expect(busy.getState().open).toBe(1)
    expect(busy.getState().held).toEqual({ grid: 1 })
  })
})

// A tab is kept in parts, and a part is named for its tab.
describe('a part of a tab', () => {
  it('counts toward its tab when the tab is set aside with the part on the screen', () => {
    const busy = createBusyStore()
    busy.getState().hold('grid:list')
    busy.getState().hold('grid')

    busy.getState().setAside('grid')

    expect(busy.getState().unfinished).toEqual({ grid: 2 })
  })

  it('is not counted toward a tab whose name its own merely starts with', () => {
    const busy = createBusyStore()
    busy.getState().hold('gridlock')

    busy.getState().setAside('grid')

    expect(busy.getState().unfinished).toEqual({})
  })

  it('left unfinished makes its tab one left unfinished', () => {
    const busy = createBusyStore()
    busy.getState().hold('setup:students')
    busy.getState().setAside('setup:students')

    expect(leftUnfinished(busy.getState().unfinished, 'setup')).toBe(true)
    expect(leftUnfinished(busy.getState().unfinished, 'grid')).toBe(false)
  })

  it('stays remembered when its tab comes back and it does not', () => {
    const busy = createBusyStore()
    busy.getState().hold('setup:students')
    busy.getState().setAside('setup:students')

    busy.getState().cameBack('setup')

    expect(busy.getState().unfinished).toEqual({ 'setup:students': 1 })
  })

  it('is forgotten with its tab, and no other tab with it', () => {
    const busy = createBusyStore()
    busy.getState().hold('setup:students')
    busy.getState().setAside('setup:students')
    busy.getState().hold('grid')
    busy.getState().setAside('grid')

    busy.getState().forget('setup')

    expect(busy.getState().unfinished).toEqual({ grid: 1 })
  })
})
