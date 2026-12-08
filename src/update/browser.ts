import { registerSW } from 'virtual:pwa-register'

import { setUpdateState, updateState } from './channel'
import type { Updater } from './state'

let registration: ServiceWorkerRegistration | undefined
let reload: ((reloadPage?: boolean) => Promise<void>) | undefined
let checking: Promise<void> | undefined
let proceeding: Promise<void> | undefined
let accepted = false
let reloading = false

function reloadWhenAccepted() {
  if (!accepted || reloading) return
  reloading = true
  window.location.reload()
}

const failureReason = () => (navigator.onLine ? ('blocked' as const) : ('offline' as const))

const ready = () => {
  setUpdateState({ kind: 'ready', version: undefined })
}

// update() resolves when installation starts, before the new files are ready.
function installed(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      if (!['installed', 'activated', 'redundant'].includes(worker.state)) return
      worker.removeEventListener('statechange', done)
      clearTimeout(timeout)
      if (worker.state === 'redundant') reject(new Error('Update installation failed'))
      else resolve()
    }
    const timeout = setTimeout(() => {
      worker.removeEventListener('statechange', done)
      reject(new Error('Update installation timed out'))
    }, 120_000)
    worker.addEventListener('statechange', done)
    done()
  })
}

export function registerServiceWorker(): void {
  // Workbox can classify a newly installed worker as external. Listen to the
  // browser's actual controller change too, and reload only after this window saved.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', reloadWhenAccepted)
  }
  reload = registerSW({
    immediate: true,
    onNeedReload: () => {
      if (accepted) reloadWhenAccepted()
      else ready()
    },
    onNeedRefresh: ready,
    onRegisteredSW: (_url, reg) => {
      registration = reg
      if (reg?.waiting) ready()
    },
  })
}

export const browserUpdater: Updater = {
  check: () => {
    if (checking) return checking
    if (updateState().kind === 'ready' || registration === undefined) return Promise.resolve()
    const reg = registration
    checking = (async () => {
      if (reg.waiting) {
        ready()
        return
      }
      if (!navigator.onLine) {
        setUpdateState({ kind: 'failed', reason: 'offline' })
        return
      }
      setUpdateState({ kind: 'checking' })
      try {
        await reg.update()
        if (reg.installing) await installed(reg.installing)
        if (registration.waiting) ready()
        else if (updateState().kind !== 'ready') {
          setUpdateState({ kind: 'upToDate', checkedAt: Date.now() })
        }
      } catch {
        if (updateState().kind !== 'ready') {
          setUpdateState({ kind: 'failed', reason: failureReason() })
        }
      }
    })().finally(() => {
      checking = undefined
    })
    return checking
  },

  proceed: (beforeLeaving) => {
    if (proceeding) return proceeding
    proceeding = (async () => {
      if (checking) await checking
      if (reload === undefined || updateState().kind !== 'ready') return
      await beforeLeaving()
      accepted = true
      // Another window may already have activated the update while we were saving.
      if (registration && !registration.waiting && !registration.installing) {
        reloadWhenAccepted()
        return
      }
      await reload(true)
    })().finally(() => {
      proceeding = undefined
    })
    return proceeding
  },
}
