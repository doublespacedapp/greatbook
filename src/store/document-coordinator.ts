import { type Result, err, ok } from 'neverthrow'

import { storage } from '@/copy'
import type { Gradebook } from '@/domain/schema'
import { PersistenceError, type WhatIsThere, toPersistenceError } from '@/persistence/port'

import type { GradebookStore } from './gradebook-store'

export type SaveReceipt = {
  readonly document: Gradebook
  readonly destination: 'working'
  readonly verification: 'committed'
}

export type AdoptionReceipt = SaveReceipt & { acknowledgmentError?: PersistenceError }

// Commit locally through the restore/reset boundary. Recording destination agreement
// happens afterward: its failure must not hide a successfully committed document.
export async function adoptComparedDocument(
  store: GradebookStore,
  found: WhatIsThere,
  expected: Gradebook | null,
): Promise<Result<AdoptionReceipt, PersistenceError>> {
  const { holds } = found
  if (holds.kind !== 'newerThere' && holds.kind !== 'broughtTogether')
    return err(new PersistenceError('readFailed', storage.file.unreadable))
  if (found.acknowledgeAfterLocalCommit !== undefined) {
    const saved = await store.getState().replaceSaved(holds.gradebook, expected)
    if (saved.isErr()) return err(saved.error)
    try {
      const acknowledged = await found.acknowledgeAfterLocalCommit()
      return ok({
        ...saved.value,
        ...(acknowledged.isErr() ? { acknowledgmentError: acknowledged.error } : {}),
      })
    } catch (cause) {
      return ok({
        ...saved.value,
        acknowledgmentError: toPersistenceError('writeFailed', storage.file.writeFailed)(cause),
      })
    }
  }
  return await store.getState().replaceSaved(holds.gradebook, expected, async () => {
    const taken = await found.take()
    if (taken.isErr()) return err(taken.error)
    if (taken.value === null)
      return err(new PersistenceError('readFailed', storage.file.unreadable))
    return ok(undefined)
  })
}

// A resolved flush is not a successful save. Every destructive/app-controlled
// exit must check that the exact current document reached the repository.
export function drainWorkingCopy(
  store: GradebookStore,
): Promise<Result<SaveReceipt | null, PersistenceError>> {
  return store.getState().flush()
}

export async function requireSavedWorkingCopy(store: GradebookStore): Promise<void> {
  const saved = await drainWorkingCopy(store)
  if (saved.isErr()) throw saved.error
}
