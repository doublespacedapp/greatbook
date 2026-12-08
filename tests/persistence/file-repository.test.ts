import { describe, expect, it } from 'vitest'

import { canonicalJson } from '@/domain/canonical'
import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { SCHEMA_VERSION, type Gradebook } from '@/domain/schema'
import {
  type WritableFile,
  createFileRepository,
  createMemoryBaseDocumentStore,
  createMemoryRepository,
  serializeGradebook,
} from '@/persistence'

// A file that lives in a string. Every rule the repository enforces is about what it
// reads and writes, so this is the whole platform it needs.
function fakeFile(initial?: string) {
  const state: { text: string | undefined; writes: string[]; failWith?: Error } = {
    text: initial,
    writes: [],
  }
  const file: WritableFile = {
    name: 'Room 14 2026-27.greatbook.json',
    read: () => Promise.resolve(state.text),
    write: (text) => {
      if (state.failWith !== undefined) return Promise.reject(state.failWith)
      state.text = text
      state.writes.push(text)
      return Promise.resolve()
    },
  }
  return { file, state }
}

function withStudentNamed(first: string, last: string): Gradebook {
  const gb = structuredClone(buildElementaryGradebook())
  const student = Object.values(gb.students)[0]
  if (student === undefined) throw new Error('fixture changed')
  student.firstName = first
  student.lastName = last
  return gb
}

