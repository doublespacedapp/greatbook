import { describe, expect, it, vi } from 'vitest'

import { startWriterSession } from '@/store/writer-session'

import { fakeWriterLock } from './fake-writer-lock'

describe('working-copy writer ownership', () => {
  it('waits for both ownership and the previous writer’s cleanup', async () => {
    const lock = fakeWriterLock()
    let finish: () => void = () => undefined
    const cleaning = new Promise<void>((resolve) => {
      finish = resolve
    })
    const startFirst = vi.fn(() => () => cleaning)
    const startSecond = vi.fn(() => () => Promise.resolve())
    const first = startWriterSession(startFirst, () => undefined, lock)
    const second = startWriterSession(startSecond, () => undefined, lock)
    await vi.waitFor(() => {
      expect(startFirst).toHaveBeenCalledOnce()
    })
    expect(startSecond).not.toHaveBeenCalled()
    const stopping = first()
    await Promise.resolve()
    expect(startSecond).not.toHaveBeenCalled()
    finish()
    await stopping
    await vi.waitFor(() => {
      expect(startSecond).toHaveBeenCalledOnce()
    })
    await second()
  })

  it('cancels a queued window without ever starting its background work', async () => {
    const lock = fakeWriterLock()
    const first = startWriterSession(
      () => () => Promise.resolve(),
      () => undefined,
      lock,
    )
    const start = vi.fn(() => () => Promise.resolve())
    const second = startWriterSession(start, () => undefined, lock)
    await second()
    expect(start).not.toHaveBeenCalled()
    await first()
    expect(start).not.toHaveBeenCalled()
  })

  it('does not start when the lock provider refuses ownership', async () => {
    const start = vi.fn(() => () => Promise.resolve())
    const changed = vi.fn()
    const stop = startWriterSession(start, changed, {
      hold: () => Promise.reject(new Error('Locks unavailable')),
    })
    await vi.waitFor(() => {
      expect(changed).toHaveBeenLastCalledWith('unavailable')
    })
    expect(start).not.toHaveBeenCalled()
    await stop()
  })
})
