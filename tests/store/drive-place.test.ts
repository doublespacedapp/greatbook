import { okAsync } from 'neverthrow'
import { beforeEach, describe, expect, it } from 'vitest'

import { type GoogleAuth, PersistenceError, createMemoryDriveMarkStore } from '@/persistence'
import { createDriveSupport, placeFrom } from '@/store'

import { fakeDrive } from '../persistence/fake-drive'

// A teacher who is signed in and stays signed in. Where a gradebook is has nothing to do
// with consent, so every test here has it already given.
const signedIn: GoogleAuth = {
  available: () => true,
  ready: () => Promise.resolve(true),
  silentToken: () => okAsync({ value: 'token', expiresAt: Date.now() + 3_600_000 }),
  requestToken: () => okAsync({ value: 'token', expiresAt: Date.now() + 3_600_000 }),
  account: () => okAsync({ sub: 'sub-1', email: 'teacher@school.org' }),
  forgetToken: () => undefined,
  signOut: () => Promise.resolve(),
}

const NAME = 'Room 14 2026-27.greatbook.json'

function drivePlace(options: Parameters<typeof fakeDrive>[0] = {}, gradebookId?: string) {
  const drive = fakeDrive(options)
  const support = createDriveSupport({
    auth: signedIn,
    api: drive.api,
    mark: createMemoryDriveMarkStore(),
    ...(gradebookId === undefined ? {} : { gradebookId: () => gradebookId }),
  })
  return { drive, support, place: placeFrom('drive', support) }
}

describe('where a gradebook in Google Drive is', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('says only the name until Google has been asked which folder it is in', async () => {
    const { place } = drivePlace({ folders: ['My Drive', 'School'] })
    const opened = await place.pickExisting()

    // Drawing the screen must never wait on a network, so this is the answer the
    // interface gets first, whatever Drive would eventually say.
    expect(opened?.location()).toEqual({ kind: 'nameOnly', name: NAME })
  })

  it('uses a cached token even if the sign-in script could not load at startup', async () => {
    const drive = fakeDrive()
    const support = createDriveSupport({
      auth: { ...signedIn, available: () => false, ready: () => Promise.resolve(false) },
      api: drive.api,
      mark: createMemoryDriveMarkStore(),
    })
    const place = placeFrom('drive', support)
    expect(await place.settleAvailable?.()).toBe(false)
    const file = await place.pickExisting()
    expect(await file?.accessTo()).toBe('granted')
  })

  it('says the folders it sits in once Google has said', async () => {
    const { place } = drivePlace({ folders: ['My Drive', 'School'] })
    const opened = await place.pickExisting()

    expect(await opened?.settledLocation?.()).toEqual({
      kind: 'folderPath',
      folders: ['My Drive', 'School'],
      name: NAME,
    })
    // And from then on without asking again.
    expect(opened?.location()).toEqual({
      kind: 'folderPath',
      folders: ['My Drive', 'School'],
      name: NAME,
    })
  })

  it('asks Google once and remembers the answer', async () => {
    const { drive, place } = drivePlace({ folders: ['My Drive'] })
    const opened = await place.pickExisting()

    await opened?.settledLocation?.()
    await opened?.settledLocation?.()
    const again = await place.pickExisting()
    await again?.settledLocation?.()

    expect(drive.state.folderPathCalls).toBe(1)
  })

  it('falls back to the name when Google will not say, and asks no more', async () => {
    // The ordinary answer under drive.file: this app may see the gradebook it made and
    // nothing around it. Not being told is not a failure, and there is nothing to show.
    const { drive, place } = drivePlace({ folders: ['My Drive'] })
    const opened = await place.pickExisting()
    drive.state.failWith = new PersistenceError('unavailable', 'no')

    expect(await opened?.settledLocation?.()).toEqual({ kind: 'nameOnly', name: NAME })
    // A refusal is remembered as an answer, so the same question is not asked again
    // every time the screen that would have shown it is drawn.
    await opened?.settledLocation?.()
    expect(drive.state.folderPathCalls).toBe(1)
  })

  it('says only the name when Drive has no folder to name', async () => {
    const { place } = drivePlace()
    const opened = await place.pickExisting()

    expect(await opened?.settledLocation?.()).toEqual({ kind: 'nameOnly', name: NAME })
  })

  it('leaves a new gradebook loose in the Drive rather than in a folder of its own', async () => {
    // Two files a teacher can see, move and rename are easier to keep track of than a
    // folder they did not ask for, and moving or renaming breaks nothing: a gradebook is
    // followed by the id Drive gave it, never by where it sits or what it is called.
    const { drive, place } = drivePlace()

    const opened = await place.pickNew('Gradebook 2026-27')

    expect(opened).toBeDefined()
    expect(drive.state.createdIn).toBeUndefined()
  })
})

