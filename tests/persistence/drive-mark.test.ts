import * as idb from 'idb-keyval'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { instant } from '@/domain/dates'
import { createDriveMarkStore, type DriveMark } from '@/persistence/drive-mark'

vi.mock('idb-keyval', async (importOriginal) => {
  const actual = await importOriginal<typeof idb>()
  return { ...actual, get: vi.fn(actual.get), set: vi.fn(actual.set) }
})

const mark: DriveMark = {
  fileId: 'recovery-test',
  headRevisionId: 'accepted',
  seenAt: instant('2026-10-16T12:00:00.000Z'),
  missedRevisionId: 'unresolved',
  ownRevisionId: 'uploaded',
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Drive revision recovery records', () => {
  it('persists unresolved work across store instances', async () => {
    await createDriveMarkStore().write(mark)
    expect(await createDriveMarkStore().read(mark.fileId)).toEqual(mark)
  })

  it('persists a pending upload verification across store instances', async () => {
    const pending: DriveMark = {
      fileId: 'pending-upload',
      headRevisionId: 'accepted',
      seenAt: mark.seenAt,
      pendingVerification: {
        checkedRevisionId: 'accepted',
        uploadedRevisionId: 'uploaded',
        uploadedAt: mark.seenAt,
      },
    }
    await createDriveMarkStore().write(pending)
    expect(await createDriveMarkStore().read(pending.fileId)).toEqual(pending)
  })

  it('reports a storage read failure instead of claiming no recovery record exists', async () => {
    vi.mocked(idb.get).mockRejectedValueOnce(new Error('storage unavailable'))
    await expect(createDriveMarkStore().read(mark.fileId)).rejects.toMatchObject({
      kind: 'readFailed',
    })
  })

  it('reports quota exhaustion and retains the previously committed record', async () => {
    const store = createDriveMarkStore()
    await store.write(mark)
    vi.mocked(idb.set).mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
    await expect(store.write({ ...mark, missedRevisionId: 'later' })).rejects.toMatchObject({
      kind: 'writeFailed',
    })
    expect(await createDriveMarkStore().read(mark.fileId)).toEqual(mark)
  })
})
