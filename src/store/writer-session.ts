export type WriterSessionStatus = 'waiting' | 'active' | 'unavailable'

export type WriterLock = {
  hold: (name: string, signal: AbortSignal, acquired: () => Promise<void>) => Promise<void>
}

export function browserWriterLock(): WriterLock | undefined {
  if (typeof navigator === 'undefined') return undefined
  const locks = (navigator as { locks?: LockManager }).locks
  if (locks === undefined) return undefined
  return {
    hold: async (name, signal, acquired) => {
      await locks.request(name, { signal }, acquired)
    },
  }
}

// Startup, background writes and shutdown all happen inside the same ownership lease.
// The next window cannot start until this one's cleanup has settled.
export function startWriterSession(
  start: () => () => Promise<void>,
  changed: (status: WriterSessionStatus) => void,
  lock: WriterLock | undefined = browserWriterLock(),
): () => Promise<void> {
  const controller = new AbortController()
  let release: () => void = () => undefined
  const finished = new Promise<void>((resolve) => {
    release = resolve
  })
  const running = (async () => {
    if (lock === undefined) {
      changed('unavailable')
      return
    }
    changed('waiting')
    try {
      await lock.hold('greatbook:working-copy:writer', controller.signal, async () => {
        if (controller.signal.aborted) return
        const stop = start()
        changed('active')
        try {
          await finished
        } finally {
          await stop()
        }
      })
    } catch {
      if (!controller.signal.aborted) changed('unavailable')
    }
  })()
  return async () => {
    controller.abort()
    release()
    await running
  }
}