describe('a gradebook kept in a file', () => {
  it.each(['missing', 'unreadable'] as const)(
    'reconciles backup bookkeeping with a %s agreement and stays settled after reopening',
    async (agreement) => {
      const ours = structuredClone(buildElementaryGradebook())
      const theirs = structuredClone(ours)
      ours.meta.lastBackupAt = instant('2026-10-17T12:00:00.000Z')
      theirs.meta.updatedAt = instant('2026-10-17T13:00:00.000Z')
      const { file } = fakeFile(serializeGradebook(theirs))
      const shadow = createMemoryRepository(ours)
      const base = createMemoryBaseDocumentStore(agreement === 'unreadable' ? '{}' : undefined)
      const repo = createFileRepository({ file, shadow, base })

      if (repo.whatIsThere === undefined) throw new Error('comparison unavailable')
      const found = (await repo.whatIsThere())._unsafeUnwrap()
      expect(found.holds.kind).toBe('broughtTogether')
      // Comparison alone must not move either the working copy or its agreement.
      expect(shadow.current()).toEqual(ours)
      const combined = (await found.take())._unsafeUnwrap()
      if (combined === null) throw new Error('gradebook missing')
      expect(combined).toEqual({
        ...ours,
        meta: { ...ours.meta, updatedAt: theirs.meta.updatedAt },
      })
      expect((await repo.save(combined)).isOk()).toBe(true)

      const reopened = createFileRepository({ file, shadow, base })
      if (reopened.whatIsThere === undefined) throw new Error('comparison unavailable')
      expect((await reopened.whatIsThere())._unsafeUnwrap().holds.kind).toBe('theSame')
    },
  )

  it.each(['name', 'student', 'removal'] as const)(
    'does not treat a changed %s as bookkeeping without an agreement',
    async (change) => {
      const ours = structuredClone(buildElementaryGradebook())
      const theirs = structuredClone(ours)
      ours.meta.lastBackupAt = instant('2026-10-17T12:00:00.000Z')
      if (change === 'name') theirs.meta.name = 'Another name'
      const student = Object.values(theirs.students)[0]
      if (student === undefined) throw new Error('fixture changed')
      if (change === 'student') student.firstName = 'Changed'
      if (change === 'removal') {
        expect(Object.keys(theirs.scores).length).toBeGreaterThan(0)
        theirs.scores = Object.fromEntries(Object.entries(theirs.scores).slice(1))
      }
      const { file } = fakeFile(serializeGradebook(theirs))
      const repo = createFileRepository({ file, shadow: createMemoryRepository(ours) })

      expect((await repo.load())._unsafeUnwrapErr().kind).toBe('conflict')
    },
  )

  it('round-trips through the file', async () => {
    const gb = buildElementaryGradebook()
    const { file } = fakeFile()
    const repo = createFileRepository({ file, shadow: createMemoryRepository() })

    expect((await repo.save(gb)).isOk()).toBe(true)
    const back = await repo.load()
    expect(back._unsafeUnwrap()).toEqual(gb)
  })

  it('writes the copy on this device before the file', async () => {
    // The durability guarantee: if the machine stops between the two writes, the
    // copy here is the one that survives.
    const order: string[] = []
    const gb = buildElementaryGradebook()
    const memory = createMemoryRepository()
    const shadow = {
      ...memory,
      save: (doc: Gradebook) => {
        order.push('device')
        return memory.save(doc)
      },
    }
    const file: WritableFile = {
      name: 'f.greatbook.json',
      read: () => Promise.resolve(undefined),
      write: () => {
        order.push('file')
        return Promise.resolve()
      },
    }

    await createFileRepository({ file, shadow }).save(gb)
    expect(order).toEqual(['device', 'file'])
  })

  it('seeds an empty file from the copy on this device', async () => {
    const gb = buildElementaryGradebook()
    const { file, state } = fakeFile('')
    const repo = createFileRepository({ file, shadow: createMemoryRepository(gb) })

    const back = await repo.load()
    expect(back._unsafeUnwrap()).toEqual(gb)
    expect(state.writes).toHaveLength(1)
  })

  it('seeds the copy on this device from an existing file', async () => {
    const gb = buildElementaryGradebook()
    const shadow = createMemoryRepository()
    const { file } = fakeFile(serializeGradebook(gb))

    const back = await createFileRepository({ file, shadow }).load()
    expect(back._unsafeUnwrap()).toEqual(gb)
    expect(shadow.current()).toEqual(gb)
  })

  it('reports nothing when the file is empty and this device has no copy', async () => {
    const { file } = fakeFile()
    const repo = createFileRepository({ file, shadow: createMemoryRepository() })
    expect((await repo.load())._unsafeUnwrap()).toBeNull()
  })

  it('keeps the work on this device when the file cannot be written', async () => {
    const gb = buildElementaryGradebook()
    const shadow = createMemoryRepository()
    const { file, state } = fakeFile()
    state.failWith = Object.assign(new Error('nope'), { name: 'NotAllowedError' })

    const saved = await createFileRepository({ file, shadow }).save(gb)
    expect(saved._unsafeUnwrapErr().kind).toBe('writeFailed')
    expect(saved._unsafeUnwrapErr().message).toContain('does not have permission to write')
    expect(shadow.current()).toEqual(gb)
  })

  it('names the reason a write failed', async () => {
    const cases: [string, string][] = [
      ['NotFoundError', 'not where it was'],
      ['NoModificationAllowedError', 'has your gradebook file open'],
      ['QuotaExceededError', 'No room left'],
    ]
    for (const [name, expected] of cases) {
      const { file, state } = fakeFile()
      state.failWith = Object.assign(new Error('x'), { name })
      const saved = await createFileRepository({
        file,
        shadow: createMemoryRepository(),
      }).save(buildElementaryGradebook())
      expect(saved._unsafeUnwrapErr().message).toContain(expected)
    }
  })

  it('refuses a damaged file without writing over it', async () => {
    const gb = buildElementaryGradebook()
    const { file, state } = fakeFile('{ this is not a gradebook')
    const repo = createFileRepository({ file, shadow: createMemoryRepository(gb) })

    expect((await repo.load())._unsafeUnwrapErr().kind).toBe('invalid')
    expect(state.writes).toHaveLength(0)
    expect(state.text).toBe('{ this is not a gradebook')
  })

  it('reports a conflict without choosing a side', async () => {
    const inFile = buildElementaryGradebook()
    const onDevice = structuredClone(inFile)
    onDevice.schoolYear = '2027-28'
    const { file, state } = fakeFile(serializeGradebook(inFile))
    const repo = createFileRepository({ file, shadow: createMemoryRepository(onDevice) })

    const failed = (await repo.load())._unsafeUnwrapErr()
    expect(failed.kind).toBe('conflict')
    // Neither copy has been touched.
    expect(state.writes).toHaveLength(0)
    expect(state.text).toBe(serializeGradebook(inFile))
  })

  describe('when it can remember what the two last agreed on', () => {
    it('opens the file when only the file has changed', async () => {
      // A teacher who worked on another computer and came back to this one. Without a
      // record of the agreement this stopped them, which is the case that made the
      // advice to keep a gradebook in a synced folder a trap.
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore()
      const shadow = createMemoryRepository(agreed)
      const { file } = fakeFile(serializeGradebook(agreed))
      await createFileRepository({ file, shadow, base }).load()

      const changedElsewhere = withStudentNamed('Ana', 'Ruiz')
      const { file: moved } = fakeFile(serializeGradebook(changedElsewhere))
      const opened = await createFileRepository({ file: moved, shadow, base }).load()

      expect(opened._unsafeUnwrap()).toEqual(changedElsewhere)
      // Brought up to date here too, so leaving and coming back does not ask again.
      expect((await shadow.load())._unsafeUnwrap()).toEqual(changedElsewhere)
    })

    it('keeps this computer when only this computer has changed', async () => {
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore()
      const shadow = createMemoryRepository(agreed)
      const { file, state } = fakeFile(serializeGradebook(agreed))
      const repo = createFileRepository({ file, shadow, base })
      await repo.load()

      const changedHere = withStudentNamed('Ana', 'Ruiz')
      await shadow.save(changedHere)
      const opened = await repo.load()

      expect(opened._unsafeUnwrap()).toEqual(changedHere)
      // Loading settles nothing on its own; the file is behind until the next save.
      expect(state.writes).toHaveLength(0)
      // And what the two last agreed on stays exactly where it was. Recording this
      // computer's document as the agreement would be a claim that the file holds it, and
      // the next open would then read the file as merely behind, take it up, and carry
      // this afternoon away -- which is the same reasoning save() and a merge both follow.
      expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(agreed))
    })

    it('still refuses to choose when both have changed', async () => {
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore()
      const shadow = createMemoryRepository(agreed)
      const { file } = fakeFile(serializeGradebook(agreed))
      await createFileRepository({ file, shadow, base }).load()

      await shadow.save(withStudentNamed('Ana', 'Ruiz'))
      const { file: alsoMoved } = fakeFile(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
      const failed = (
        await createFileRepository({ file: alsoMoved, shadow, base }).load()
      )._unsafeUnwrapErr()

      expect(failed.kind).toBe('conflict')
    })

    it('records nothing when the file could not be written', async () => {
      // A failed save leaves the file behind. Calling that an agreement would make the
      // next open adopt the older copy and throw away the work that did not reach it.
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore()
      const shadow = createMemoryRepository(agreed)
      const { file, state } = fakeFile(serializeGradebook(agreed))
      const repo = createFileRepository({ file, shadow, base })
      await repo.load()

      state.failWith = new Error('disk full')
      expect((await repo.save(withStudentNamed('Ana', 'Ruiz'))).isErr()).toBe(true)
      expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(agreed))
    })

    // What happens when the app updates between one open and the next.
    //
    // The record is written by whichever build was running at the time, so it carries that
    // build's schema version, while the two copies it is compared against have just been
    // read through the migrations and carry this one's. Compared as stored, it matches
    // neither, and a teacher who has changed nothing since is told both copies have moved
    // on -- the one question in the app whose wrong answer costs an afternoon.
    //
    // Built from SCHEMA_VERSION rather than from a literal so that the next bump cannot
    // turn these into tests of nothing: a case about an older version has to actually
    // hold an older version. The step below the current one is the identity migration, so
    // the same document at the previous version is the same document.
    const asAgreedByTheBuildBefore = (gb: Gradebook): string =>
      canonicalJson(gb).replace(
        `"schemaVersion":${SCHEMA_VERSION}`,
        `"schemaVersion":${SCHEMA_VERSION - 1}`,
      )

    // Asserted on what the comparison decided, not on the document that came back.
    //
    // Both of these pass on the document alone whether the agreement is read through the
    // migrations or not, because the merge underneath recovers the same answer the long
    // way round -- which is exactly the shape of test that reports a fixed bug while the
    // bug is still there. What is being tested is that one side moving is recognized as
    // one side moving.
    it('sees only the file moving as only the file moving, after an update', async () => {
      const agreed = buildElementaryGradebook()
      const stale = asAgreedByTheBuildBefore(agreed)
      expect(stale).not.toBe(canonicalJson(agreed))

      const base = createMemoryBaseDocumentStore(stale)
      const shadow = createMemoryRepository(agreed)
      const changedElsewhere = withStudentNamed('Ana', 'Ruiz')
      const { file } = fakeFile(serializeGradebook(changedElsewhere))

      const found = await createFileRepository({ file, shadow, base }).whatIsThere?.()

      expect(found?._unsafeUnwrap().holds.kind).toBe('newerThere')
    })

    it('sees only this computer moving as only this computer moving, after an update', async () => {
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore(asAgreedByTheBuildBefore(agreed))
      const changedHere = withStudentNamed('Ana', 'Ruiz')
      const shadow = createMemoryRepository(changedHere)
      const { file } = fakeFile(serializeGradebook(agreed))

      const found = await createFileRepository({ file, shadow, base }).whatIsThere?.()

      expect(found?._unsafeUnwrap().holds.kind).toBe('newerHere')
    })

    it('treats an agreement that will not read at all as one that is not there', async () => {
      const base = createMemoryBaseDocumentStore('{')
      const shadow = createMemoryRepository(withStudentNamed('Ana', 'Ruiz'))
      const { file } = fakeFile(serializeGradebook(withStudentNamed('Sam', 'Okafor')))

      const failed = (await createFileRepository({ file, shadow, base }).load())._unsafeUnwrapErr()

      expect(failed.kind).toBe('conflict')
    })

    it('records nothing while it is only working out what the file holds', async () => {
      // Deciding touches nothing, which is what lets an answer that arrives at a bad
      // moment be dropped. Normalizing the agreement to compare it must not become a
      // write, least of all in the three cases that deliberately record no agreement.
      const agreed = buildElementaryGradebook()
      const stale = asAgreedByTheBuildBefore(agreed)
      const base = createMemoryBaseDocumentStore(stale)
      const shadow = createMemoryRepository(withStudentNamed('Ana', 'Ruiz'))
      const { file } = fakeFile(serializeGradebook(agreed))

      await createFileRepository({ file, shadow, base }).whatIsThere?.()

      expect((await base.read())._unsafeUnwrap()).toBe(stale)
    })

    it('forgets the agreement when the copy on this device is forgotten', async () => {
      const agreed = buildElementaryGradebook()
      const base = createMemoryBaseDocumentStore()
      const { file } = fakeFile(serializeGradebook(agreed))
      const repo = createFileRepository({ file, shadow: createMemoryRepository(agreed), base })
      await repo.load()
      expect((await base.read())._unsafeUnwrap()).toBeDefined()

      await repo.clear()
      expect((await base.read())._unsafeUnwrap()).toBeUndefined()
    })
  })

  it('says when each copy was last changed, but only if they differ', async () => {
    const inFile = buildElementaryGradebook()
    const onDevice = structuredClone(inFile)
    onDevice.schoolYear = '2027-28'
    onDevice.meta.updatedAt = '2026-11-02T09:15:00.000Z' as typeof onDevice.meta.updatedAt
    const { file } = fakeFile(serializeGradebook(inFile))

    const failed = (
      await createFileRepository({ file, shadow: createMemoryRepository(onDevice) }).load()
    )._unsafeUnwrapErr()
    expect(failed.details).toHaveLength(2)
    expect(failed.details[0]).toContain(file.name)
    expect(failed.details[1]).toContain('2026-11-02')
  })

  it('does not print the same instant twice as if it were evidence', async () => {
    // Two copies that differ can carry the same stamp: undo moves it backwards and
    // marking a backup changes bytes without moving it. Printing it twice would read
    // as a fault in the app rather than a difference between two gradebooks.
    const inFile = buildElementaryGradebook()
    const onDevice = structuredClone(inFile)
    onDevice.schoolYear = '2027-28'
    const { file } = fakeFile(serializeGradebook(inFile))

    const failed = (
      await createFileRepository({ file, shadow: createMemoryRepository(onDevice) }).load()
    )._unsafeUnwrapErr()
    expect(failed.kind).toBe('conflict')
    expect(failed.details).toEqual([])
  })

  it('round-trips an accented name and an emoji', async () => {
    // Guards against measuring a file in bytes when it is written in characters.
    const gb = withStudentNamed('Zoé', 'Ngô 🎒')
    const { file } = fakeFile()
    const repo = createFileRepository({ file, shadow: createMemoryRepository() })

    await repo.save(gb)
    expect((await repo.load())._unsafeUnwrap()).toEqual(gb)
  })

  it('forgets the copy on this device without deleting the file', async () => {
    const gb = buildElementaryGradebook()
    const shadow = createMemoryRepository(gb)
    const { file, state } = fakeFile(serializeGradebook(gb))

    expect((await createFileRepository({ file, shadow }).clear()).isOk()).toBe(true)
    expect(shadow.current()).toBeNull()
    expect(state.text).toBe(serializeGradebook(gb))
  })

  it('does not call a difference in key order a conflict', async () => {
    // Reading a document orders its keys the way the schema declares them; a document
    // held in memory keeps the order it was built in. That is not a change a teacher
    // made, and calling it one would refuse to open a gradebook that is fine.
    const gb = buildElementaryGradebook()
    const reordered = Object.fromEntries(Object.entries(gb).reverse()) as Gradebook
    const { file } = fakeFile(serializeGradebook(gb))
    const repo = createFileRepository({ file, shadow: createMemoryRepository(reordered) })

    expect((await repo.load())._unsafeUnwrap()).toEqual(gb)
  })
})

