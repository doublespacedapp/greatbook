import { errAsync, okAsync } from 'neverthrow'
import { describe, expect, it } from 'vitest'

import { type GoogleAuth, PersistenceError } from '@/persistence'
import { createIdentitySource } from '@/premium/identity'

// Which Google account a key is tied to, read from the one sign-in.

function auth(account: GoogleAuth['account']): GoogleAuth & { asked: { resume?: string }[] } {
  const asked: { resume?: string }[] = []
  return {
    asked,
    available: () => true,
    ready: () => Promise.resolve(true),
    silentToken: () => errAsync(new PersistenceError('unavailable', 'not here')),
    requestToken: () => errAsync(new PersistenceError('unavailable', 'not here')),
    account: (options) => {
      asked.push(options ?? {})
      return account(options)
    },
    forgetToken: () => undefined,
    signOut: () => Promise.resolve(),
  }
}

describe('the account a key is tied to', () => {
  // Never through a request for Drive: until the shop has accepted the key there is no
  // access to Drive to make one with.
  it('is the account the sign-in named', async () => {
    const google = auth(() => okAsync({ sub: 'sub-1', email: 'teacher@school.org' }))
    const who = createIdentitySource({ auth: google })

    expect((await who.askWho())._unsafeUnwrap()).toEqual({
      sub: 'sub-1',
      email: 'teacher@school.org',
    })
  })

  it('carries the pasted key through the sign-in', async () => {
    const google = auth(() => okAsync({ sub: 'sub-1', email: 'teacher@school.org' }))
    await createIdentitySource({ auth: google }).askWho('GREATBOOK-KEY')

    expect(google.asked).toEqual([{ resume: 'GREATBOOK-KEY' }])
  })

  it('reads a sign-in that did not happen as not signed in', async () => {
    const google = auth(() => errAsync(new PersistenceError('unavailable', 'declined')))

    expect((await createIdentitySource({ auth: google }).askWho())._unsafeUnwrapErr()).toEqual({
      kind: 'notSignedIn',
    })
  })
})
