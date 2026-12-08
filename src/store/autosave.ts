import type { GradebookStore } from './gradebook-store'

export type AutosaveOptions = {
  debounceMs?: number
  maxWaitMs?: number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

// Saves a short while after the last edit, and again if edits kept coming while a
// save was in flight. Returns a function that stops watching and flushes once.
export function startAutosave(
  store: GradebookStore,
  options: AutosaveOptions = {},
): () => Promise<void> {
  const debounceMs = options.debounceMs ?? 500
  const maxWaitMs = options.maxWaitMs ?? 2000
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer =
    options.clearTimer ??
    ((h) => {
      clearTimeout(h as ReturnType<typeof setTimeout>)
    })
  let handle: unknown
  let deadline: unknown

  const cancelTimers = () => {
    if (handle !== undefined) clearTimer(handle)
    if (deadline !== undefined) clearTimer(deadline)
    handle = undefined
    deadline = undefined
  }

  const save = () => {
    cancelTimers()
    void store.getState().flush()
  }

  const schedule = () => {
    if (handle !== undefined) clearTimer(handle)
    handle = setTimer(save, debounceMs)
    // Continuous typing must not postpone persistence indefinitely.
    deadline ??= setTimer(save, maxWaitMs)
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (
      state.saveStatus.kind === 'dirty' &&
      (previous.saveStatus.kind !== 'dirty' || state.gradebook !== previous.gradebook)
    ) {
      schedule()
    }
  })

  if (store.getState().saveStatus.kind === 'dirty') schedule()

  return async () => {
    unsubscribe()
    cancelTimers()
    await store.getState().flush()
  }
}
