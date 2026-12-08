import { describe, expect, it, vi } from 'vitest'

import { storage } from '@/copy'
import {
  PersistenceError,
  browserCanRename,
  browserFileName,
  renameBrowserFile,
  writableFileFor,
} from '@/persistence'

// Renaming a gradebook file from inside a browser.
//
// None of this was covered, and all three of its answers were the same answer. A browser
// that will not rename a file it was handed and a name that is already taken both came
// back as nothing, the caller threw that nothing away, and the result was a Rename button
// that quietly did nothing while the copy in Google Drive took the new name. The two
// copies then sat under different names with the app showing neither difference.
//
// jsdom has no file handles and no move(), so the handle is a plain object shaped like
// one. That is the whole of what this module is allowed to assume about a handle anyway.

type Movable = { name: string; move?: (name: string) => Promise<void> }

const handleWithout = (name = 'Gradebook 2026-27.greatbook.json') =>
  ({ name }) as unknown as FileSystemFileHandle

const handleThatMoves = (name = 'Gradebook 2026-27.greatbook.json') => {
  const held: Movable = {
    name,
    move: (to: string) => {
      // A real handle renames the file and keeps pointing at it. Whether it also updates
      // its own name is deliberately not simulated: nothing in the app may depend on it.
      held.name = to
      return Promise.resolve()
    },
  }
  return held as unknown as FileSystemFileHandle
}

// A DOMException as the browser raises it: what it is called is the whole of what can be
// acted on, and the message is written for whoever wrote the browser.
const named = (errorName: string, message = 'the browser said no'): Error => {
  const problem = new Error(message)
  problem.name = errorName
  return problem
}

// What a browser says when this page is not allowed to write to the file yet, which is the
// ordinary state of a tab that has just been opened. A permission, not a missing feature.
const notAllowed = () =>
  named(
    'NotAllowedError',
    "Failed to execute 'move' on 'FileSystemFileHandle': The request is not allowed by the user agent or the platform in the current context.",
  )

const handleThatRefuses = (problem: Error) =>
  ({
    name: 'Gradebook 2026-27.greatbook.json',
    move: () => Promise.reject(problem),
  }) as unknown as FileSystemFileHandle

describe('whether this browser will rename a file it was given', () => {
  // The answer the interface reads to decide whether to offer the button at all. Asked of
  // the handle, because that is where the difference lives: every build of the app defines
  // a rename, and only some browsers have anything behind it.
  it('says no when the handle has no move', () => {
    expect(browserCanRename(handleWithout())).toBe(false)
  })

  it('says yes when it does', () => {
    expect(browserCanRename(handleThatMoves())).toBe(true)
  })
})

