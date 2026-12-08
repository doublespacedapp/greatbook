import {
  type StorageState,
  formatBytes,
  readStorageState,
  requestPersistentStorage,
} from '@/persistence'

// The interface never talks to storage directly; it asks the store, which is the only
// layer that knows persistence exists. These add nothing but that door.

export type { StorageState }
export { formatBytes, readStorageState, requestPersistentStorage }
