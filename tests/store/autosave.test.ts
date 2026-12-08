import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, startAutosave } from '@/store'

describe('autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('persists during continuous typing without waiting for a pause', async () => {
    const repository = createMemoryRepository()
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    const stop = startAutosave(store, { debounceMs: 500, maxWaitMs: 1000 })
    for (let edit = 0; edit < 10; edit += 1) {
      store.getState().rename(`Class ${String(edit)}`)
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(repository.current()?.meta.name).toBe('Class 9')
    expect(store.getState().saveStatus.kind).toBe('saved')
    await stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('saves a document that was already dirty when autosave started', async () => {
    const repository = createMemoryRepository()
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    const stop = startAutosave(store)
    await vi.advanceTimersByTimeAsync(500)
    expect(repository.current()).not.toBeNull()
    await stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('saves once after a burst of edits, and again after later edits', async () => {
    const repository = createMemoryRepository(null)
    const saveSpy = vi.spyOn(repository, 'save')
    const store = createGradebookStore({
      repository,
      clock: () => instant('2026-10-16T12:00:00.000Z'),
    })
    store.getState().replace(buildElementaryGradebook())
    const stop = startAutosave(store, { debounceMs: 500 })
    const section = Object.values(store.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('no section')

    for (let i = 0; i < 3; i += 1) {
      store.getState().commit((gb, at) => {
        actions.addStudents(gb, section.id, [{ firstName: `S${i}`, lastName: 'X' }], at)
      })
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(saveSpy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(store.getState().saveStatus.kind).toBe('saved')

    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'Later', lastName: 'X' }], at)
    })
    await vi.advanceTimersByTimeAsync(600)
    expect(saveSpy).toHaveBeenCalledTimes(2)

    await stop()
    expect(Object.keys(repository.current()?.students ?? {})).toHaveLength(46)
  })
})
