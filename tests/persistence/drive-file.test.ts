// @vitest-environment jsdom
// happy-dom gives navigator.locks as null, and drive-file.ts takes anything but undefined
// to be the lock manager.

import { errAsync } from 'neverthrow'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import {
  PersistenceError,
  createFileRepository,
  createMemoryDriveMarkStore,
  createMemoryRepository,
  driveWritableFile,
  serializeGradebook,
} from '@/persistence'

import { fakeDrive } from './fake-drive'

function withStudentNamed(first: string, last: string): Gradebook {
  const gb = structuredClone(buildElementaryGradebook())
  const student = Object.values(gb.students)[0]
  if (student === undefined) throw new Error('fixture changed')
  student.firstName = first
  student.lastName = last
  return gb
}

// The fake's revisions are all made on the morning of 2026-10-16, a minute apart. Its
// start is the default, so an upload is always moments old unless a test says otherwise.
const FAKE_MORNING = Date.parse('2026-10-16T09:00:00.000Z')
const THE_NEXT_DAY = Date.parse('2026-10-17T09:00:00.000Z')

function driveFile(options: Parameters<typeof fakeDrive>[0] & { now?: () => number } = {}) {
  const drive = fakeDrive(options)
  const mark = createMemoryDriveMarkStore()
  const file = driveWritableFile({
    fileId: drive.fileId,
    name: () => 'Room 14 2026-27.greatbook.json',
    api: drive.api,
    mark,
    now: options.now ?? (() => FAKE_MORNING),
  })
  return { file, mark, drive }
}

describe('a gradebook kept in Google Drive', () => {
  it('reports an empty file as nothing, so it is seeded from this computer', async () => {
    const { file } = driveFile()
    expect(await file.read()).toBeUndefined()
  })

  it('reads what is there and remembers nothing until it has been taken up', async () => {
    // Reading used to write the note, and that was a way to lose an afternoon. Downloading
    // a file is not the same as having taken up what is in it: every path that read this
    // one and then did not use what it read -- a damaged file, a copy here that would not
    // load, two copies that both moved on with the teacher not yet asked -- was left
    // claiming to have seen Drive's newest revision, and the next write sailed past its
    // check and replaced another computer's work in silence.
    const gb = buildElementaryGradebook()
    const { file, mark, drive } = driveFile({ text: serializeGradebook(gb) })

    expect(await file.read()).toBe(serializeGradebook(gb))
    expect(await mark.read(drive.fileId)).toBeUndefined()

    // The repository says so once it has resolved what is there, and only then.
    await file.markAsSeen()
    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('rev-1')
  })

  it('refuses to write what it has read but not taken up', async () => {
    // The other half of the same rule, and the case that used to go through: read the
    // file, decide nothing about it, and write anyway.
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })

    await file.read()
    const failed = await file.write(serializeGradebook(gb)).catch((cause: unknown) => cause)

    expect(failed).toBeInstanceOf(PersistenceError)
    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(drive.state.uploads).toBe(0)
  })

  it('writes when the copy there is the one this computer put there', async () => {
    const { file, drive } = driveFile()
    await file.write(serializeGradebook(buildElementaryGradebook()))
    expect(drive.state.uploads).toBe(1)

    await file.write(serializeGradebook(withStudentNamed('Ana', 'Ruiz')))
    expect(drive.state.uploads).toBe(2)
  })

  it('refuses to write over a copy another computer changed', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    // Taken up, which is what lets a write be judged against a revision at all.
    await file.markAsSeen()

    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    const failed = await file.write(serializeGradebook(gb)).catch((cause: unknown) => cause)

    expect(failed).toBeInstanceOf(PersistenceError)
    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect((failed as PersistenceError).details).toHaveLength(2)
    // The other computer's copy is still there, untouched.
    expect(drive.state.uploads).toBe(0)
  })

  it('refuses to write over a copy it has never seen', async () => {
    // A second computer opening a gradebook that is already in Drive. It cannot claim
    // to be the newer of the two, so reading has to come first.
    const { file, drive } = driveFile({ text: serializeGradebook(buildElementaryGradebook()) })

    const failed = await file
      .write(serializeGradebook(withStudentNamed('Ana', 'Ruiz')))
      .catch((cause: unknown) => cause)

    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(drive.state.uploads).toBe(0)
  })

  it('writes once the teacher has said which copy wins', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))

    await file.markAsSeen()
    await file.write(serializeGradebook(withStudentNamed('Ana', 'Ruiz')))

    expect(drive.state.uploads).toBe(1)
  })

  it('says so when the gradebook has been put in the trash', async () => {
    const { file } = driveFile({ text: '{}', trashed: true })
    const failed = await file.read().catch((cause: unknown) => cause)
    expect((failed as PersistenceError).kind).toBe('writeFailed')
    expect((failed as PersistenceError).message).toContain('in the trash')
  })

  it('hands a conflict to the repository with its kind intact', async () => {
    // The reason file-repository.ts needed no changes to accept Drive: a failure thrown
    // from a WritableFile as a PersistenceError is passed through rather than reworded,
    // so a disagreement arrives as a disagreement and not as a write that went wrong.
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    await file.markAsSeen()
    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))

    const repo = createFileRepository({ file, shadow: createMemoryRepository(gb) })
    const failed = (await repo.save(gb))._unsafeUnwrapErr()

    expect(failed.kind).toBe('movedOn')
    expect(failed.details).toHaveLength(2)
  })

  it('still writes the copy on this computer when Drive will not take it', async () => {
    // Shadow before file is the whole safety story, and it holds for Drive too: an
    // afternoon's marking is on this computer even when the network refused it.
    const gb = buildElementaryGradebook()
    const shadow = createMemoryRepository()
    const { file, drive } = driveFile()
    drive.state.failWith = new PersistenceError('offline', 'no network')

    const repo = createFileRepository({ file, shadow })
    expect((await repo.save(gb)).isErr()).toBe(true)
    expect((await shadow.load())._unsafeUnwrap()).toEqual(gb)
  })
})

