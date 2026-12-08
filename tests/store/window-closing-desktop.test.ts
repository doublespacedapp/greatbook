import { beforeEach, describe, expect, it, vi } from 'vitest'

// The desktop close, which is the one moment the app is ever given to finish something.
//
// Closing used to write the working copy and nothing else. What carried a gradebook out to
// Google Drive near a close was a listener that was never awaited and was held off for a
// minute after the last upload anyway, so shutting the laptop within a minute of marking
// sent nothing and up to three minutes of work stayed on that one computer -- which is the
// gap two copies diverge across before the next morning on the other one.
//
// Tauri and the desktop check are both mocked, because the whole behavior under test is
// what happens between the window asking to close and the window being destroyed, and
// neither of those exists in a test runner.

const closeHandlers: ((event: { preventDefault: () => void }) => Promise<void>)[] = []
const destroyed = vi.fn(() => Promise.resolve())

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: (handler: (event: { preventDefault: () => void }) => Promise<void>) => {
      closeHandlers.push(handler)
      return Promise.resolve(() => undefined)
    },
    destroy: destroyed,
  }),
}))

vi.mock('@/persistence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/persistence')>()),
  runningInDesktopApp: () => true,
}))

const { buildElementaryGradebook } = await import('@/domain/fixtures')
const { createMemoryRepository } = await import('@/persistence')
const { PersistenceError } = await import('@/persistence')
const { errAsync, ResultAsync } = await import('neverthrow')
const { createGradebookStore, flushBeforeTheWindowCloses } = await import('@/store')

function withGradebook() {
  const store = createGradebookStore({ repository: createMemoryRepository() })
  store.getState().replace(buildElementaryGradebook())
  return store
}

const askToClose = async () => {
  const handler = closeHandlers[closeHandlers.length - 1]
  if (handler === undefined) throw new Error('nothing registered a close handler')
  return handler({ preventDefault: () => undefined })
}

describe('closing the desktop window', () => {
  it('prevents repeated close requests while a write is pending', async () => {
    let finish: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      finish = resolve
    })
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    repository.save = (document) => ResultAsync.fromSafePromise(held).andThen(() => save(document))
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    await flushBeforeTheWindowCloses(store)()
    const closing = askToClose()
    const preventDefault = vi.fn()
    await closeHandlers.at(-1)?.({ preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(destroyed).not.toHaveBeenCalled()
    finish()
    await closing
    expect(destroyed).toHaveBeenCalledOnce()
  })

  it('keeps the window open after a save timeout and allows a later close', async () => {
    vi.useFakeTimers()
    let finish: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      finish = resolve
    })
    const repository = createMemoryRepository()
    const save = repository.save.bind(repository)
    repository.save = (document) => ResultAsync.fromSafePromise(held).andThen(() => save(document))
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    try {
      await flushBeforeTheWindowCloses(store, { giveUpAfterMs: 50 })()
      const closing = askToClose()
      await vi.advanceTimersByTimeAsync(50)
      await closing
      expect(destroyed).not.toHaveBeenCalled()
      finish()
      await store.getState().flush()
      await askToClose()
      expect(destroyed).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      finish()
      vi.useRealTimers()
    }
  })

  it('keeps the window open when local persistence fails', async () => {
    const repository = createMemoryRepository()
    repository.save = () => errAsync(new PersistenceError('writeFailed', 'Disk full'))
    const store = createGradebookStore({ repository })
    store.getState().replace(buildElementaryGradebook())
    await flushBeforeTheWindowCloses(store)()
    await askToClose()
    expect(destroyed).not.toHaveBeenCalled()
    expect(store.getState().saveStatus.kind).toBe('failed')
  })
  beforeEach(() => {
    closeHandlers.length = 0
    destroyed.mockClear()
  })

  it('carries today’s work out to the other copies before the window goes', async () => {
    const order: string[] = []
    const store = withGradebook()
    const copies = {
      writeAll: (reason: 'asked') => {
        order.push(`wrote:${reason}`)
        return Promise.resolve([])
      },
    }
    destroyed.mockImplementation(() => {
      order.push('destroyed')
      return Promise.resolve()
    })

    const stop = flushBeforeTheWindowCloses(store, { copies })
    await stop()
    const listening = flushBeforeTheWindowCloses(store, { copies })
    // The handler is registered inside a promise, so it exists only once that has run.
    await listening()

    await askToClose()

    // 'asked' and not 'closing': closing is held off for a minute after the last upload,
    // which is exactly the gap that used to send nothing.
    expect(order).toEqual(['wrote:asked', 'destroyed'])
  })

  it('waits for the write rather than racing the window', async () => {
    // The whole point. Fired off and not awaited, the webview is torn down mid-upload and
    // the work stays on this computer.
    let letTheWriteFinish: (() => void) | undefined
    const store = withGradebook()
    const copies = {
      writeAll: () =>
        new Promise<unknown>((resolve) => {
          letTheWriteFinish = () => {
            resolve([])
          }
        }),
    }

    const listening = flushBeforeTheWindowCloses(store, { copies })
    await listening()
    const closing = askToClose()
    // Waited for rather than counted in microtasks: the working copy is written first,
    // and how many turns that takes is not this test's business. Asserting before the
    // write had even started would have passed whatever the close did next.
    while (letTheWriteFinish === undefined) await Promise.resolve()

    expect(destroyed).not.toHaveBeenCalled()

    letTheWriteFinish()
    await closing

    expect(destroyed).toHaveBeenCalledTimes(1)
  })

  it('closes anyway when the work could not be sent', async () => {
    // Offline, signed out, the file in the bin. The copy on this computer is already
    // written, so holding the window shut would strand the teacher over nothing.
    const store = withGradebook()
    const copies = { writeAll: () => Promise.reject(new Error('offline')) }

    const listening = flushBeforeTheWindowCloses(store, { copies })
    await listening()
    await askToClose()

    expect(destroyed).toHaveBeenCalledTimes(1)
  })

  it('says what is happening while the window is held open, and stops saying it', async () => {
    const said: string[] = []
    const store = withGradebook()
    const copies = { writeAll: () => Promise.resolve([]) }

    const listening = flushBeforeTheWindowCloses(store, {
      copies,
      saying: (what) => said.push(what),
    })
    await listening()
    await askToClose()

    expect(said).toEqual(['puttingItSomewhereElse', 'done'])
  })

  it('closes as it always did when there is nowhere else a copy is kept', async () => {
    const store = withGradebook()

    const listening = flushBeforeTheWindowCloses(store)
    await listening()
    await askToClose()

    expect(destroyed).toHaveBeenCalledTimes(1)
  })
})
