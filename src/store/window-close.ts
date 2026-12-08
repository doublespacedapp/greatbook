import { storage } from '@/copy'
import { PersistenceError, runningInDesktopApp } from '@/persistence'

import { requireSavedWorkingCopy } from './document-coordinator'
import type { GradebookStore } from './gradebook-store'

const GIVE_UP_AFTER_MS = 3000

export type WindowCloseOptions = {
  giveUpAfterMs?: number
  copies?: { writeAll: (reason: 'asked') => Promise<unknown> }
  saying?: (what: 'puttingItSomewhereElse' | 'done') => void
}

// Browser lifecycle events can start a write, but cannot wait for it to commit.
export function flushWhenThePageGoesAway(store: GradebookStore): () => void {
  if (typeof document === 'undefined') return () => undefined
  const flushNow = () => {
    void store.getState().flush()
  }
  const flushIfHidden = () => {
    if (document.visibilityState === 'hidden') flushNow()
  }
  document.addEventListener('visibilitychange', flushIfHidden)
  globalThis.addEventListener('pagehide', flushNow)
  return () => {
    document.removeEventListener('visibilitychange', flushIfHidden)
    globalThis.removeEventListener('pagehide', flushNow)
  }
}

// The browser owns the confirmation text. This cannot promise an awaited save.
export function askBeforeLeavingWithWorkUnsent(
  store: GradebookStore,
  copies: { statuses: () => readonly { kind: string; why?: string }[] },
): () => void {
  if (typeof window === 'undefined') return () => undefined
  const ask = (event: BeforeUnloadEvent): void => {
    if (
      store.getState().saveStatus.kind !== 'saved' ||
      store.getState().replacementPending ||
      copies.statuses().some((one) => one.kind === 'behind' && one.why === 'waiting')
    )
      event.preventDefault()
  }
  window.addEventListener('beforeunload', ask)
  return () => {
    window.removeEventListener('beforeunload', ask)
  }
}

// A timeout leaves the window open; it is never evidence of a successful save.
export function flushBeforeTheWindowCloses(
  store: GradebookStore,
  options: WindowCloseOptions = {},
): () => Promise<void> {
  if (!runningInDesktopApp()) return () => Promise.resolve()
  let unlisten: (() => void) | undefined
  let alreadyClosing = false

  const saveBeforeClosing = async () => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        requireSavedWorkingCopy(store),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new PersistenceError('writeFailed', storage.device.stillSaving))
          }, options.giveUpAfterMs ?? GIVE_UP_AFTER_MS)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  const listening = (async () => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const appWindow = getCurrentWindow()
    unlisten = await appWindow.onCloseRequested(async (event) => {
      // Every close request must be prevented, including repeated clicks during a save.
      event.preventDefault()
      if (alreadyClosing) return
      alreadyClosing = true
      try {
        await saveBeforeClosing()
        if (options.copies !== undefined) {
          options.saying?.('puttingItSomewhereElse')
          try {
            // External failures remain visible on their destinations; local work is safe.
            await options.copies.writeAll('asked').catch(() => undefined)
          } finally {
            options.saying?.('done')
          }
        }
        // Edits may have arrived while an external upload was running.
        await saveBeforeClosing()
        await appWindow.destroy()
      } catch {
        // The save status continues to describe pending or failed local work.
      } finally {
        alreadyClosing = false
      }
    })
  })()
  return async () => {
    await listening
    unlisten?.()
  }
}
