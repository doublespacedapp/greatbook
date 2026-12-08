// @vitest-environment jsdom
// happy-dom gives navigator.locks as null, and drive-file.ts takes anything but undefined
// to be the lock manager.

import { describe, expect, it } from 'vitest'
import { errAsync } from 'neverthrow'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import {
  createFileRepository,
  createMemoryBaseDocumentStore,
  createMemoryDriveMarkStore,
  createMemoryRepository,
  driveWritableFile,
  serializeGradebook,
  PersistenceError,
} from '@/persistence'
import { createCopies, createGradebookStore } from '@/store'

import { fakeDrive } from '../persistence/fake-drive'

// Two computers keeping one gradebook in one file in Drive, each with its own copy on its
// own disk and its own note of what it last saw there -- the real repositories over a
// Drive in memory, so what is tested is the whole path a teacher's mark takes.

type Drive = ReturnType<typeof fakeDrive>

async function computer(drive: Drive, starting: Gradebook) {
  const shadow = createMemoryRepository(structuredClone(starting))
  const repository = createFileRepository({
    file: driveWritableFile({
      fileId: drive.fileId,
      name: () => 'Room 14 2026-27.greatbook.json',
      api: drive.api,
      mark: createMemoryDriveMarkStore(),
    }),
    shadow,
    base: createMemoryBaseDocumentStore(),
  })
  // Opened the way the app opens it: the copy there is read and settled once.
  const opened = (await repository.load())._unsafeUnwrap()
  const gradebook = createGradebookStore({ repository: shadow })
  if (opened !== null) gradebook.getState().replace(opened)
  await gradebook.getState().flush()
  // A minute passes every time the clock is read, so no check or write is ever held back
  // by the gaps between them: what is tested is what happens, not when.
  let minutes = 0
  const clock = () => instant(new Date(Date.UTC(2026, 9, 16, 9, minutes++)).toISOString())
  const copies = createCopies({ gradebook, clock })
  copies.keep('drive', repository)
  return { gradebook, copies }
}

function renameFirstStudent(store: ReturnType<typeof createGradebookStore>, first: string): void {
  store.getState().commit((gb) => {
    const student = Object.values(gb.students)[0]
    if (student !== undefined) student.firstName = first
  })
}

describe('a second computer re-sending a gradebook that has not changed', () => {
  it('does not stop this computer sending its marks', async () => {
    // What a teacher on the browser app saw: the desktop app left open all afternoon kept
    // sending the same gradebook every few minutes, each time giving the file in Drive a
    // new revision. This computer read each one, found nothing new, and marked nothing, so
    // every write it made was refused as the other computer having moved on. Its marks
    // never reached Drive, and nothing on screen said so.
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)

    renameFirstStudent(here.gradebook, 'Marked')
    // The other computer, on a build from before this was fixed, sends what it had again.
    drive.changedElsewhere(serializeGradebook(start))

    await here.copies.writeAll('asked')
    expect(here.copies.statuses()[0]?.kind).toBe('behind')

    // The next beat reads, and the read is what lets the write through.
    await here.copies.pullAll('beat')

    expect(drive.state.text).toContain('Marked')
    expect(here.copies.statuses()[0]?.kind).toBe('upToDate')
  })

  it('leaves a computer that has nothing new quietly up to date', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)
    await here.copies.writeAll('asked')

    drive.changedElsewhere(serializeGradebook(start))
    await here.copies.pullAll('beat')
    const uploads = drive.state.uploads
    await here.copies.writeAll('asked')

    expect(here.copies.statuses()[0]?.kind).toBe('upToDate')
    expect(drive.state.uploads).toBe(uploads)
  })
})

