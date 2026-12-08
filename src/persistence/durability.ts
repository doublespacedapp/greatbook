import { storage } from '@/copy'

// A browser may throw away a site's storage when the device runs low on space, and
// Safari discards it after a week of not visiting. Neither is acceptable for a
// gradebook, so the app asks to be exempt and reports what it was told: a teacher who
// is told "not protected" can install the app and be told otherwise.

export type StorageState = {
  // Whether the browser promised not to evict this app's data on its own.
  persisted: boolean
  // Whether asking is even possible here.
  canAsk: boolean
  // Bytes in use and the ceiling, when the browser will say.
  usedBytes: number | undefined
  quotaBytes: number | undefined
}

// The DOM types say these always exist. They do not: an old browser, or any page not
// in a secure context, has none of them, so the shape is narrowed to what is actually
// guaranteed before anything is called.
type MaybeStorageManager = {
  persist?: () => Promise<boolean>
  persisted?: () => Promise<boolean>
  estimate?: () => Promise<{ usage?: number; quota?: number }>
}

function manager(): MaybeStorageManager | undefined {
  if (typeof navigator === 'undefined') return undefined
  return (navigator as Navigator & { storage?: MaybeStorageManager }).storage
}

// Asks once for storage that survives pressure. Chrome grants it to an installed app
// or one the teacher uses often; Firefox asks; Safari grants it on request. A refusal
// is not an error, it is something to tell the teacher about.
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = manager()
  if (storage === undefined) return false
  const { persist, persisted } = storage
  if (persist === undefined || persisted === undefined) return false
  try {
    if (await persisted.call(storage)) return true
    return await persist.call(storage)
  } catch {
    return false
  }
}

export async function readStorageState(): Promise<StorageState> {
  const storage = manager()
  const canAsk = storage?.persist !== undefined
  let persisted = false
  let usedBytes: number | undefined
  let quotaBytes: number | undefined
  try {
    persisted = storage?.persisted === undefined ? false : await storage.persisted.call(storage)
    const estimate =
      storage?.estimate === undefined ? undefined : await storage.estimate.call(storage)
    usedBytes = estimate?.usage
    quotaBytes = estimate?.quota
  } catch {
    // An estimate is a nicety; failing to get one says nothing about the data.
  }
  return { persisted, canAsk, usedBytes, quotaBytes }
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return storage.size.unknown
  if (bytes < 1024) return storage.size.bytes(String(bytes))
  const mb = bytes / 1024 / 1024
  if (mb < 1) return storage.size.kb((bytes / 1024).toFixed(0))
  if (mb < 1024) return storage.size.mb(mb.toFixed(mb < 10 ? 1 : 0))
  return storage.size.gb((mb / 1024).toFixed(1))
}
