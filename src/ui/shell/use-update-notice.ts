import { useEffect, useSyncExternalStore } from 'react'

import { subscribeToUpdateState, type UpdateOffer, updateState, updater } from '@/update'

import { usePrefs } from '../app-context'

const EVERY = 5 * 60 * 1000
const NOT_AGAIN_WITHIN = 60 * 1000

export function useUpdateState() {
  return useSyncExternalStore(subscribeToUpdateState, updateState, updateState)
}

export function useUpdateNotice(): UpdateOffer | undefined {
  const enabled = usePrefs((p) => p.checkForUpdates)
  const state = useUpdateState()

  useEffect(() => {
    if (!enabled) return
    const { check } = updater()
    let lastLooked = -Infinity
    const look = () => {
      if (!navigator.onLine) return
      const now = Date.now()
      if (now - lastLooked < NOT_AGAIN_WITHIN) return
      lastLooked = now
      void check()
    }
    look()
    const every = setInterval(look, EVERY)
    const onReturn = () => {
      if (document.visibilityState === 'visible') look()
    }
    // Connectivity returning should retry even if the last request just failed.
    const onOnline = () => {
      lastLooked = -Infinity
      look()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      clearInterval(every)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [enabled])

  if (state.kind === 'available' || state.kind === 'downloading' || state.kind === 'ready') {
    return state
  }
  return undefined
}