describe('a gradebook that has not changed', () => {
  it('settles a backup-only difference without ancestry and reopens Drive without a choice', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const local = structuredClone(start)
    local.meta.lastBackupAt = instant('2026-10-17T12:00:00.000Z')
    const shadow = createMemoryRepository(local)
    const base = createMemoryBaseDocumentStore()
    const mark = createMemoryDriveMarkStore()
    const reopen = () =>
      createFileRepository({
        file: driveWritableFile({
          fileId: drive.fileId,
          name: () => 'Gradebook.greatbook.json',
          api: drive.api,
          mark,
        }),
        shadow,
        base,
      })

    const first = reopen()
    const combined = (await first.load())._unsafeUnwrap()
    if (combined === null) throw new Error('gradebook missing')
    expect(combined).toEqual(local)
    expect((await first.save(combined)).isOk()).toBe(true)
    for (let opening = 0; opening < 3; opening++) {
      const next = reopen()
      if (next.whatIsThere === undefined) throw new Error('comparison unavailable')
      expect((await next.whatIsThere())._unsafeUnwrap().holds.kind).toBe('theSame')
      expect((await next.load())._unsafeUnwrap()).toEqual(local)
    }
    expect(drive.state.uploads).toBe(1)
  })

  it('is not sent again, so the file in Drive keeps its revision', async () => {
    // The re-sending above is what started it. A new revision is what a second computer
    // reads as work arriving.
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)

    await here.copies.writeAll('asked')
    const revision = drive.state.revision
    await here.copies.writeAll('asked')
    await here.copies.writeAll('closing')

    expect(drive.state.revision).toBe(revision)
  })

  it('is sent as soon as it changes again', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)
    await here.copies.writeAll('asked')

    renameFirstStudent(here.gradebook, 'Again')
    await here.copies.writeAll('asked')

    expect(drive.state.text).toContain('Again')
  })
})

describe('both computers marking', () => {
  it('keeps a collision pending while history is offline and later recovers both edits', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)
    const theirs = structuredClone(start)
    const student = Object.values(theirs.students)[1]
    if (student === undefined) throw new Error('fixture changed')
    student.firstName = 'FromThere'
    theirs.meta.updatedAt = instant('2026-10-16T09:30:00.000Z')
    renameFirstStudent(here.gradebook, 'FromHere')
    const history = drive.api.revisionIds
    drive.api.revisionIds = () => errAsync(new PersistenceError('offline', 'no network'))
    drive.state.beforeUpload = () => {
      drive.changedElsewhere(serializeGradebook(theirs))
    }
    await here.copies.writeAll('asked')
    expect(here.copies.statuses()[0]?.kind).not.toBe('upToDate')
    await here.copies.pullAll('beat')
    expect(here.copies.statuses()[0]?.kind).not.toBe('upToDate')
    expect(drive.state.uploads).toBe(1)
    drive.api.revisionIds = history
    await here.copies.pullAll('beat')
    expect(drive.state.text).toContain('FromHere')
    expect(drive.state.text).toContain('FromThere')
    expect(here.copies.statuses()[0]?.kind).toBe('upToDate')
  })

  it('brings both afternoons into Drive', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const first = await computer(drive, start)
    const second = await computer(drive, start)

    first.gradebook.getState().commit((gb) => {
      const students = Object.values(gb.students)
      const one = students[0]
      if (one !== undefined) one.firstName = 'FromFirst'
    })
    await first.copies.writeAll('asked')

    second.gradebook.getState().commit((gb) => {
      const students = Object.values(gb.students)
      const two = students[1]
      if (two !== undefined) two.firstName = 'FromSecond'
    })
    await second.copies.writeAll('asked')
    await second.copies.pullAll('beat')
    await first.copies.pullAll('beat')

    expect(drive.state.text).toContain('FromFirst')
    expect(drive.state.text).toContain('FromSecond')
    const names = Object.values(first.gradebook.getState().gradebook?.students ?? {}).map(
      (s) => s.firstName,
    )
    expect(names).toContain('FromSecond')
  })

  // The moment between a write's check and its upload. Drive cannot refuse an upload for
  // a revision having moved on, so the other computer's write lands and is replaced. What
  // is tested is that it is noticed afterwards and brought back in, rather than left in
  // Drive's history where nothing on either computer would ever look.
  it('brings in work that an upload landed on top of', async () => {
    const start = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(start) })
    const here = await computer(drive, start)

    const theirs = structuredClone(start)
    const one = Object.values(theirs.students)[1]
    if (one === undefined) throw new Error('fixture changed')
    one.firstName = 'FromThere'
    theirs.meta = { ...theirs.meta, updatedAt: instant('2026-10-16T09:30:00.000Z') }

    renameFirstStudent(here.gradebook, 'FromHere')
    drive.state.beforeUpload = () => {
      drive.changedElsewhere(serializeGradebook(theirs))
    }
    await here.copies.writeAll('asked')

    // What went up was this computer's alone, and it is not claimed as settled.
    expect(drive.state.text).not.toContain('FromThere')
    expect(here.copies.statuses()[0]?.kind).toBe('behind')

    await here.copies.pullAll('beat')

    expect(drive.state.text).toContain('FromHere')
    expect(drive.state.text).toContain('FromThere')
    const names = Object.values(here.gradebook.getState().gradebook?.students ?? {}).map(
      (s) => s.firstName,
    )
    expect(names).toContain('FromThere')
    expect(here.copies.statuses()[0]?.kind).toBe('upToDate')
  })
})
