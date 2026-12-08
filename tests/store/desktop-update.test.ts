import { beforeEach, describe, expect, it, vi } from 'vitest'

import { forgetUpdateState, setUpdateState, updateState } from '@/update/channel'
import { desktopUpdater } from '@/update/desktop'

// When the desktop app writes what is waiting, measured against the one step that ends it.
//
// On Windows the installer closes the app the moment it starts, raising no close request,
// so nothing after install() runs and the window-close flush never fires. Everything the
// teacher has typed has to be written before that call, and after the download, which the
// teacher carries on working through. The plugin is stood in for, with an install that
// never returns, which is what a teacher on Windows gets.
const order = vi.hoisted(() => [] as string[])
const plugin = vi.hoisted(() => ({
  install: vi.fn(() => {
    order.push('install')
    return new Promise<void>(() => undefined)
  }),
  relaunch: vi.fn(() => {
    order.push('relaunch')
    return Promise.resolve()
  }),
}))

vi.mock('@tauri-apps/plugin-updater', () => ({
  check: () =>
    Promise.resolve({
      version: '0.2.0',
      download: () => {
        order.push('download')
        return Promise.resolve()
      },
      install: plugin.install,
    }),
}))

vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: plugin.relaunch }))

const beforeLeaving = () => {
  order.push('write')
  return Promise.resolve()
}

beforeEach(() => {
  forgetUpdateState()
  order.length = 0
  plugin.install.mockClear()
})

describe('taking a new version on the desktop', () => {
  it('writes what was waiting after the download and before the install', async () => {
    setUpdateState({ kind: 'available', version: '0.2.0' })
    // Not awaited: on Windows it never resolves, because the process it runs in is gone.
    void desktopUpdater.proceed(beforeLeaving)
    await vi.waitFor(() => {
      expect(plugin.install).toHaveBeenCalled()
    })
    expect(order).toEqual(['download', 'write', 'install'])
  })

  it('writes again before a restart, for the shell that gets that far', async () => {
    setUpdateState({ kind: 'ready', version: '0.2.0' })
    await desktopUpdater.proceed(beforeLeaving)
    expect(order).toEqual(['write', 'relaunch'])
  })

  it('does not install when what was waiting could not be written', async () => {
    setUpdateState({ kind: 'available', version: '0.2.0' })
    await desktopUpdater.proceed(() => Promise.reject(new Error('disk full')))
    expect(plugin.install).not.toHaveBeenCalled()
    expect(updateState().kind).toBe('failed')
  })
})

it('background checks preserve an installed desktop update', async () => {
  setUpdateState({ kind: 'ready', version: '0.2.0' })
  await desktopUpdater.check()
  expect(updateState()).toEqual({ kind: 'ready', version: '0.2.0' })
})

it('background checks do not interrupt a desktop download', async () => {
  setUpdateState({ kind: 'downloading', version: '0.2.0', percent: 50 })
  await desktopUpdater.check()
  expect(updateState()).toEqual({ kind: 'downloading', version: '0.2.0', percent: 50 })
})