describe('asking whether the file in Drive has moved on', () => {
  it('answers from one small question and never downloads the gradebook', async () => {
    // The whole reason the app can afford to ask every minute. A gradebook is megabytes;
    // this is a sentence about the file.
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    await file.markAsSeen()
    const downloadsAfterReading = drive.state.downloads

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'unchanged' })
    expect(drive.state.downloads).toBe(downloadsAfterReading)
  })

  it('says so when another computer has written since', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    await file.markAsSeen()

    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('says changed when this computer has never looked, because reading is what is wanted', async () => {
    const { file } = driveFile({ text: serializeGradebook(buildElementaryGradebook()) })
    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('answers rather than throwing when Google will not say', async () => {
    const { file, drive } = driveFile({ text: serializeGradebook(buildElementaryGradebook()) })
    drive.state.failWith = new PersistenceError('offline', 'no network')

    const said = await file.changedSinceLastSeen()
    expect(said.kind).toBe('cannotSay')
    expect(said.kind === 'cannotSay' && said.why.kind).toBe('offline')
  })

  it('answers rather than throwing for a file in the bin', async () => {
    const { file } = driveFile({
      text: serializeGradebook(buildElementaryGradebook()),
      trashed: true,
    })
    expect((await file.changedSinceLastSeen()).kind).toBe('cannotSay')
  })

  it('does not mark the copy as seen, so a later write still refuses', async () => {
    // The one that matters most here. If asking recorded what it saw, the app would
    // believe it held what is in Drive and the next write would replace another
    // computer's afternoon without asking anybody.
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })

    const failed = await file.write(serializeGradebook(gb)).catch((cause: unknown) => cause)
    expect(failed).toBeInstanceOf(PersistenceError)
    expect((failed as PersistenceError).kind).toBe('movedOn')
  })
})

