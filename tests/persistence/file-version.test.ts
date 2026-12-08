import { beforeEach, describe, expect, it, vi } from 'vitest'

import { writableFileFor } from '@/persistence/browser-file'
import { desktopFileAt } from '@/persistence/tauri-file'

const disk = vi.hoisted(() => new Map<string, { text: string; at: number }>())
const path = '/gradebook.json'

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: (name: string) => Promise.resolve(disk.has(name)),
  stat: (name: string) => {
    const file = disk.get(name)
    if (file === undefined) return Promise.reject(new Error('Missing file'))
    return Promise.resolve({ mtime: new Date(file.at), size: file.text.length })
  },
  readTextFile: (name: string) => Promise.resolve(disk.get(name)?.text ?? ''),
  writeTextFile: (name: string, text: string) => {
    disk.set(name, { text, at: (disk.get(name)?.at ?? 0) + 1 })
    return Promise.resolve()
  },
  rename: (from: string, to: string) => {
    const file = disk.get(from)
    if (file !== undefined) disk.set(to, file)
    disk.delete(from)
    return Promise.resolve()
  },
  remove: (name: string) => {
    disk.delete(name)
    return Promise.resolve()
  },
  mkdir: () => Promise.resolve(),
}))

function browserFile() {
  return writableFileFor({
    name: 'gradebook.json',
    getFile: () => {
      const file = disk.get(path)
      if (file === undefined) return Promise.reject(new Error('Missing file'))
      return Promise.resolve({
        lastModified: file.at,
        size: file.text.length,
        text: () => Promise.resolve(file.text),
      })
    },
    createWritable: () => {
      let pending = ''
      return Promise.resolve({
        write: (text: string) => {
          pending = text
          return Promise.resolve()
        },
        close: () => {
          disk.set(path, { text: pending, at: (disk.get(path)?.at ?? 0) + 1 })
          return Promise.resolve()
        },
        abort: () => Promise.resolve(),
      })
    },
  } as unknown as FileSystemFileHandle)
}

describe.each([
  ['browser', browserFile],
  ['desktop', () => desktopFileAt(path)],
] as const)('%s file acceptance', (_name, makeFile) => {
  beforeEach(() => {
    disk.clear()
    disk.set(path, { text: 'original', at: 1 })
  })

  it('keeps read bytes protected until they have been accepted', async () => {
    const file = makeFile()
    expect(await file.read()).toBe('original')
    await expect(file.write('replacement')).rejects.toMatchObject({ kind: 'movedOn' })
    expect(disk.get(path)?.text).toBe('original')
    await file.markReadAsSeen?.()
    await file.write('replacement')
    expect(disk.get(path)?.text).toBe('replacement')
  })

  it('protects a damaged read even after an earlier version was accepted', async () => {
    const file = makeFile()
    await file.read()
    await file.markReadAsSeen?.()
    disk.set(path, { text: '{"truncated":', at: 2 })
    await file.read()
    await expect(file.write('replacement')).rejects.toMatchObject({ kind: 'movedOn' })
    expect(disk.get(path)?.text).toBe('{"truncated":')
  })

  it('accepts only the read version when the file changes before acceptance', async () => {
    const file = makeFile()
    await file.read()
    disk.set(path, { text: 'remote work', at: 2 })
    await file.markReadAsSeen?.()
    await expect(file.write('replacement')).rejects.toMatchObject({ kind: 'movedOn' })
    expect(disk.get(path)?.text).toBe('remote work')
  })
})