// The app asks every minute or so whether a copy has moved on, and has to be free to
// change its mind about a badly timed answer. It only is if finding out wrote nothing.
describe('finding out what a file holds, without taking it up', () => {
  it('writes nothing to the copy here and records no agreement', async () => {
    // Before the split, both of those were written while the comparison was still
    // running, so a caller that decided not to apply the answer had already moved the
    // agreement -- and the next open would then adopt the wrong side.
    const theirs = withStudentNamed('Sam', 'Okafor')
    const ours = buildElementaryGradebook()
    const { file, state } = fakeFile(serializeGradebook(theirs))
    const shadow = createMemoryRepository(ours)
    const base = createMemoryBaseDocumentStore(canonicalJson(ours))
    const repo = createFileRepository({ file, shadow, base })

    const found = (await repo.whatIsThere?.())?._unsafeUnwrap()

    expect(found?.holds.kind).toBe('newerThere')
    // Nothing moved: not the file, not the copy here, not what the two agreed on.
    expect(state.writes).toEqual([])
    expect((await shadow.load())._unsafeUnwrap()).toEqual(ours)
    expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(ours))
  })

  it('does all of it only when the answer is taken up', async () => {
    const theirs = withStudentNamed('Sam', 'Okafor')
    const ours = buildElementaryGradebook()
    const { file } = fakeFile(serializeGradebook(theirs))
    const shadow = createMemoryRepository(ours)
    const base = createMemoryBaseDocumentStore(canonicalJson(ours))
    const repo = createFileRepository({ file, shadow, base })

    const found = (await repo.whatIsThere?.())?._unsafeUnwrap()
    const taken = await found?.take()

    expect(taken?._unsafeUnwrap()).toEqual(theirs)
    expect((await shadow.load())._unsafeUnwrap()).toEqual(theirs)
    expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(theirs))
  })

  it('tells apart every case load does, without acting on any of them', async () => {
    const ours = buildElementaryGradebook()

    // Nothing anywhere.
    const empty = createFileRepository({ file: fakeFile().file, shadow: createMemoryRepository() })
    expect((await empty.whatIsThere?.())?._unsafeUnwrap().holds.kind).toBe('nothing')

    // Only this computer has one, so the file is waiting to be seeded from it.
    const seedable = fakeFile('')
    const onlyHere = createFileRepository({
      file: seedable.file,
      shadow: createMemoryRepository(ours),
    })
    expect((await onlyHere.whatIsThere?.())?._unsafeUnwrap().holds.kind).toBe('onlyHere')
    expect(seedable.state.writes).toEqual([])

    // The two already agree.
    const agreeing = createFileRepository({
      file: fakeFile(serializeGradebook(ours)).file,
      shadow: createMemoryRepository(ours),
    })
    expect((await agreeing.whatIsThere?.())?._unsafeUnwrap().holds.kind).toBe('theSame')

    // Written here and not there, so the file is simply behind.
    const behind = createFileRepository({
      file: fakeFile(serializeGradebook(ours)).file,
      shadow: createMemoryRepository(withStudentNamed('Ana', 'Ruiz')),
      base: createMemoryBaseDocumentStore(canonicalJson(ours)),
    })
    expect((await behind.whatIsThere?.())?._unsafeUnwrap().holds.kind).toBe('newerHere')
  })

  it('asks about what is left when two copies have both moved on, having written nothing', async () => {
    // The same child renamed on both computers, which is the one thing here that cannot be
    // worked out. Reported as the difference it is rather than as a failure: this used to
    // be the whole-document choice, so everything else the two copies added up to was
    // thrown away over one name.
    const agreed = buildElementaryGradebook()
    const { file, state } = fakeFile(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    const shadow = createMemoryRepository(withStudentNamed('Ana', 'Ruiz'))
    const repo = createFileRepository({
      file,
      shadow,
      base: createMemoryBaseDocumentStore(canonicalJson(agreed)),
    })

    const found = await repo.whatIsThere?.()

    const holds = found?._unsafeUnwrap().holds
    expect(holds?.kind).toBe('needsTheTeacher')
    expect(holds?.kind === 'needsTheTeacher' && holds.differences.questions).toHaveLength(1)
    // The copy from the place comes back with them, so a question about a mark can say
    // what the two marks are.
    expect(holds?.kind === 'needsTheTeacher' && holds.differences.asItIsThere).toEqual(
      withStudentNamed('Sam', 'Okafor'),
    )
    // And it still says for itself why the copy is stuck, in the words the choice between
    // the two copies is offered with, because both of those are still true.
    expect(holds?.kind === 'needsTheTeacher' && holds.problem.kind).toBe('conflict')
    expect(state.writes).toEqual([])
  })

  it('carries nothing out while a difference is still to be answered', async () => {
    // Applying the part that was settled would move this computer's copy to a document
    // neither place holds, with the differences still unanswered. Nothing is half-done,
    // which is what lets an answer be a fresh comparison rather than a patch.
    const agreed = buildElementaryGradebook()
    const { file, state } = fakeFile(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    const shadow = createMemoryRepository(withStudentNamed('Ana', 'Ruiz'))
    const base = createMemoryBaseDocumentStore(canonicalJson(agreed))
    const repo = createFileRepository({ file, shadow, base })

    const found = await repo.whatIsThere?.()
    const taken = await found?._unsafeUnwrap().take()

    expect(taken?._unsafeUnwrapErr().kind).toBe('conflict')
    expect(state.writes).toEqual([])
    expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(agreed))
    expect((await shadow.load())._unsafeUnwrap()).toEqual(withStudentNamed('Ana', 'Ruiz'))
  })

  it('settles it when the answer arrives, and writes only then', async () => {
    // The answer comes back in and the comparison runs again, against the two copies as
    // they are now. Nothing was kept from the first run except the answer itself.
    const agreed = buildElementaryGradebook()
    const { file } = fakeFile(serializeGradebook(withStudentNamed('Sam', 'Okafor')))
    const shadow = createMemoryRepository(withStudentNamed('Ana', 'Ruiz'))
    const base = createMemoryBaseDocumentStore(canonicalJson(agreed))
    const repo = createFileRepository({ file, shadow, base })

    const asked = await repo.whatIsThere?.()
    const holds = asked?._unsafeUnwrap().holds
    if (holds?.kind !== 'needsTheTeacher') throw new Error('expected a question')
    const key = holds.differences.questions[0]?.key
    if (key === undefined) throw new Error('expected a question')

    const answered = await repo.whatIsThere?.(new Map([[key, 'there']]))
    const settled = answered?._unsafeUnwrap().holds
    expect(settled?.kind).toBe('broughtTogether')
    const taken = await answered?._unsafeUnwrap().take()
    expect(taken?._unsafeUnwrap()).toEqual(withStudentNamed('Sam', 'Okafor'))
  })

  it('refuses two different gradebooks, having written nothing', async () => {
    const other = structuredClone(buildElementaryGradebook())
    other.meta = { ...other.meta, documentId: 'a-different-year' as typeof other.meta.documentId }
    const { file, state } = fakeFile(serializeGradebook(other))
    const repo = createFileRepository({
      file,
      shadow: createMemoryRepository(buildElementaryGradebook()),
    })

    const found = await repo.whatIsThere?.()

    expect(found?._unsafeUnwrapErr().kind).toBe('differentGradebook')
    expect(state.writes).toEqual([])
  })
})

