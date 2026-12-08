import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { PersistenceError, createMemoryRepository } from '@/persistence'
import { errAsync, ResultAsync } from 'neverthrow'
import {
  actions,
  askBeforeLeavingWithWorkUnsent,
  createGradebookStore,
  flushWhenThePageGoesAway,
} from '@/store'

// Getting the working copy written when the page is going away.
//
// The gradebook's autosave is debounced, so at any moment up to half a second of typing
// has not reached storage. For a teacher keeping a file that is nothing -- the file is
// written on every change -- but one carrying on in the browser with no file has this
// working copy and nothing else, and closing the tab on the last mark they entered would
// have taken it with them.

function withGradebook() {
  const repository = createMemoryRepository()
  const store = createGradebookStore({ repository })
  store.getState().replace(buildElementaryGradebook())
  return { store, repository }
}

// Something unsaved, without letting the debounce write it first.
function changeSomething(store: ReturnType<typeof withGradebook>['store']) {
  const gb = store.getState().gradebook
  const section = gb === null ? undefined : Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('fixture changed')
  store.getState().commit((d, at) => {
    actions.updateSection(d, section.id, { name: 'Renamed class' }, at)
  })
}

const settle = async () => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
}

// jsdom reports the page as visible and fires nothing on its own, so the state has to be
// set and the event sent by hand.
const visibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('writing the working copy before the page goes', () => {
  it('writes what is waiting when the tab is hidden', async () => {
    const { store, repository } = withGradebook()
    const stop = flushWhenThePageGoesAway(store)
    changeSomething(store)
    expect(store.getState().saveStatus.kind).toBe('dirty')

    visibility('hidden')
    await settle()

    expect(store.getState().saveStatus.kind).toBe('saved')
    expect(repository.current()?.sections).toBeDefined()
    stop()
  })

  // The event a closing tab is actually promised. A tab being closed or navigated away
  // from is not guaranteed a visibilitychange first, and on iOS a backgrounded tab is
  // often discarded outright with this as the last event it will ever see.
  it('writes what is waiting on pagehide', async () => {
    const { store } = withGradebook()
    const stop = flushWhenThePageGoesAway(store)
    changeSomething(store)
    expect(store.getState().saveStatus.kind).toBe('dirty')

    globalThis.dispatchEvent(new Event('pagehide'))
    await settle()

    expect(store.getState().saveStatus.kind).toBe('saved')
    stop()
  })

  // Unconditional on pagehide: the page is going whatever the visibility state reads.
  it('writes on pagehide even while the page still reports itself visible', async () => {
    const { store } = withGradebook()
    const stop = flushWhenThePageGoesAway(store)
    visibility('visible')
    changeSomething(store)

    globalThis.dispatchEvent(new Event('pagehide'))
    await settle()

    expect(store.getState().saveStatus.kind).toBe('saved')
    stop()
  })

  it('leaves a visible page alone, so coming back to the tab writes nothing', async () => {
    const { store } = withGradebook()
    const stop = flushWhenThePageGoesAway(store)
    changeSomething(store)

    visibility('visible')
    await settle()

    expect(store.getState().saveStatus.kind).toBe('dirty')
    stop()
  })

  it('stops listening when it is stopped, and writes nothing after that', async () => {
    const { store } = withGradebook()
    const stop = flushWhenThePageGoesAway(store)
    stop()
    changeSomething(store)

    globalThis.dispatchEvent(new Event('pagehide'))
    visibility('hidden')
    await settle()

    expect(store.getState().saveStatus.kind).toBe('dirty')
  })
})

describe('asking before the page goes', () => {
  // The browser's own "Leave site?". It cannot wait for anything -- the page's script is
  // stopped while it is up -- so what it is for is the choice: press Stay and the upload
  // already in flight carries on. Which makes when it appears the whole of the design. A
  // page that asks every time is one a teacher learns to click through without reading.
  const leaving = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true })
    globalThis.dispatchEvent(event)
    return event.defaultPrevented
  }

  const noCopies = { statuses: () => [] }

  it('asks while a replacement is pending even though the original is saved', async () => {
    const { store, repository } = withGradebook()
    await store.getState().flush()
    const save = repository.save.bind(repository)
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    repository.save = (gb) => ResultAsync.fromSafePromise(pending).andThen(() => save(gb))
    const before = store.getState().gradebook
    const replacing = store.getState().replaceSaved(buildElementaryGradebook(), before)
    const stop = askBeforeLeavingWithWorkUnsent(store, noCopies)
    expect(store.getState().saveStatus.kind).toBe('saved')
    expect(leaving()).toBe(true)
    finish()
    await replacing
    expect(leaving()).toBe(false)
    stop()
  })

  it('asks when the local write failed', async () => {
    const { store, repository } = withGradebook()
    repository.save = () => errAsync(new PersistenceError('writeFailed', 'Disk full'))
    await store.getState().flush()
    const stop = askBeforeLeavingWithWorkUnsent(store, noCopies)
    expect(leaving()).toBe(true)
    stop()
  })

  it('says nothing when everything has gone out', async () => {
    const { store } = withGradebook()
    await store.getState().flush()
    const stop = askBeforeLeavingWithWorkUnsent(store, noCopies)

    expect(leaving()).toBe(false)
    stop()
  })

  it('asks while the working copy is still waiting to be written', () => {
    const { store } = withGradebook()
    changeSomething(store)
    const stop = askBeforeLeavingWithWorkUnsent(store, noCopies)

    expect(store.getState().saveStatus.kind).toBe('dirty')
    expect(leaving()).toBe(true)
    stop()
  })

  it('asks while a copy elsewhere is still catching up', async () => {
    const { store } = withGradebook()
    await store.getState().flush()
    const stop = askBeforeLeavingWithWorkUnsent(store, {
      statuses: () => [{ kind: 'behind', why: 'waiting' }],
    })

    expect(leaving()).toBe(true)
    stop()
  })

  it('says nothing about a copy that is only offline, or one waiting on an answer', async () => {
    // Staying on the page cannot send either of these. Offline will not go until the
    // network does, and a disagreement is answered in the app -- so asking would be
    // asking a teacher to wait for something that is not going to happen, every time they
    // close, until they stopped reading it.
    const { store } = withGradebook()
    await store.getState().flush()
    const stop = askBeforeLeavingWithWorkUnsent(store, {
      statuses: () => [{ kind: 'behind', why: 'offline' }, { kind: 'needsYou' }],
    })

    expect(leaving()).toBe(false)
    stop()
  })

  it('stops asking once it has been taken off', () => {
    const { store } = withGradebook()
    changeSomething(store)
    const stop = askBeforeLeavingWithWorkUnsent(store, noCopies)
    stop()

    expect(leaving()).toBe(false)
  })
})
