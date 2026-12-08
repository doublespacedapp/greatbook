import { describe, expect, it } from 'vitest'

import { hasExpired, parseEntitlement, readKey } from '@/premium/license'

import { aLicense, anUnboundLicense } from './fixtures'

describe('reading a key off something a teacher pasted', () => {
  it('takes a key as it comes', () => {
    expect(readKey('GRADEBOOK-ABCD-1234')._unsafeUnwrap()).toBe('GRADEBOOK-ABCD-1234')
  })

  // The shape the shop actually issues: a prefix, an underscore, and a uuid. Written out
  // in full because leaving the underscore out of the character class rejected every real
  // key, and did it before asking the shop, so the teacher was told their key was not a
  // key at all.
  it('takes the shape the shop really issues', () => {
    const real = 'GRADEBOOK_6f3c1b2a-9d84-4e17-b0aa-52c8e7d31f90'
    expect(readKey(real)._unsafeUnwrap()).toBe(real.toUpperCase())
    expect(readKey(real.toLowerCase())._unsafeUnwrap()).toBe(real.toUpperCase())
  })

  // An email gives a teacher whatever it feels like, and all of this is a key.
  it('forgives what an email does to a key', () => {
    const expected = 'GRADEBOOK-ABCD-1234'
    expect(readKey('  GRADEBOOK-ABCD-1234  ')._unsafeUnwrap()).toBe(expected)
    expect(readKey('GRADEBOOK-ABCD-\n1234')._unsafeUnwrap()).toBe(expected)
    expect(readKey('"GRADEBOOK-ABCD-1234"')._unsafeUnwrap()).toBe(expected)
    expect(readKey('“GRADEBOOK-ABCD-1234”')._unsafeUnwrap()).toBe(expected)
    expect(readKey('gradebook-abcd-1234')._unsafeUnwrap()).toBe(expected)
  })

  // Said here rather than by the shop. The shop can only answer "never heard of it",
  // and a teacher reading that about a key they are holding concludes they were cheated.
  it('refuses what is not a key at all before anything is asked of the shop', () => {
    for (const nonsense of ['', '   ', 'ABC', 'thanks for your order', 'GRADEBOOK ABCD 1234!']) {
      expect(readKey(nonsense)._unsafeUnwrapErr()).toEqual({ kind: 'unreadable' })
    }
  })

  it('refuses a key that is nothing but dashes', () => {
    expect(readKey('----------')._unsafeUnwrapErr()).toEqual({ kind: 'unreadable' })
  })
})

describe('a license read back off this computer', () => {
  it('reads one this app wrote', () => {
    const license = aLicense()
    expect(parseEntitlement(license)._unsafeUnwrap()).toEqual(license)
  })

  // Fail closed. A license missing what it needs to be asked about can never be
  // confirmed and never be taken away, which is the one state with no way out.
  it('refuses a license missing what it would need to be checked', () => {
    // Undefined rather than absent, which Zod treats the same way for a required field
    // and which reads as what a half-written license actually looks like.
    for (const missing of ['activationId', 'key'] as const) {
      const incomplete = { ...aLicense(), [missing]: undefined }
      expect(parseEntitlement(incomplete)._unsafeUnwrapErr()).toEqual({ kind: 'unreadable' })
    }
  })

  // The stand-in a key redeemed without signing in carries, which is every key while
  // binding is only preferred. It has to be readable or the license is thrown away the
  // next time the app opens.
  it('reads one that is not tied to a Google account', () => {
    const license = anUnboundLicense()
    expect(parseEntitlement(license)._unsafeUnwrap()).toEqual(license)
  })

  // The stand-in is admitted as itself and not as "an account with no address". Read the
  // other way round, an account Google vouched for could arrive with its address missing
  // and be recorded as one, and the panel would then have nothing to name.
  it('refuses an account that is missing its address rather than standing in for one', () => {
    const nearly = { ...anUnboundLicense(), boundTo: { sub: 'google-sub-1', email: '' } }
    expect(parseEntitlement(nearly)._unsafeUnwrapErr()).toEqual({ kind: 'unreadable' })
  })

  it('refuses a license bound to nothing', () => {
    expect(parseEntitlement({ ...aLicense(), boundTo: {} })._unsafeUnwrapErr()).toEqual({
      kind: 'unreadable',
    })
  })

  it('refuses a version it does not know', () => {
    expect(parseEntitlement({ ...aLicense(), v: 2 })._unsafeUnwrapErr()).toEqual({
      kind: 'unreadable',
    })
  })

  it('never throws, whatever it is handed', () => {
    for (const rubbish of [undefined, null, 0, '', 'licensed', [], { kind: 'licensed' }]) {
      expect(parseEntitlement(rubbish).isErr()).toBe(true)
    }
  })
})

describe('a license the shop put an end date on', () => {
  it('has not expired without one, however long it has been', () => {
    expect(hasExpired(aLicense(), 9_999_999_999_999)).toBe(false)
  })

  it('expires when the date has passed, and not before', () => {
    const license = aLicense({ expiresAt: 1_000 })
    expect(hasExpired(license, 999)).toBe(false)
    expect(hasExpired(license, 1_000)).toBe(true)
    expect(hasExpired(license, 1_001)).toBe(true)
  })
})
