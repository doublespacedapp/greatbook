import { describe, expect, it } from 'vitest'

import { NOT_BOUND, accountBinding, bindingSatisfied, isBound } from '@/premium/binding'

const WHO = { sub: 'google-sub-1', email: 'teacher@example.org' }

describe('how tightly a key is tied to an account', () => {
  // What the app ships as. The account is part of the one Google sign-in, and the token
  // service hands back access to Drive only for the account an activation was made for.
  // See binding.ts.
  it('ties every key to the account it is redeemed with', () => {
    expect(accountBinding()).toBe('required')
  })

  it('is satisfied by an account, whichever way it is set', () => {
    expect(bindingSatisfied(WHO, 'required')._unsafeUnwrap()).toEqual(WHO)
    expect(bindingSatisfied(WHO, 'preferred')._unsafeUnwrap()).toEqual(WHO)
  })

  it('refuses a key with no account to tie it to while binding is required', () => {
    expect(bindingSatisfied(undefined, 'required')._unsafeUnwrapErr()).toEqual({
      kind: 'notSignedIn',
    })
  })

  // The one-word change, asserted rather than described: the day a paid feature works
  // without Google, this is the whole of what has to happen.
  it('lets a key through unbound once binding is only preferred', () => {
    const anonymous = bindingSatisfied(undefined, 'preferred')._unsafeUnwrap()
    expect(anonymous).toEqual(NOT_BOUND)
    expect(isBound(anonymous)).toBe(false)
  })

  it('knows a real account from the stand-in', () => {
    expect(isBound(WHO)).toBe(true)
    expect(isBound(NOT_BOUND)).toBe(false)
  })
})