describe('renaming a gradebook file', () => {
  it('renames it and says what it ended up being called', async () => {
    const handle = handleThatMoves()

    const said = await renameBrowserFile(handle, 'Room 14')

    expect(said).toEqual({ kind: 'renamed', ref: handle, name: 'Room 14.greatbook.json' })
  })

  it('puts the extension back on, so the teacher never types it', async () => {
    const said = await renameBrowserFile(handleThatMoves(), 'Room 14')

    expect(said.kind === 'renamed' && said.name).toBe('Room 14.greatbook.json')
  })

  it('leaves a name that already has the extension alone', async () => {
    const said = await renameBrowserFile(handleThatMoves(), 'Room 14.greatbook.json')

    expect(said.kind === 'renamed' && said.name).toBe('Room 14.greatbook.json')
  })

  // The branch that had no test and caused the trouble. Said apart from a refusal, because
  // this one will never work and the interface should say so before the button is pressed.
  it('says it is not supported when the browser has no move', async () => {
    const said = await renameBrowserFile(handleWithout(), 'Room 14')

    expect(said).toEqual({ kind: 'unsupported' })
  })

  // NotAllowedError is a permission, not a missing feature, and reading it as the second
  // was a real mistake on the way here.
  //
  // A browser tab loses its permission to the teacher's file every time it is closed, so
  // the first rename after opening the app fails with exactly this. Treating it as "this
  // browser will not rename" would condemn a file that renames perfectly well the moment
  // permission is given back -- and would send the teacher off to make a new file for no
  // reason at all.
  it('asks for permission and renames, rather than giving up', async () => {
    let allowed = false
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      move: () => (allowed ? Promise.resolve() : Promise.reject(notAllowed())),
      requestPermission: () => {
        allowed = true
        return Promise.resolve('granted')
      },
    } as unknown as FileSystemFileHandle

    const said = await renameBrowserFile(handle, 'Room 14')

    expect(said).toEqual({ kind: 'renamed', ref: handle, name: 'Room 14.greatbook.json' })
  })

  it('does not condemn the file when permission is refused', async () => {
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      move: () => Promise.reject(notAllowed()),
      requestPermission: () => Promise.resolve('denied'),
    } as unknown as FileSystemFileHandle

    const said = await renameBrowserFile(handle, 'Room 14')

    expect(said.kind).toBe('refused')
    // Still offered, because there is nothing wrong with the file or the browser.
    expect(browserCanRename(handle)).toBe(true)
  })

  it('stops claiming that file can be renamed once the browser says it cannot', async () => {
    const handle = handleThatRefuses(named('NotSupportedError'))
    expect(browserCanRename(handle)).toBe(true)

    await renameBrowserFile(handle, 'Room 14')

    expect(browserCanRename(handle)).toBe(false)
  })

  it('says a name the folder will not take is about the name', async () => {
    const said = await renameBrowserFile(handleThatRefuses(named('TypeMismatchError')), 'Room 14')

    expect(said).toEqual({ kind: 'refused', why: storage.file.nameNotAllowed })
  })

  it('says a file something else has open is about the file', async () => {
    const said = await renameBrowserFile(
      handleThatRefuses(named('NoModificationAllowedError')),
      'Room 14',
    )

    expect(said).toEqual({ kind: 'refused', why: storage.file.heldOpen })
  })

  // The platform's own sentence never reaches a teacher. Chrome's is "Failed to execute
  // 'move' on 'FileSystemFileHandle': The request is not allowed by the user agent or the
  // platform in the current context", which is written for whoever wrote the browser.
  it('never passes the browser’s own words on to a teacher', async () => {
    const chromeSays = new Error(
      "Failed to execute 'move' on 'FileSystemFileHandle': The request is not allowed by the user agent or the platform in the current context.",
    )
    chromeSays.name = 'NotSupportedError'

    const said = await renameBrowserFile(handleThatRefuses(chromeSays), 'Room 14')

    expect(JSON.stringify(said)).not.toContain('FileSystemFileHandle')
    expect(JSON.stringify(said)).not.toContain('user agent')
  })

  it('still says something when the browser refuses without a reason', async () => {
    const said = await renameBrowserFile(handleThatRefuses(new Error('')), 'Room 14')

    expect(said).toEqual({ kind: 'refused', why: storage.file.renameFailed })
  })
})

describe('what the app calls a file it has renamed', () => {
  // Recorded rather than read back off the handle.
  //
  // The spec says move() updates the handle's name in place, and nothing here relies on
  // it: a name that silently went stale would show a teacher the name their file used to
  // have while the copy in Drive showed the new one, which is the exact confusion this
  // work exists to remove.
  it('is the name it asked for, even when the handle does not update its own', async () => {
    const stubborn = {
      name: 'Gradebook 2026-27.greatbook.json',
      // A handle that renames the file and refuses to admit it.
      move: () => Promise.resolve(),
    } as unknown as FileSystemFileHandle

    await renameBrowserFile(stubborn, 'Room 14')

    expect(browserFileName(stubborn)).toBe('Room 14.greatbook.json')
  })

  it('falls back to the handle for a file that has never been renamed', () => {
    expect(browserFileName(handleWithout('Room 14.greatbook.json'))).toBe('Room 14.greatbook.json')
  })

  it('is not changed by a rename that did not happen', async () => {
    const handle = handleThatRefuses(new Error('no'))

    await renameBrowserFile(handle, 'Room 14')

    expect(browserFileName(handle)).toBe('Gradebook 2026-27.greatbook.json')
  })

  it('does not leak between two different files', async () => {
    const one = handleThatMoves('One.greatbook.json')
    const two = handleThatMoves('Two.greatbook.json')

    await renameBrowserFile(one, 'Room 14')

    expect(browserFileName(one)).toBe('Room 14.greatbook.json')
    expect(browserFileName(two)).toBe('Two.greatbook.json')
  })
})

describe('the rename is asked for once', () => {
  it('calls move with the full name and nothing else', async () => {
    const move = vi.fn(() => Promise.resolve())
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      move,
    } as unknown as FileSystemFileHandle

    await renameBrowserFile(handle, 'Room 14')

    expect(move).toHaveBeenCalledTimes(1)
    expect(move).toHaveBeenCalledWith('Room 14.greatbook.json')
  })
})

