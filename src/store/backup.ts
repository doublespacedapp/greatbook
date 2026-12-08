import { err, ok, type Result } from 'neverthrow'

import { storage } from '@/copy'
import { createEmptyGradebook, type CreateGradebookOptions } from '@/domain/defaults'
import type { Gradebook } from '@/domain/schema'
import {
  PersistenceError,
  autoBackupFileName,
  backupFileName,
  deserializeGradebook,
  serializeGradebook,
} from '@/persistence'
import { toPersistenceError } from '@/persistence/port'

import type { GradebookStore } from './gradebook-store'

export type BackupFile = { fileName: string; text: string }

const replacing = new WeakSet<GradebookStore>()

// The text of a backup file for the current gradebook, and the name to save it as.
// The caller hands it to the browser; the store only produces it.
export function prepareBackup(store: GradebookStore): BackupFile | undefined {
  const gb = store.getState().gradebook
  if (gb === null) return undefined
  return { fileName: backupFileName(gb), text: serializeGradebook(gb) }
}

// The name to offer when a teacher settles where backups go. The school year comes from
// the gradebook when there is one; during first run there is not one yet, and the
// interface asks anyway rather than putting the question off until later.
export function backupPlaceName(gradebook: Gradebook | null): string {
  return autoBackupFileName(gradebook?.schoolYear)
}

export function noteBackupTaken(store: GradebookStore): void {
  store.getState().markBackedUp()
}

// Validate, checkpoint the current revision, then persist before publication.
// A checkpoint may explicitly be waived through the existing recovery-copy dialog.
// Restore and reset share the same per-store overlap guard.
async function replaceWithRecovery(
  store: GradebookStore,
  candidate: Gradebook,
  keepACopyFirst: () => Promise<void>,
): Promise<Result<Gradebook, PersistenceError>> {
  if (replacing.has(store))
    return err(new PersistenceError('writeFailed', storage.file.replacementInProgress))
  replacing.add(store)
  try {
    const before = store.getState().gradebook
    await keepACopyFirst()
    if (!store.getState().unchangedSince(before))
      return err(new PersistenceError('movedOn', storage.file.changedDuringReplacement))
    const saved = await store.getState().replaceSaved(candidate, before)
    return saved.isErr() ? err(saved.error) : ok(candidate)
  } catch (cause) {
    return err(toPersistenceError('writeFailed', storage.device.unwritable)(cause))
  } finally {
    replacing.delete(store)
  }
}

export async function restoreFromBackup(
  store: GradebookStore,
  text: string,
  keepACopyFirst: () => Promise<void>,
): Promise<Result<Gradebook, PersistenceError>> {
  const read = deserializeGradebook(text)
  return read.isErr() ? read : await replaceWithRecovery(store, read.value, keepACopyFirst)
}

export async function startOver(
  store: GradebookStore,
  options: CreateGradebookOptions,
  keepACopyFirst: () => Promise<void>,
): Promise<Result<Gradebook, PersistenceError>> {
  return await replaceWithRecovery(store, createEmptyGradebook(options), keepACopyFirst)
}

// How many days since the last backup, or undefined when there has never been one.
export function daysSinceBackup(gb: Gradebook, now: Date): number | undefined {
  if (gb.meta.lastBackupAt === undefined) return undefined
  return Math.floor((now.getTime() - Date.parse(gb.meta.lastBackupAt)) / 86_400_000)
}
