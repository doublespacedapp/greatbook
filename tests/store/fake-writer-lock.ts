import type { WriterLock } from '@/store/writer-session'

export function fakeWriterLock(): WriterLock {
  const tails = new Map<string, Promise<void>>()
  return {
    hold(name, signal, acquired) {
      let started = false
      const run = (tails.get(name) ?? Promise.resolve()).then(async () => {
        signal.throwIfAborted()
        started = true
        await acquired()
      })
      tails.set(
        name,
        run.catch(() => undefined),
      )
      return new Promise<void>((resolve, reject) => {
        const abort = () => {
          if (!started) reject(new DOMException('Aborted', 'AbortError'))
        }
        signal.addEventListener('abort', abort, { once: true })
        void run.then(resolve, reject).finally(() => {
          signal.removeEventListener('abort', abort)
        })
      })
    },
  }
}
