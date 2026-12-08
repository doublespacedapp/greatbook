import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createIndexedDbRepository } from '@/persistence'

// fake-indexeddb is installed globally in tests/setup.ts.
describe('IndexedDB repository', () => {
  it('refuses stale writes and clears from a second window', async () => {
    const first = createIndexedDbRepository('two-writers')
    const second = createIndexedDbRepository('two-writers')
    await first.load()
    await second.load()
    const gb = buildElementaryGradebook()
    expect((await first.save(gb)).isOk()).toBe(true)
    expect((await second.save({ ...gb, schoolYear: 'stale' })).isErr()).toBe(true)
    expect((await second.clear()).isErr()).toBe(true)
    expect((await second.load())._unsafeUnwrap()).toEqual(gb)
    expect((await second.save({ ...gb, schoolYear: 'current' })).isOk()).toBe(true)
  })
  it('starts empty, then round-trips a gradebook, then clears', async () => {
    const repo = createIndexedDbRepository('test-roundtrip')
    expect((await repo.load())._unsafeUnwrap()).toBeNull()

    const gb = buildElementaryGradebook()
    expect((await repo.save(gb)).isOk()).toBe(true)
    const loaded = (await repo.load())._unsafeUnwrap()
    expect(loaded).toEqual(gb)

    expect((await repo.clear()).isOk()).toBe(true)
    expect((await repo.load())._unsafeUnwrap()).toBeNull()
  })

  // A record that cannot be read must never look like an empty gradebook: the app
  // stops, so autosave never overwrites whatever is in there.
  it('reports a corrupt record as invalid rather than empty', async () => {
    const repo = createIndexedDbRepository('test-corrupt')
    const gb = buildElementaryGradebook()
    const corrupt = { ...gb, sections: { nope: { id: 'nope' } } }
    // Write through the same contract the app uses, bypassing types on purpose.
    await repo.save(corrupt as unknown as typeof gb)
    const result = await repo.load()
    expect(result.isErr()).toBe(true)
    expect(result._unsafeUnwrapErr().kind).toBe('invalid')
  })

  it('opens a gradebook saved in the old shape', async () => {
    const repo = createIndexedDbRepository('test-legacy')
    const gb = JSON.parse(JSON.stringify(buildElementaryGradebook())) as Record<string, unknown>
    for (const key of ['subjects', 'standards', 'categories', 'scales']) {
      const map = gb[key] as Record<string, Record<string, unknown>>
      for (const entity of Object.values(map)) delete entity['sectionId']
    }
    gb['schemaVersion'] = 4
    await repo.save(gb as unknown as ReturnType<typeof buildElementaryGradebook>)
    const result = await repo.load()
    expect(result.isOk()).toBe(true)
    expect(Object.keys(result._unsafeUnwrap()?.students ?? {})).toHaveLength(42)
  })
})