describe('the name Drive has for the file', () => {
  function noticing(options: Parameters<typeof fakeDrive>[0] = {}) {
    const drive = fakeDrive(options)
    const seen: string[] = []
    const file = driveWritableFile({
      fileId: drive.fileId,
      name: () => 'Room 14 2026-27.greatbook.json',
      api: drive.api,
      mark: createMemoryDriveMarkStore(),
      noticed: (info) => seen.push(info.name),
    })
    return { file, drive, seen }
  }

  it('is handed back by reading, writing and asking alike', async () => {
    const gb = buildElementaryGradebook()
    const { file, seen } = noticing({ text: serializeGradebook(gb) })

    await file.read()
    await file.markAsSeen()
    expect(seen).toContain('Room 14 2026-27.greatbook.json')

    seen.length = 0
    await file.changedSinceLastSeen()
    expect(seen).toEqual(['Room 14 2026-27.greatbook.json'])

    seen.length = 0
    await file.write(serializeGradebook(gb))
    // Twice: what Drive said about the file before the write, and what it said about the
    // file it had just taken.
    expect(seen).toHaveLength(2)
  })

  it('is learned when the file was renamed on another computer', async () => {
    // The fault this exists for. The name the teacher chose travels inside the gradebook;
    // what the file is called does not, so without this a second computer shows the name
    // the file had in August for ever.
    const gb = buildElementaryGradebook()
    const { file, drive, seen } = noticing({ text: serializeGradebook(gb) })
    await file.read()

    await drive.api.rename(drive.fileId, 'Room 5 2026-27.greatbook.json')
    seen.length = 0
    await file.changedSinceLastSeen()

    expect(seen).toEqual(['Room 5 2026-27.greatbook.json'])
  })

  it('is learned even from a write that was refused', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive, seen } = noticing({ text: serializeGradebook(gb) })
    await file.read()

    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    await drive.api.rename(drive.fileId, 'Room 5 2026-27.greatbook.json')
    seen.length = 0
    await file.write(serializeGradebook(gb)).catch(() => undefined)

    // A message about a write that failed is the worst moment to name the wrong file.
    expect(seen).toEqual(['Room 5 2026-27.greatbook.json'])
  })
})

describe('a read that was never taken up', () => {
  // The sequence that lost an afternoon, traced end to end. Reading marked the revision as
  // seen, and the write check only asks about the revision -- so any path that read the
  // file and then declined to use what it read left the next write free to replace another
  // computer's work, with nothing on any screen.
  it('leaves the other computer safe when the copy here would not load', async () => {
    const theirs = withStudentNamed('Sam', 'Okafor')
    const { file, drive } = driveFile({ text: serializeGradebook(theirs) })
    const ours = buildElementaryGradebook()

    // The shadow refuses, so the repository cannot work out what the place holds and
    // resolves nothing. It used to have marked the revision as seen regardless.
    const brokenShadow = createMemoryRepository()
    brokenShadow.load = () =>
      errAsync(new PersistenceError('readFailed', 'this browser would not open its storage'))
    const repo = createFileRepository({ file, shadow: brokenShadow })

    expect((await repo.load()).isErr()).toBe(true)

    // And now the beat comes round and writes. This is where the afternoon went.
    const wrote = await createFileRepository({ file, shadow: createMemoryRepository(ours) }).save(
      ours,
    )

    expect(wrote.isErr()).toBe(true)
    expect(wrote.isErr() && wrote.error.kind).toBe('movedOn')
    expect(drive.state.uploads).toBe(0)
    expect(drive.state.text).toBe(serializeGradebook(theirs))
  })

  it('leaves a damaged file alone, before and after a read', async () => {
    // The repository refuses to write over a file it cannot read, and says so. After one
    // read the identical write went through, because the read had marked it as seen.
    const { file, drive } = driveFile({ text: '{ not a gradebook' })
    const ours = buildElementaryGradebook()
    const repo = createFileRepository({ file, shadow: createMemoryRepository(ours) })

    expect((await repo.load()).isErr()).toBe(true)
    const wrote = await repo.save(ours)

    expect(wrote.isErr()).toBe(true)
    expect(drive.state.uploads).toBe(0)
    expect(drive.state.text).toBe('{ not a gradebook')
  })

  it('writes once the copy there has actually been taken up', async () => {
    // The other side of it: resolving really does let the write through, or the app could
    // never keep a copy in Drive at all.
    const theirs = withStudentNamed('Sam', 'Okafor')
    const { file, drive } = driveFile({ text: serializeGradebook(theirs) })
    const shadow = createMemoryRepository()
    const repo = createFileRepository({ file, shadow })

    // Nothing on this computer yet, so what is in Drive is the gradebook and taking it up
    // is what the open does.
    expect((await repo.load())._unsafeUnwrap()).toEqual(theirs)

    const wrote = await repo.save(withStudentNamed('Ana', 'Ruiz'))

    expect(wrote.isOk()).toBe(true)
    expect(drive.state.uploads).toBe(1)
  })
})

