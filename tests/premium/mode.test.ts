import { describe, expect, it } from 'vitest'

import { createPremiumStore, heldLicense, licenseProof, premiumOn } from '@/premium/mode'

import { aLicense, anUnboundLicense } from './fixtures'

function freshStore() {
  return createPremiumStore({ storageName: `test-${String(Math.random())}` })
}

describe('what a teacher is entitled to', () => {
  it('is the free app until a license says otherwise', () => {
    const store = freshStore()
    expect(store.getState().premium).toEqual({ kind: 'free' })
    expect(premiumOn(store.getState().premium)).toBe(false)
  })

  it('turns the paid features on for a license', () => {
    const store = freshStore()
    store.getState().setLicensed(aLicense())
    expect(premiumOn(store.getState().premium)).toBe(true)
  })

  // The only way back to free. A license is taken away by the shop withdrawing it, by a
  // two weeks passing without the shop being reachable, or by the teacher removing it,
  // and all three arrive here.
  it('goes back to the free app when a license is cleared', () => {
    const store = freshStore()
    store.getState().setLicensed(aLicense())
    store.getState().clearLicense()
    expect(premiumOn(store.getState().premium)).toBe(false)
  })

  it('hands back the license it holds, and nothing when there is none', () => {
    const store = freshStore()
    expect(heldLicense(store.getState().premium)).toBeUndefined()
    const license = aLicense()
    store.getState().setLicensed(license)
    expect(heldLicense(store.getState().premium)).toEqual(license)
  })

  it('sends the token service the key, the activation, and the account only when bound', () => {
    expect(licenseProof({ kind: 'free' })).toBeUndefined()
    const bound = aLicense()
    expect(licenseProof({ kind: 'licensed', entitlement: bound })).toEqual({
      key: bound.key,
      activationId: bound.activationId,
      googleSub: bound.boundTo.sub,
    })
    const unbound = anUnboundLicense()
    expect(licenseProof({ kind: 'licensed', entitlement: unbound })).toEqual({
      key: unbound.key,
      activationId: unbound.activationId,
    })
  })
})

describe('the clock the grace period is measured from', () => {
  it('moves when the shop agrees, and changes nothing else', () => {
    const store = freshStore()
    const license = aLicense({ confirmedAt: 1_000 })
    store.getState().setLicensed(license)
    store.getState().noteConfirmed(9_999)

    const held = heldLicense(store.getState().premium)
    expect(held?.confirmedAt).toBe(9_999)
    // Everything that identifies the license is the same license it was.
    expect(held?.key).toBe(license.key)
    expect(held?.activationId).toBe(license.activationId)
    expect(held?.boundTo).toEqual(license.boundTo)
  })

  // Otherwise a check that finished after a teacher removed their key would write the
  // license back, and removing it would not stick.
  it('does nothing at all for a teacher with no license', () => {
    const store = freshStore()
    store.getState().noteConfirmed(9_999)
    expect(store.getState().premium).toEqual({ kind: 'free' })
  })
})

describe('what this computer remembers between launches', () => {
  it('keeps a license', () => {
    const storageName = `test-${String(Math.random())}`
    const license = aLicense()
    createPremiumStore({ storageName }).getState().setLicensed(license)

    const reopened = createPremiumStore({ storageName })
    expect(premiumOn(reopened.getState().premium)).toBe(true)
    expect(heldLicense(reopened.getState().premium)).toEqual(license)
  })

  // The one every teacher has, and the one that was lost.
  //
  // Binding is only preferred, so a redeemed key is not tied to a Google account and the
  // license records the stand-in instead. The stored shape rejected it, the store failed
  // closed, and the paid features a teacher had just bought were gone the next time they
  // opened the app -- and then written over as free, so the key had to be pasted again
  // and cost another of the five activations. Every test used the bound fixture, so
  // nothing said a word.
  it('keeps a license that is not tied to a Google account', () => {
    const storageName = `test-${String(Math.random())}`
    const license = anUnboundLicense()
    createPremiumStore({ storageName }).getState().setLicensed(license)

    const reopened = createPremiumStore({ storageName })
    expect(premiumOn(reopened.getState().premium)).toBe(true)
    expect(heldLicense(reopened.getState().premium)).toEqual(license)
  })

  // Fail closed. A license missing the activation it needs cannot be asked about, so
  // carrying it forward would make a state that can never be confirmed and never be
  // taken away -- the one state with no way out of it.
  it('treats a license it cannot read as no license', () => {
    const storageName = `test-${String(Math.random())}`
    localStorage.setItem(
      storageName,
      JSON.stringify({ version: 2, state: { premium: { kind: 'licensed', entitlement: {} } } }),
    )

    const store = createPremiumStore({ storageName })
    expect(store.getState().premium).toEqual({ kind: 'free' })
  })

  // What somebody who opens the developer tools writes. It cannot be prevented here --
  // whoever can edit this can edit the code that reads it -- but a license with no key
  // is not one the shop will ever agree to, so reconfirm deletes it. This test is only
  // that the obvious forgery does not parse.
  it('treats a hand-written license with no key as no license', () => {
    const storageName = `test-${String(Math.random())}`
    localStorage.setItem(
      storageName,
      JSON.stringify({
        version: 2,
        state: { premium: { kind: 'licensed', entitlement: { v: 1, boundTo: {} } } },
      }),
    )

    expect(createPremiumStore({ storageName }).getState().premium).toEqual({ kind: 'free' })
  })

  // The switch that turned the paid features on without paying is gone, along with the
  // query string, the build flag and the settings-file line that reached it. A computer
  // that still has it written down gets the free app, which is what it would have had
  // without the switch.
  it('gives the free app to a computer that still remembers the testing switch', () => {
    const storageName = `test-${String(Math.random())}`
    localStorage.setItem(
      storageName,
      JSON.stringify({ version: 1, state: { premium: { kind: 'testing' } } }),
    )

    const store = createPremiumStore({ storageName })
    expect(store.getState().premium).toEqual({ kind: 'free' })
    expect(premiumOn(store.getState().premium)).toBe(false)
  })
})