// A gradebook in a folder that OneDrive or Dropbox syncs is the same two computers as
// Google Drive, reached another way, and nothing ever noticed the other one had written.
describe('asking whether a file on this computer has changed', () => {
  // A handle over a file that something outside the app can rewrite.
  const fileThatOthersCanTouch = (text: string) => {
    const held = { text, lastModified: 1_000 }
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      getFile: () =>
        Promise.resolve({
          size: held.text.length,
          lastModified: held.lastModified,
          text: () => Promise.resolve(held.text),
        }),
      createWritable: () =>
        Promise.resolve({
          write: (next: string) => {
            held.text = next
            held.lastModified += 1_000
            return Promise.resolve()
          },
          close: () => Promise.resolve(),
          abort: () => Promise.resolve(),
        }),
    } as unknown as FileSystemFileHandle
    return { handle, held }
  }

  it('says changed before anything has looked, because reading is what is wanted', async () => {
    const { handle } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('says unchanged after the repository accepts the read', async () => {
    const { handle } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'unchanged' })
  })

  it('does not mistake the app writing for somebody else writing', async () => {
    // The one that matters. This app writes the file constantly, so without recording its
    // own writes every save would look like another computer and the app would read the
    // file straight back after writing it, for ever.
    const { handle } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    await file.write('{"a":2}')

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'unchanged' })
  })

  it('notices a folder that synced somebody else work in', async () => {
    const { handle, held } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    held.text = '{"a":2}'
    held.lastModified += 5_000

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('notices a rewrite of exactly the same length', async () => {
    // Size alone would miss this, which is why the time it was last changed is recorded
    // beside it.
    const { handle, held } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    held.text = '{"a":9}'
    held.lastModified += 5_000

    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('answers rather than throwing when the file will not be reached', async () => {
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      getFile: vi
        .fn()
        .mockResolvedValueOnce({
          size: 7,
          lastModified: 1_000,
          text: () => Promise.resolve('{"a":1}'),
        })
        .mockRejectedValue(named('NotAllowedError')),
    } as unknown as FileSystemFileHandle
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    const said = await file.changedSinceLastSeen()
    expect(said.kind).toBe('cannotSay')
    expect(said.kind === 'cannotSay' && said.why.message).toBe(storage.file.notAllowed)
  })
})

// Noticing that the file moved is one half of it; refusing to write over what arrived is
// the other, and until now there was no other half.
describe('writing a file on this computer that moved underneath the app', () => {
  const fileThatOthersCanTouch = (text: string) => {
    const held = { text, lastModified: 1_000 }
    const handle = {
      name: 'Gradebook 2026-27.greatbook.json',
      getFile: () =>
        Promise.resolve({
          size: held.text.length,
          lastModified: held.lastModified,
          text: () => Promise.resolve(held.text),
        }),
      createWritable: () =>
        Promise.resolve({
          write: (next: string) => {
            held.text = next
            held.lastModified += 1_000
            return Promise.resolve()
          },
          close: () => Promise.resolve(),
          abort: () => Promise.resolve(),
        }),
    } as unknown as FileSystemFileHandle
    return { handle, held }
  }

  it('refuses, and leaves what the other computer wrote where it is', async () => {
    // The sequence that lost an afternoon. A synced folder delivers the other computer's
    // copy; the teacher types one mark; a local file has no quiet period, so autosave
    // writes at once. The write replaced what had arrived AND re-stamped the file, so the
    // pull that would have brought the two together found nothing left to do.
    const { handle, held } = fileThatOthersCanTouch('{"mine":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    // OneDrive puts the other computer's copy there.
    held.text = '{"theirs":1}'
    held.lastModified += 5_000

    const failed = await file.write('{"mine":2}').catch((cause: unknown) => cause)

    expect(failed).toBeInstanceOf(PersistenceError)
    expect((failed as PersistenceError).kind).toBe('movedOn')
    expect(held.text).toBe('{"theirs":1}')
    // And it still says so, so the next pull reads it and brings the two together.
    expect(await file.changedSinceLastSeen()).toEqual({ kind: 'changed' })
  })

  it('writes as usual when nothing else has touched it', async () => {
    const { handle, held } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    await file.write('{"a":2}')

    expect(held.text).toBe('{"a":2}')
  })

  it('writes the first time, having nothing to compare against', async () => {
    // A place just turned on, or a writable rebuilt by a rename. Refusing here would
    // refuse a teacher's first save.
    const { handle, held } = fileThatOthersCanTouch('')
    const file = writableFileFor(handle)

    await file.write('{"a":1}')

    expect(held.text).toBe('{"a":1}')
  })

  it('writes twice in a row, because its own write is not somebody else', async () => {
    const { handle, held } = fileThatOthersCanTouch('{"a":1}')
    const file = writableFileFor(handle)
    await file.read()
    await file.markReadAsSeen?.()

    await file.write('{"a":2}')
    await file.write('{"a":3}')

    expect(held.text).toBe('{"a":3}')
  })
})