describe('marking what was read, and nothing newer', () => {
  it('rejects a latest-content download when Drive changes during the read', async () => {
    const { file, mark, drive } = driveFile({ text: 'initial revision' })
    const download = drive.api.download
    drive.api.download = (id) => {
      const bytes = download(id)
      drive.changedElsewhere('new remote work')
      return bytes
    }
    await expect(file.read()).rejects.toMatchObject({ kind: 'movedOn' })
    await expect(file.markReadAsSeen()).rejects.toMatchObject({ kind: 'readFailed' })
    expect(await mark.read(drive.fileId)).toBeUndefined()
    await expect(file.write('local work')).rejects.toMatchObject({ kind: 'movedOn' })
    expect(drive.state.uploads).toBe(0)
    drive.api.download = download
    expect(await file.read()).toBe('new remote work')
    await file.markReadAsSeen()
    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('rev-2')
  })

  it('does not accept an empty file until its read is taken up', async () => {
    const { file, mark, drive } = driveFile()
    expect(await file.read()).toBeUndefined()
    expect(await mark.read(drive.fileId)).toBeUndefined()
    drive.changedElsewhere('another computer’s work')
    await file.markReadAsSeen()
    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('')
    await expect(file.write('local work')).rejects.toMatchObject({ kind: 'movedOn' })
    expect(drive.state.text).toBe('another computer’s work')
    expect(drive.state.uploads).toBe(0)
  })

  it('cannot accept a previous read after a later read fails', async () => {
    const { file, mark, drive } = driveFile({ text: 'first read' })
    await file.read()
    drive.state.failWith = new PersistenceError('offline', 'no network')
    await expect(file.read()).rejects.toMatchObject({ kind: 'offline' })
    await expect(file.markReadAsSeen()).rejects.toMatchObject({ kind: 'readFailed' })
    expect(await mark.read(drive.fileId)).toBeUndefined()
  })

  it('records the revision the read downloaded, not one written after it', async () => {
    // Another computer can write in the seconds between a download and the repository
    // saying it has taken it up. Marking whatever Drive holds by then would let the next
    // write here replace that computer's work without anyone having seen it.
    const gb = buildElementaryGradebook()
    const { file, mark, drive } = driveFile({ text: serializeGradebook(gb) })

    await file.read()
    drive.changedElsewhere(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    await file.markReadAsSeen()

    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('rev-1')
    const failed = await file.write(serializeGradebook(gb)).catch((cause: unknown) => cause)
    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(drive.state.text).toContain('Okafor')
  })

  it('is what the repository uses when it takes up what it read', async () => {
    const theirs = withStudentNamed('Sam', 'Okafor')
    const { file, mark, drive } = driveFile({ text: serializeGradebook(theirs) })
    const repo = createFileRepository({ file, shadow: createMemoryRepository() })

    const look = repo.whatIsThere
    if (look === undefined) throw new Error('a Drive repository can always be looked at')
    const looked = (await look())._unsafeUnwrap()
    drive.changedElsewhere(serializeGradebook(withStudentNamed('Ana', 'Ruiz')))
    await looked.take()

    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('rev-1')
  })
})

// A write whose upload landed on top of another computer's. Drive cannot refuse an upload
// for the revision having moved on since the check, so the gap between the two cannot be
// closed from here; it can be seen afterwards, in Drive's history of the file.
describe("an upload that landed on another computer's write", () => {
  const ours = serializeGradebook(withStudentNamed('Here', 'Only'))
  const theirs = serializeGradebook(withStudentNamed('There', 'Only'))

  async function landedOnTop() {
    const gb = buildElementaryGradebook()
    const found = driveFile({ text: serializeGradebook(gb) })
    await found.file.read()
    await found.file.markReadAsSeen()
    found.drive.state.beforeUpload = () => {
      found.drive.changedElsewhere(theirs)
    }
    const failed = await found.file.write(ours).catch((cause: unknown) => cause)
    return { ...found, failed }
  }

  it('is refused as moved on, so it is not taken for settled', async () => {
    const { failed, drive } = await landedOnTop()
    expect((failed as PersistenceError).kind).toBe('movedOn')
    // It did go up: Drive has no way to refuse it.
    expect(drive.state.text).toBe(ours)
  })

  it('says the file changed, and reads the work it landed on', async () => {
    const { file } = await landedOnTop()
    expect((await file.changedSinceLastSeen()).kind).toBe('changed')
    expect(await file.read()).toBe(theirs)
  })

  it('writes again once that work has been taken up', async () => {
    const { file, drive } = await landedOnTop()
    await file.read()
    await file.markReadAsSeen()
    await file.write(ours)
    expect(drive.state.text).toBe(ours)
    expect((await file.changedSinceLastSeen()).kind).toBe('unchanged')
  })

  it('does not mark as seen what another computer wrote after it', async () => {
    // Taking up the missed revision used to mark the newest one as seen, and when another
    // computer had written again in the meantime, the next write from here replaced that
    // unread.
    const { file, drive } = await landedOnTop()
    const later = serializeGradebook(withStudentNamed('Later', 'There'))
    drive.changedElsewhere(later)

    expect(await file.read()).toBe(theirs)
    await file.markReadAsSeen()

    const failed = await file.write(ours).catch((cause: unknown) => cause)
    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(drive.state.text).toBe(later)
    expect((await file.changedSinceLastSeen()).kind).toBe('changed')
    expect(await file.read()).toBe(later)
  })

  it('still knows after the app is closed and opened again', async () => {
    const { mark, drive } = await landedOnTop()
    const reopened = driveWritableFile({
      fileId: drive.fileId,
      name: () => 'Room 14 2026-27.greatbook.json',
      api: drive.api,
      mark,
    })
    expect(await reopened.read()).toBe(theirs)
  })

  it('keeps a missed revision unresolved when its recovery download fails', async () => {
    const { file, mark, drive } = await landedOnTop()
    const before = await mark.read(drive.fileId)
    drive.api.downloadRevision = () =>
      errAsync(new PersistenceError('readFailed', 'revision unavailable'))
    const downloads = drive.state.downloads
    await expect(file.read()).rejects.toMatchObject({ kind: 'readFailed' })
    await expect(file.markReadAsSeen()).rejects.toMatchObject({ kind: 'readFailed' })
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
    expect(await mark.read(drive.fileId)).toEqual(before)
    expect(drive.state.downloads).toBe(downloads)
    expect(drive.state.uploads).toBe(1)
  })

  it('still recovers missed work when the latest file has become empty', async () => {
    const { file, drive } = await landedOnTop()
    drive.changedElsewhere('')
    expect(await file.read()).toBe(theirs)
    await file.markReadAsSeen()
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
    expect(drive.state.text).toBe('')
    expect(drive.state.uploads).toBe(1)
  })

  it('retains collision information in memory when saving its recovery record fails', async () => {
    const { file, mark, drive } = driveFile({ text: 'original' })
    await file.read()
    await file.markReadAsSeen()
    const writeMark = mark.write
    mark.write = () => Promise.reject(new PersistenceError('writeFailed', 'storage full'))
    drive.state.beforeUpload = () => {
      drive.changedElsewhere(theirs)
    }
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'writeFailed' })
    mark.write = writeMark
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
    expect(await file.read()).toBe(theirs)
    expect(drive.state.uploads).toBe(1)
    mark.write = writeMark
    await file.markReadAsSeen()
    expect((await mark.read(drive.fileId))?.headRevisionId).toBe('rev-3')
  })

  it('does not read or upload without access to its recovery record', async () => {
    const { file, mark, drive } = driveFile()
    mark.read = () => Promise.reject(new PersistenceError('readFailed', 'storage unavailable'))
    await expect(file.read()).rejects.toMatchObject({ kind: 'readFailed' })
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'readFailed' })
    expect(drive.state.uploads).toBe(0)
  })

  it('is not suspected of an ordinary write', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    await file.markReadAsSeen()
    await file.write(ours)
    await file.write(theirs)
    expect(drive.state.text).toBe(theirs)
    expect((await file.changedSinceLastSeen()).kind).toBe('unchanged')
  })

  it('checks against an existing empty revision rather than the start of history', async () => {
    const { file, drive } = driveFile({ text: 'old content' })
    drive.changedElsewhere('more old content')
    drive.changedElsewhere('')
    expect(await file.read()).toBeUndefined()
    await file.markReadAsSeen()
    await file.write(ours)
    expect(drive.state.uploads).toBe(1)
    expect((await file.changedSinceLastSeen()).kind).toBe('unchanged')
  })

  it('keeps an upload unverified until its history can be checked', async () => {
    const gb = buildElementaryGradebook()
    const { file, drive, mark } = driveFile({ text: serializeGradebook(gb) })
    await file.read()
    await file.markReadAsSeen()
    const history = drive.api.revisionIds
    drive.api.revisionIds = () => errAsync(new PersistenceError('offline', 'no network'))
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'offline' })
    expect((await mark.read(drive.fileId))?.pendingVerification?.uploadedRevisionId).toBe('rev-2')
    await expect(file.read()).rejects.toMatchObject({ kind: 'offline' })
    await expect(file.write(theirs)).rejects.toMatchObject({ kind: 'offline' })
    expect(drive.state.uploads).toBe(1)
    drive.api.revisionIds = history
    expect(await file.read()).toBe(ours)
    expect((await mark.read(drive.fileId))?.pendingVerification).toBeUndefined()
    expect(drive.state.text).toBe(ours)
  })

  it('recovers an overwritten revision after reopening an unverified upload', async () => {
    const { file, drive, mark } = driveFile({ text: 'original' })
    await file.read()
    await file.markReadAsSeen()
    const history = drive.api.revisionIds
    drive.api.revisionIds = () => errAsync(new PersistenceError('offline', 'no network'))
    drive.state.beforeUpload = () => {
      drive.changedElsewhere(theirs)
    }
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'offline' })
    const reopened = driveWritableFile({
      fileId: drive.fileId,
      name: () => 'gradebook',
      api: drive.api,
      mark,
    })
    await expect(reopened.read()).rejects.toMatchObject({ kind: 'offline' })
    drive.api.revisionIds = history
    expect(await reopened.read()).toBe(theirs)
    expect((await mark.read(drive.fileId))?.missedRevisionId).toBe('rev-2')
    await expect(reopened.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
    expect(drive.state.uploads).toBe(1)
  })

  // Missing from the list moments after the upload is Drive's list catching up, so it is
  // asked about again rather than settled.
  const withHistoryMissing = (scenario: 'baseline' | 'upload', now: () => number) => {
    const { file, drive, mark } = driveFile({ text: 'original', now })
    const history = drive.api.revisionIds
    if (scenario === 'upload')
      drive.api.revisionIds = () => history(drive.fileId).map((ids) => ids.slice(0, -1))
    return { file, drive, mark }
  }

  it.each(['baseline', 'upload'] as const)(
    'does not clear uncertainty with the %s missing moments after the upload',
    async (scenario) => {
      const { file, drive, mark } = withHistoryMissing(scenario, () => FAKE_MORNING)
      await file.read()
      await file.markReadAsSeen()
      drive.state.beforeUpload = () => {
        if (scenario === 'baseline') drive.state.history.splice(0)
      }
      await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
      await expect(file.read()).rejects.toMatchObject({ kind: 'movedOn' })
      await expect(file.markReadAsSeen()).rejects.toMatchObject({ kind: 'readFailed' })
      await expect(file.write(theirs)).rejects.toMatchObject({ kind: 'movedOn' })
      expect((await mark.read(drive.fileId))?.pendingVerification).toBeDefined()
      expect(drive.state.uploads).toBe(1)
    },
  )

  // Drive drops revisions that are no longer the newest, and a dropped one never comes
  // back. Waiting for it stopped sync for good, with removing Drive the only way out.
  it.each(['baseline', 'upload'] as const)(
    'settles an upload whose %s is still missing long afterwards',
    async (scenario) => {
      let now = FAKE_MORNING
      const { file, drive, mark } = withHistoryMissing(scenario, () => now)
      await file.read()
      await file.markReadAsSeen()
      drive.state.beforeUpload = () => {
        if (scenario === 'baseline') drive.state.history.splice(0)
      }
      await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })

      now = THE_NEXT_DAY
      expect(await file.read()).toBe(ours)
      expect((await mark.read(drive.fileId))?.pendingVerification).toBeUndefined()
      await file.write(theirs)
      expect(drive.state.text).toBe(theirs)
      expect(drive.state.uploads).toBe(2)
    },
  )

  it('takes up the newest of several revisions written over at once', async () => {
    // Each computer wrote on top of the one before, so the newest carries both.
    const { file, drive, mark } = driveFile({ text: 'original' })
    await file.read()
    await file.markReadAsSeen()
    drive.state.beforeUpload = () => {
      drive.changedElsewhere('first branch')
      drive.changedElsewhere('second branch')
    }
    await expect(file.write(ours)).rejects.toMatchObject({ kind: 'movedOn' })
    expect((await mark.read(drive.fileId))?.missedRevisionId).toBe('rev-3')
    expect(await file.read()).toBe('second branch')
    // Once taken up, the two brought together are written as one.
    await file.markReadAsSeen()
    await file.write(theirs)
    expect(drive.state.text).toBe(theirs)
    expect(drive.state.uploads).toBe(2)
  })

  it('takes up the newest revision once a missed one is gone from Drive', async () => {
    // Waiting for a revision Drive no longer has stopped sync for good. The computer whose
    // work it was still holds that work, and brings it back on its own next read.
    const { file, mark, drive } = await landedOnTop()
    const missed = (await mark.read(drive.fileId))?.missedRevisionId
    drive.state.history = drive.state.history.filter((one) => one.id !== missed)

    expect(await file.read()).toBe(drive.state.text)
    await file.markReadAsSeen()
    expect((await mark.read(drive.fileId))?.missedRevisionId).toBeUndefined()
    await file.write(theirs)
    expect(drive.state.text).toBe(theirs)
  })

  it('keeps waiting for a missed revision while the history cannot be read', async () => {
    const { file, mark, drive } = await landedOnTop()
    const before = await mark.read(drive.fileId)
    drive.api.downloadRevision = () => errAsync(new PersistenceError('offline', 'no network'))
    drive.api.revisionIds = () => errAsync(new PersistenceError('offline', 'no network'))
    await expect(file.read()).rejects.toMatchObject({ kind: 'offline' })
    expect(await mark.read(drive.fileId)).toEqual(before)
  })
})

// Two tabs of one browser share the note of what was last seen in Drive, and a note one
// tab moved on used to let the other write its older copy over the first one's work.
describe('two tabs keeping the same Drive file', () => {
  it('refuses the tab that has not seen what the other one wrote', async () => {
    const gb = buildElementaryGradebook()
    const drive = fakeDrive({ text: serializeGradebook(gb) })
    const mark = createMemoryDriveMarkStore()
    const tab = () =>
      driveWritableFile({
        fileId: drive.fileId,
        name: () => 'Room 14 2026-27.greatbook.json',
        api: drive.api,
        mark,
      })
    const first = tab()
    const second = tab()
    for (const one of [first, second]) {
      await one.read()
      await one.markReadAsSeen()
    }

    await first.write(serializeGradebook(withStudentNamed('First', 'Tab')))
    const failed = await second
      .write(serializeGradebook(withStudentNamed('Second', 'Tab')))
      .catch((cause: unknown) => cause)

    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(drive.state.text).toContain('First')
  })
})