describe('one gradebook, one file in Google Drive', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('uses the file already holding this gradebook rather than making a second', async () => {
    // What turning the copy on twice used to do, and what the teacher saw for it: a pile
    // of files in their Drive all called the same thing, because every name this app
    // suggests comes from the school year.
    const { drive, place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')

    const opened = await place.pickNew('Gradebook 2026-27')

    expect(opened?.name).toBe(NAME)
    expect(drive.state.created).toEqual([])
  })

  it('makes a new file when the gradebook in Drive is a different one', async () => {
    // Next September. Last year's gradebook is still in the Drive, and adopting it would
    // hand the teacher a gradebook that reconciling then has to refuse.
    const { drive, place } = drivePlace({ gradebookId: 'gb-last-year' }, 'gb-this-year')

    await place.pickNew('Gradebook 2026-27')

    expect(drive.state.created).toEqual([
      { name: 'Gradebook 2026-27.greatbook.json', gradebookId: 'gb-this-year' },
    ])
  })

  it('records which gradebook a new file holds, so it can be found again', async () => {
    const { drive, place } = drivePlace({ empty: true }, 'gb-1')

    await place.pickNew('Gradebook 2026-27')

    expect(drive.state.created[0]?.gradebookId).toBe('gb-1')
  })

  it('makes nothing at all when the listing failed rather than a second file', async () => {
    // A listing that failed is not a listing that found none. Going on would make exactly
    // the duplicate this whole section exists to prevent, and one rate-limited request at
    // the moment the teacher turns the copy on is enough to reach it.
    const { drive, place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')
    drive.state.failWith = new PersistenceError('offline', 'Drive is not answering')

    const opened = await place.pickNew('Gradebook 2026-27')

    expect(opened).toBeUndefined()
    expect(drive.state.created).toEqual([])
  })

  it('numbers a new file rather than adding another with a name already in use', async () => {
    // Drive says nothing when two files share a name, so a teacher looking at their own
    // Drive would have no way to tell which gradebook is which. This is the numbering
    // every operating system does, done here because Drive will not do it.
    const { drive, place } = drivePlace(
      { name: 'Gradebook 2026-27.greatbook.json', gradebookId: 'gb-old' },
      'gb-new',
    )

    await place.pickNew('Gradebook 2026-27')

    expect(drive.state.created).toEqual([
      { name: 'Gradebook 2026-27 (2).greatbook.json', gradebookId: 'gb-new' },
    ])
  })

  it('finds this gradebook on another computer, not merely the newest one', async () => {
    // Under drive.file the app sees the gradebooks it made and nothing else, which is
    // what lets a second computer find the right one with nothing asked of the teacher.
    const { place } = drivePlace(
      {
        empty: true,
        others: [
          { fileId: 'newer', name: 'Gradebook 2026-27.greatbook.json', gradebookId: 'gb-other' },
          { fileId: 'wanted', name: 'Room 14.greatbook.json', gradebookId: 'gb-1' },
        ],
      },
      'gb-1',
    )

    const opened = await place.pickExisting()

    expect(opened?.name).toBe('Room 14.greatbook.json')
  })
})

// What signing out of Google does, and more to the point what it does not do. A teacher
// asked to be able to change accounts; nobody asked to lose a gradebook, and the two
// would be easy to confuse in the code because both begin by throwing local state away.
describe('signing out of the Google account', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('leaves the gradebook in Drive exactly where it is', async () => {
    const { drive, place } = drivePlace({ text: '{"marking":"kept"}' }, 'gb-1')
    await place.pickExisting()

    await place.signOut?.()

    expect(drive.state.text).toBe('{"marking":"kept"}')
    expect(drive.state.trashed).toBe(false)
    expect(drive.state.renamed).toEqual([])
  })

  it('forgets which file this computer was using', async () => {
    const { place } = drivePlace({ text: '{}' }, 'gb-1')
    const opened = await place.pickExisting()
    await opened?.remember()
    expect(localStorage.getItem('greatbook-drive-file')).not.toBeNull()

    // As the app does it: the copy stops being kept, then the account is left.
    await place.forget()
    await place.signOut?.()

    expect(localStorage.getItem('greatbook-drive-file')).toBeNull()
  })

  // The question a teacher actually has. Signing back in to the same account finds the
  // same file, because Drive is matched on which gradebook a file holds rather than on
  // the id this computer had written down -- and that id is gone.
  it('finds the same file again when the teacher signs back in', async () => {
    const { drive, place } = drivePlace({ text: '{"marking":"kept"}' }, 'gb-1')
    const before = await place.pickExisting()
    await before?.remember()

    await place.forget()
    await place.signOut?.()
    const after = await place.pickExisting()

    // Named rather than compared to before alone, which two undefineds would satisfy.
    expect(after?.name).toBe('Room 14 2026-27.greatbook.json')
    expect(after?.name).toBe(before?.name)
    expect(drive.state.text).toBe('{"marking":"kept"}')
    // Nothing new was made alongside it, which is the failure this would show up as.
    expect(drive.state.created).toEqual([])
  })
})