// Two copies that have both moved on used to be the end of the road: a question, and
// whichever copy the teacher did not choose left to be dug out of an earlier copy by hand.
// Most of the time the two are not in dispute at all.
describe('two copies that have both moved on', () => {
  function withTwoStudentsRenamed(firstName: string, which: 0 | 1): Gradebook {
    const gb = structuredClone(buildElementaryGradebook())
    const student = Object.values(gb.students)[which]
    if (student === undefined) throw new Error('fixture changed')
    student.firstName = firstName
    return gb
  }

  it('brings them together when the two changes do not collide', async () => {
    const agreed = buildElementaryGradebook()
    const ours = withTwoStudentsRenamed('Ada', 0)
    const theirs = withTwoStudentsRenamed('Bo', 1)
    const { file, state } = fakeFile(serializeGradebook(theirs))
    const shadow = createMemoryRepository(ours)
    const base = createMemoryBaseDocumentStore(canonicalJson(agreed))
    const repo = createFileRepository({ file, shadow, base })

    const found = (await repo.whatIsThere?.())?._unsafeUnwrap()

    expect(found?.holds.kind).toBe('broughtTogether')
    // Still nothing written by finding out.
    expect(state.writes).toEqual([])
  })

  it('holds both changes, and leaves the place to the next write', async () => {
    const agreed = buildElementaryGradebook()
    const ours = withTwoStudentsRenamed('Ada', 0)
    const theirs = withTwoStudentsRenamed('Bo', 1)
    const { file, state } = fakeFile(serializeGradebook(theirs))
    const shadow = createMemoryRepository(ours)
    const base = createMemoryBaseDocumentStore(canonicalJson(agreed))
    const repo = createFileRepository({ file, shadow, base })

    const found = (await repo.whatIsThere?.())?._unsafeUnwrap()
    const taken = (await found?.take())?._unsafeUnwrap()

    if (taken === null || taken === undefined) throw new Error('expected a merged gradebook')
    expect(Object.values(taken.students).map((s) => s.firstName)).toEqual(
      expect.arrayContaining(['Ada', 'Bo']),
    )
    // The copy on this computer holds the merged document...
    expect((await shadow.load())._unsafeUnwrap()).toEqual(taken)
    // ...the file does not yet, and nothing here wrote it: the next save does that.
    expect(state.writes).toEqual([])
    // ...and the two are not recorded as agreeing on anything, because they do not yet.
    // Recording it here would have the next open read the file as merely behind and carry
    // the other computer's work away with it.
    expect((await base.read())._unsafeUnwrap()).toBe(canonicalJson(agreed))
  })

  it('still asks when the two really do disagree', async () => {
    const agreed = buildElementaryGradebook()
    const ours = withTwoStudentsRenamed('Ada', 0)
    const theirs = withTwoStudentsRenamed('Bo', 0)
    const { file } = fakeFile(serializeGradebook(theirs))
    const repo = createFileRepository({
      file,
      shadow: createMemoryRepository(ours),
      base: createMemoryBaseDocumentStore(canonicalJson(agreed)),
    })

    const found = await repo.load()

    expect(found.isErr() && found.error.kind).toBe('conflict')
  })

  it('asks, as it always did, when there is no record of them ever agreeing', async () => {
    // Without an ancestor there is no telling an addition from a removal, so there is
    // nothing to bring together and guessing is how an afternoon goes missing.
    const ours = withTwoStudentsRenamed('Ada', 0)
    const theirs = withTwoStudentsRenamed('Bo', 1)
    const { file } = fakeFile(serializeGradebook(theirs))
    const repo = createFileRepository({ file, shadow: createMemoryRepository(ours) })

    const found = await repo.load()

    expect(found.isErr() && found.error.kind).toBe('conflict')
  })
})
