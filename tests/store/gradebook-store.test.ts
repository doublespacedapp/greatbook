import { ResultAsync } from 'neverthrow'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore } from '@/store'

const t0 = instant('2026-10-16T12:00:00.000Z')
let tick = 0
const clock = () => instant(new Date(Date.parse(t0) + tick++ * 1000).toISOString())

function readyStore(gradebook = buildElementaryGradebook()) {
  const repository = createMemoryRepository(gradebook)
  const store = createGradebookStore({ repository, clock })
  store.getState().replace(gradebook)
  return { store, repository }
}

const firstSection = (store: ReturnType<typeof readyStore>['store']) => {
  const gb = store.getState().gradebook
  const section = gb === null ? undefined : Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('no section')
  return section
}

describe('gradebook store', () => {
  it('loads from the repository', async () => {
    const repository = createMemoryRepository(buildElementaryGradebook())
    const store = createGradebookStore({ repository, clock })
    expect(store.getState().loadStatus.kind).toBe('idle')
    await store.getState().load()
    expect(store.getState().loadStatus.kind).toBe('ready')
    expect(store.getState().gradebook?.schoolYear).toBe('2026-27')
    expect(store.getState().saveStatus.kind).toBe('saved')
  })

  it('loads null when nothing was saved', async () => {
    const store = createGradebookStore({ repository: createMemoryRepository(), clock })
    await store.getState().load()
    expect(store.getState().gradebook).toBeNull()
    expect(store.getState().loadStatus.kind).toBe('ready')
  })

  it('creates a new gradebook with defaults and marks it dirty', () => {
    const store = createGradebookStore({ repository: createMemoryRepository(), clock })
    store.getState().createNew({ startYear: 2026, teachingShape: 'manyClassesOneSubject' })
    const gb = store.getState().gradebook
    expect(gb?.teachingShape).toBe('manyClassesOneSubject')
    // Grading periods belong to a class now, and a brand new gradebook has none.
    expect(Object.keys(gb?.terms ?? {})).toHaveLength(0)
    expect(store.getState().saveStatus.kind).toBe('dirty')
  })

  it('commits a mutation as one undo step and restores the exact previous snapshot', () => {
    const { store } = readyStore()
    const before = store.getState().gradebook
    if (before === null) throw new Error('no gradebook')
    const section = firstSection(store)

    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'New', lastName: 'Kid' }], at)
    })
    const after = store.getState().gradebook
    expect(after).not.toBe(before)
    expect(Object.keys(after?.students ?? {})).toHaveLength(43)
    expect(store.getState().canUndo()).toBe(true)
    expect(store.getState().saveStatus.kind).toBe('dirty')

    store.getState().undo()
    expect(store.getState().gradebook).toBe(before)
    expect(store.getState().canRedo()).toBe(true)

    store.getState().redo()
    expect(store.getState().gradebook).toBe(after)
    expect(store.getState().canRedo()).toBe(false)
  })

  // Naming is not an edit, and must not be undoable.
  //
  // Naming the gradebook renames the file in every place a copy is kept, and undo cannot
  // reach those. An undoable rename would put the old name back on the document while the
  // files kept the name they were given -- which is the exact divergence naming exists to
  // prevent.
  describe('naming the gradebook', () => {
    it('names it without adding an undo step', () => {
      const { store } = readyStore()

      store.getState().rename('Room 14')

      expect(store.getState().gradebook?.meta.name).toBe('Room 14')
      expect(store.getState().canUndo()).toBe(false)
      expect(store.getState().saveStatus.kind).toBe('dirty')
    })

    it('trims what the teacher typed', () => {
      const { store } = readyStore()

      store.getState().rename('  Room 14  ')

      expect(store.getState().gradebook?.meta.name).toBe('Room 14')
    })

    // Emptying the box is not a way to unname a gradebook. What an unnamed one falls back
    // to is made from the school year, and that is not the teacher's to set.
    it('leaves the name alone when the box is emptied', () => {
      const { store } = readyStore()
      store.getState().rename('Room 14')

      store.getState().rename('   ')

      expect(store.getState().gradebook?.meta.name).toBe('Room 14')
    })

    it('stays valid once named', () => {
      const { store } = readyStore()

      store.getState().rename('Room 14')

      expect(parseGradebook(store.getState().gradebook).isOk()).toBe(true)
    })
  })

  it('does not record a step when a mutation changes nothing', () => {
    const { store } = readyStore()
    store.getState().commit(() => undefined)
    expect(store.getState().canUndo()).toBe(false)
  })

  it('counts a backup noted since as no change, and an edit as one', () => {
    const { store } = readyStore()
    const before = store.getState().gradebook
    store.getState().markBackedUp()
    store.getState().markBackedUp()
    expect(store.getState().gradebook).not.toBe(before)
    expect(store.getState().unchangedSince(before)).toBe(true)

    const section = firstSection(store)
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'New', lastName: 'Kid' }], at)
    })
    expect(store.getState().unchangedSince(before)).toBe(false)
    // Noted on top of an edit still is the edit.
    store.getState().markBackedUp()
    expect(store.getState().unchangedSince(before)).toBe(false)
  })

  it('every mutation leaves a valid gradebook', () => {
    const { store } = readyStore()
    const section = firstSection(store)
    store.getState().commit((gb, at) => {
      const [id] = actions.addStudents(gb, section.id, [{ firstName: 'Solo', lastName: '' }], at)
      if (id !== undefined) actions.updateStudent(gb, id, { notes: 'joined late' }, at)
    })
    const gb = store.getState().gradebook
    expect(parseGradebook(gb).isOk()).toBe(true)
  })

  it('flushes to the repository and reports saved', async () => {
    const { store, repository } = readyStore()
    const section = firstSection(store)
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'Saved', lastName: 'Later' }], at)
    })
    await store.getState().flush()
    expect(store.getState().saveStatus.kind).toBe('saved')
    expect(Object.keys(repository.current()?.students ?? {})).toHaveLength(43)
  })

  it('carries out an edit that landed while it was saving', async () => {
    // It used to come back with the store still dirty, and the edit left for the next
    // autosave. That is the weaker promise that cost a mark: bringing two copies together
    // awaits this and then compares the copy on this computer against the place, so a
    // flush that returns with something still unsaved leaves the comparison reading a copy
    // that predates the last keystroke -- which looks like only the other computer having
    // moved on, and takes its copy up over the top.
    const { store } = readyStore()
    const section = firstSection(store)
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'A', lastName: 'B' }], at)
    })
    const flushing = store.getState().flush()
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'C', lastName: 'D' }], at)
    })
    await flushing

    expect(store.getState().saveStatus.kind).toBe('saved')
  })

  it('waits for a save already in flight rather than walking away', async () => {
    // The sequence the whole fix is about. Autosave is half a second behind a keystroke,
    // so when the beat asks whether a copy has moved on there is usually a save in flight
    // -- and the mark typed since is not in it. Walking away left that mark out of the
    // copy the comparison then read.
    const { store, repository } = readyStore()
    const section = firstSection(store)
    let letTheSaveFinish = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letTheSaveFinish = resolve
    })
    const realSave = repository.save.bind(repository)
    let first = true
    repository.save = (gb) => {
      if (!first) return realSave(gb)
      first = false
      return ResultAsync.fromSafePromise(held).andThen(() => realSave(gb))
    }

    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'A', lastName: 'B' }], at)
    })
    const autosaving = store.getState().flush()

    // A mark typed while that save is still going.
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'C', lastName: 'D' }], at)
    })
    const theBeatAsking = store.getState().flush()
    letTheSaveFinish()

    // Awaited on its own, and asserted the moment it comes back: what this promises is
    // that by the time it returns, the copy on this computer holds what is on the screen.
    // Waiting for the other caller as well would hide the whole fault, because whichever
    // caller is still going will pick the work up -- the one that walked away early has
    // already told the beat it was safe to compare.
    await theBeatAsking

    const saved = (await repository.load())._unsafeUnwrap()
    expect(Object.values(saved?.students ?? {}).map((s) => s.firstName)).toEqual(
      expect.arrayContaining(['A', 'C']),
    )
    await autosaving
  })

  it('gives up rather than following a teacher who keeps typing', async () => {
    // Bounded on purpose. A flush that looped until it settled would keep its caller here
    // for as long as somebody was entering marks.
    const { store, repository } = readyStore()
    const section = firstSection(store)
    let saves = 0
    const realSave = repository.save.bind(repository)
    repository.save = (gb) => {
      saves += 1
      store.getState().commit((draft, at) => {
        actions.addStudents(
          draft,
          section.id,
          [{ firstName: `N${String(saves)}`, lastName: 'X' }],
          at,
        )
      })
      return realSave(gb)
    }
    store.getState().commit((gb, at) => {
      actions.addStudents(gb, section.id, [{ firstName: 'A', lastName: 'B' }], at)
    })

    const saved = await store.getState().flush()

    expect(saved.isErr()).toBe(true)
    expect(saves).toBe(3)
    expect(store.getState().saveStatus.kind).toBe('dirty')
  })
})

describe('opening when what the gradebook is kept in throws', () => {
  it('says the gradebook could not be opened rather than staying on opening', async () => {
    const repository = createMemoryRepository()
    const store = createGradebookStore({
      repository: {
        ...repository,
        load: () =>
          ResultAsync.fromSafePromise(Promise.reject<null>(new Error('the database is shut'))),
      },
    })

    await store.getState().load()

    const status = store.getState().loadStatus
    expect(status.kind).toBe('error')
    expect(status.kind === 'error' && status.error.message).toBe('the database is shut')
  })
})
