import { beforeEach, expect, it, vi } from 'vitest'
import { forgetUpdateState, updateState } from '@/update/channel'

const plugin = vi.hoisted(() => ({
  options: undefined as
    | undefined
    | {
        onRegisteredSW: (url: string, reg: ServiceWorkerRegistration) => void
        onNeedRefresh: () => void
      },
  reload: vi.fn(() => Promise.resolve()),
}))
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: typeof plugin.options) => {
    plugin.options = options
    return plugin.reload
  },
}))

import { browserUpdater, registerServiceWorker } from '@/update/browser'

beforeEach(() => {
  forgetUpdateState()
  plugin.reload.mockClear()
  registerServiceWorker()
})

it('waits for installation and takes the update with one action', async () => {
  const worker = Object.assign(new EventTarget(), { state: 'installing' })
  const reg = {
    waiting: null as unknown,
    installing: worker,
    update: vi.fn(() => Promise.resolve()),
  }
  plugin.options?.onRegisteredSW('sw.js', reg as unknown as ServiceWorkerRegistration)
  const check = browserUpdater.check()
  await Promise.resolve()
  expect(updateState().kind).toBe('checking')
  const save = vi.fn(() => Promise.resolve())
  const proceed = browserUpdater.proceed(save)
  expect(save).not.toHaveBeenCalled()
  reg.waiting = worker
  worker.state = 'installed'
  worker.dispatchEvent(new Event('statechange'))
  await check
  await proceed
  expect(updateState().kind).toBe('ready')
  expect(save).toHaveBeenCalledTimes(1)
  expect(plugin.reload).toHaveBeenCalledExactlyOnceWith(true)
})

it('recognizes a waiting worker even without a plugin refresh callback', async () => {
  plugin.options?.onRegisteredSW('sw.js', { waiting: {} } as ServiceWorkerRegistration)
  expect(updateState().kind).toBe('ready')
  await browserUpdater.check()
  expect(updateState().kind).toBe('ready')
})

it('does not reload when saving fails', async () => {
  plugin.options?.onRegisteredSW('sw.js', { waiting: {} } as ServiceWorkerRegistration)
  await expect(
    browserUpdater.proceed(() => Promise.reject(new Error('disk full'))),
  ).rejects.toThrow('disk full')
  expect(plugin.reload).not.toHaveBeenCalled()
})

it('does not claim a failed installation is up to date', async () => {
  const worker = Object.assign(new EventTarget(), { state: 'installing' })
  plugin.options?.onRegisteredSW('sw.js', {
    waiting: null,
    installing: worker,
    update: () => Promise.resolve(),
  } as unknown as ServiceWorkerRegistration)
  const check = browserUpdater.check()
  await Promise.resolve()
  worker.state = 'redundant'
  worker.dispatchEvent(new Event('statechange'))
  await check
  expect(updateState().kind).toBe('failed')
})
