import { describe, expect, it } from 'vitest'

import { forgetRememberedFile, readRememberedFile, rememberFile } from '@/persistence'

// A browser hands over a file handle, which is a platform object this test cannot
// build. What matters here is the pointer around it: that a name and a handle go in,
// come back together, and can be forgotten. A plain object stands in for the handle
// because that is all this module is allowed to assume about one.
const fakeHandle = () => ({ kind: 'file' }) as unknown as FileSystemFileHandle

describe('remembering which gradebook file is open', () => {
  it('reports nothing before a file has been chosen', async () => {
    await forgetRememberedFile()
    expect((await readRememberedFile())._unsafeUnwrap()).toBeUndefined()
  })

  it('gives back the name it was given', async () => {
    await rememberFile(fakeHandle(), 'Room 14 2026-27.greatbook.json')
    const remembered = (await readRememberedFile())._unsafeUnwrap()
    expect(remembered?.name).toBe('Room 14 2026-27.greatbook.json')
    expect(remembered?.handle).toBeDefined()
  })

  it('replaces the previous file rather than keeping both', async () => {
    await rememberFile(fakeHandle(), 'first.greatbook.json')
    await rememberFile(fakeHandle(), 'second.greatbook.json')
    expect((await readRememberedFile())._unsafeUnwrap()?.name).toBe('second.greatbook.json')
  })

  it('forgets on request', async () => {
    await rememberFile(fakeHandle(), 'gone.greatbook.json')
    expect((await forgetRememberedFile()).isOk()).toBe(true)
    expect((await readRememberedFile())._unsafeUnwrap()).toBeUndefined()
  })
})