describe('what a gradebook in Google Drive is called', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('is the teacher’s to choose, which is not true of the name it was given', async () => {
    // The one place in the app where a file is named without the teacher ever being
    // asked: a file on a disk is named in the dialog they filled in themselves, and Drive
    // has no dialog at all.
    const { drive, place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')
    const opened = await place.pickExisting()

    expect(await opened?.renameTo?.('Room 14')).toEqual({
      kind: 'renamed',
      name: 'Room 14.greatbook.json',
    })
    expect(drive.state.renamed).toEqual([
      { fileId: 'drive-file-1', name: 'Room 14.greatbook.json' },
    ])
    // And the app is calling it that from then on, rather than showing a name the
    // teacher replaced.
    expect(opened?.name).toBe('Room 14.greatbook.json')
    expect(opened?.location()).toEqual({ kind: 'nameOnly', name: 'Room 14.greatbook.json' })
  })

  // Refused rather than nothing, and carrying what Google actually said.
  //
  // The reason is the whole of what a teacher can act on: signed out, offline and out of
  // room are three different things to do next, and this used to collapse all of them
  // into a silence that looked exactly like success.
  it('keeps the name it has when Drive refuses the new one, and says why', async () => {
    const { drive, place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')
    const opened = await place.pickExisting()
    drive.state.failWith = new PersistenceError('offline', 'no network')

    expect(await opened?.renameTo?.('Room 14')).toEqual({ kind: 'refused', why: 'no network' })
    expect(opened?.name).toBe(NAME)
  })

  it('is not blank, whatever the teacher typed', async () => {
    const { drive, place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')
    const opened = await place.pickExisting()

    const said = await opened?.renameTo?.('   ')

    expect(said?.kind).toBe('refused')
    expect(drive.state.renamed).toEqual([])
    expect(opened?.name).toBe(NAME)
  })

  it('is remembered, so the next launch shows what the teacher chose', async () => {
    const { place } = drivePlace({ gradebookId: 'gb-1' }, 'gb-1')
    const opened = await place.pickExisting()
    await opened?.remember()

    await opened?.renameTo?.('Room 14')

    expect((await place.readRemembered())?.name).toBe('Room 14.greatbook.json')
  })
})

// One teacher, one file in Drive, two computers.
//
// This computer is the second one: it wrote down which file holds the gradebook under the
// name the file had at the time, and the rename then happened somewhere it cannot see. So
// the rename is done straight through the api, standing for the other computer -- going
// through a support of this app's would write the new name into this browser's own note
// and there would be nothing left to find out.
describe('a gradebook renamed on the teachers other computer', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  // This computer, as it is on the morning after: a note naming a file, and a name in that
  // note that was true when it was written.
  async function secondComputer(drive: ReturnType<typeof fakeDrive>) {
    const support = createDriveSupport({
      auth: signedIn,
      api: drive.api,
      mark: createMemoryDriveMarkStore(),
      gradebookId: () => 'gb-1',
    })
    const place = placeFrom('drive', support)
    const opened = await place.pickExisting()
    await opened?.remember()
    return { place, support }
  }

  const renamedElsewhere = async (drive: ReturnType<typeof fakeDrive>, to: string) => {
    const said = await drive.api.rename(drive.fileId, to)
    if (said.isErr()) throw said.error
  }

  it('shows the name it really has, once anything has been read', async () => {
    // The fault this exists for. The name the teacher chose travels inside the gradebook;
    // what the file is called does not, so this computer went on showing the name the file
    // had in August for ever -- and relaunching did not help, because it read the same
    // stale note again.
    const drive = fakeDrive({ gradebookId: 'gb-1', text: '{}' })
    const { place } = await secondComputer(drive)
    await renamedElsewhere(drive, 'Room 5.greatbook.json')

    const opened = await place.readRemembered()
    expect(opened?.name).toBe(NAME)

    // The one sync that already happens on the way in.
    await opened?.writable().read()

    expect(opened?.name).toBe('Room 5.greatbook.json')
    expect(opened?.location()).toEqual({ kind: 'nameOnly', name: 'Room 5.greatbook.json' })
  })

  it('learns the new name from a check, without reading the gradebook at all', async () => {
    // What makes this work while the app merely sits open. Asking costs one small request
    // and carries the name with it.
    const drive = fakeDrive({ gradebookId: 'gb-1', text: '{}' })
    const { place } = await secondComputer(drive)
    await renamedElsewhere(drive, 'Room 5.greatbook.json')

    const opened = await place.readRemembered()
    const writable = opened?.writable()
    if (writable === undefined) throw new Error('nothing opened')
    const downloadsBefore = drive.state.downloads

    await (
      writable as unknown as { changedSinceLastSeen: () => Promise<unknown> }
    ).changedSinceLastSeen()

    expect(opened?.name).toBe('Room 5.greatbook.json')
    expect(drive.state.downloads).toBe(downloadsBefore)
  })

  it('writes the new name down, so the launch after that needs no request', async () => {
    const drive = fakeDrive({ gradebookId: 'gb-1', text: '{}' })
    const { place } = await secondComputer(drive)
    await renamedElsewhere(drive, 'Room 5.greatbook.json')

    const opened = await place.readRemembered()
    await opened?.writable().read()

    // A relaunch: a fresh support over the same browser storage, reading the note alone.
    const relaunched = createDriveSupport({
      auth: signedIn,
      api: drive.api,
      mark: createMemoryDriveMarkStore(),
      gradebookId: () => 'gb-1',
    })
    expect((await relaunched.readRemembered())?.name).toBe('Room 5.greatbook.json')
  })

  it('is not written back over when a disagreement is settled', async () => {
    // remember() used to hand back a name captured when the file was opened, so settling
    // two copies put the name from before the rename back into the note on this device.
    const drive = fakeDrive({ gradebookId: 'gb-1', text: '{}' })
    const { place } = await secondComputer(drive)
    await renamedElsewhere(drive, 'Room 5.greatbook.json')

    const opened = await place.readRemembered()
    await opened?.writable().read()

    // What keepWhatIsHere and takeWhatIsThere both call.
    await opened?.remember()

    expect((await place.readRemembered())?.name).toBe('Room 5.greatbook.json')
  })

  it('does not put the old note back on top of what Drive said', async () => {
    const drive = fakeDrive({ gradebookId: 'gb-1', text: '{}' })
    const { place } = await secondComputer(drive)
    await renamedElsewhere(drive, 'Room 5.greatbook.json')

    const opened = await place.readRemembered()
    await opened?.writable().read()

    // Asked a second time in the same session, which used to overwrite the map.
    await place.readRemembered()

    expect(opened?.name).toBe('Room 5.greatbook.json')
  })
})
