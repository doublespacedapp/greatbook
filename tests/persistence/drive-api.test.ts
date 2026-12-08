import { okAsync } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'

import { createDriveApi } from '@/persistence'

// The climb from a gradebook up to the top of a teacher's Drive, against a stand-in for
// Google. Everything above drive-api.ts is handed the whole answer by fake-drive.ts, so
// this is the only place the walk itself is exercised: how many requests it makes, when
// it stops, and what it refuses to guess.

type Folder = { name: string; parent?: string }

// One request per folder is the cost, so what is asked for is counted as well as what
// comes back.
function fakeGoogle(
  tree: Record<string, Folder>,
  fileParents: readonly string[],
  refuse: readonly string[] = [],
) {
  const asked: string[] = []

  const fetch = ((url: string) => {
    const id = decodeURIComponent(/\/files\/([^?]+)/.exec(url)?.[1] ?? '')
    asked.push(id)
    if (refuse.includes(id)) {
      return Promise.resolve(new Response('no', { status: 403 }))
    }
    const folder = tree[id]
    const body =
      folder === undefined
        ? { parents: fileParents }
        : {
            name: folder.name,
            ...(folder.parent === undefined ? {} : { parents: [folder.parent] }),
          }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  }) as unknown as typeof globalThis.fetch

  const api = createDriveApi({
    token: () => okAsync('token'),
    fetch,
    online: () => true,
  })
  return { api, asked }
}

describe('which folders a gradebook in Drive sits in', () => {
  it('climbs to the top and reads the folders outermost first', async () => {
    const { api, asked } = fakeGoogle(
      { school: { name: 'School', parent: 'root' }, root: { name: 'My Drive' } },
      ['school'],
    )

    const folders = await api.folderPath('gradebook-1')
    expect(folders.unwrapOr(['unasked'])).toEqual(['My Drive', 'School'])
    // The gradebook itself, then one request per folder.
    expect(asked).toEqual(['gradebook-1', 'school', 'root'])
  })

  it('says nothing about a file that sits loose at the top, and asks nothing more', async () => {
    const { api, asked } = fakeGoogle({}, [])

    expect((await api.folderPath('gradebook-1')).unwrapOr(['unasked'])).toEqual([])
    expect(asked).toEqual(['gradebook-1'])
  })

  it('gives nothing rather than a part of the answer when Google refuses a folder', async () => {
    // The ordinary case under drive.file, and the reason a partial chain is not offered:
    // "School" on its own, shown as where the gradebook is, would read as the whole of
    // where it is and would not be.
    const { api } = fakeGoogle(
      { school: { name: 'School', parent: 'root' }, root: { name: 'My Drive' } },
      ['school'],
      ['root'],
    )

    expect((await api.folderPath('gradebook-1')).unwrapOr(['unasked'])).toEqual([])
  })

  it('stops climbing rather than following folders without end', async () => {
    // Deeper than any teacher files anything, and the same shape a chain of parents that
    // pointed back at itself would have.
    const deep: Record<string, Folder> = {
      a: { name: 'A', parent: 'b' },
      b: { name: 'B', parent: 'c' },
      c: { name: 'C', parent: 'd' },
      d: { name: 'D', parent: 'e' },
      e: { name: 'E', parent: 'f' },
      f: { name: 'F' },
    }
    const { api, asked } = fakeGoogle(deep, ['a'])

    expect((await api.folderPath('gradebook-1')).unwrapOr(['unasked'])).toEqual([])
    // Four folders looked at and then given up on, rather than all six.
    expect(asked).toEqual(['gradebook-1', 'a', 'b', 'c', 'd'])
  })

  it('reports a failure to reach the gradebook itself, which the caller can describe', async () => {
    const { api } = fakeGoogle({}, [], ['gradebook-1'])

    const answer = await api.folderPath('gradebook-1')
    expect(answer.isErr()).toBe(true)
  })
})

describe('a request Google never answers', () => {
  // A fetch that waits for ever unless the request is given up on, which is what a
  // school network that swallows a request looks like.
  function hangingGoogle() {
    const seen: RequestInit[] = []
    const fetch = ((_url: string, init: RequestInit) => {
      seen.push(init)
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('timed out', 'TimeoutError'))
        })
      })
    }) as unknown as typeof globalThis.fetch
    return {
      seen,
      api: createDriveApi({ token: () => okAsync('token'), fetch, online: () => true }),
    }
  }

  it('is given up on and reported as the network, so the copy is tried again', async () => {
    // Without a limit the copy stayed "being written" and every later write and check was
    // skipped behind it until the page was reloaded.
    vi.useFakeTimers()
    try {
      const { api } = hangingGoogle()
      const asking = api.info('gradebook-1')
      await vi.advanceTimersByTimeAsync(31_000)
      const answer = await asking
      expect(answer.isErr() && answer.error.kind).toBe('offline')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps a small upload alive past the page closing, and not a large one', async () => {
    const { api, seen } = hangingGoogle()
    void api.upload('gradebook-1', '{"small":true}')
    void api.upload('gradebook-1', 'x'.repeat(70_000))
    await Promise.resolve()
    await Promise.resolve()

    expect(seen[0]?.keepalive).toBe(true)
    expect(seen[1]?.keepalive).toBeUndefined()
  })
})
