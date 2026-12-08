import { useSyncExternalStore } from 'react'

// Whether this computer is online, and when the DriveGate screen is owed. Apart from the
// screen so the rule can be read and tested on its own, the way needsAPlace is.

function subscribeToOnline(listen: () => void): () => void {
  globalThis.addEventListener('online', listen)
  globalThis.addEventListener('offline', listen)
  return () => {
    globalThis.removeEventListener('online', listen)
    globalThis.removeEventListener('offline', listen)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeToOnline,
    () => navigator.onLine,
    () => true,
  )
}

// Whether the screen is owed.
export function needsDriveBroughtIn(question: {
  waiting: readonly string[]
  online: boolean
  passed: boolean
}): boolean {
  return !question.passed && question.online && question.waiting.includes('drive')
}
