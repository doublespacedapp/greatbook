import { describe, expect, it } from 'vitest'

import { createPolarAuthority } from '@/premium/authority'
import { createPremiumStore, premiumOn } from '@/premium/mode'
import { CHECK_EVERY, GRACE, WARN_AFTER, reconfirm, standingOf } from '@/premium/reconfirm'

import { fakeAuthority } from './fake-authority'
import { aLicense } from './fixtures'

const DAY = 24 * 60 * 60 * 1000
const BOUGHT_AT = 1_700_000_000_000

function licensedStore(confirmedAt = BOUGHT_AT) {
  const store = createPremiumStore({ storageName: `test-${String(Math.random())}` })
  store.getState().setLicensed(aLicense({ confirmedAt }))
  return store
}

describe('a shop that cannot be reached', () => {
  // The most important test in the set. A school that blocks the shop, or a bad wifi
  // morning, must not cost a teacher what they bought -- so however many times this is
  // asked inside those two weeks, the answer is the same.
  it('leaves a licensed teacher licensed, all through those two weeks', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'unreachable', detail: 'no' } })

    for (const day of [1, 3, 7, 10, 13]) {
      await reconfirm(store, shop, { clock: () => BOUGHT_AT + day * DAY })
      expect(premiumOn(store.getState().premium)).toBe(true)
    }
  })

  it('takes the license away once the grace period is out', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'unreachable', detail: 'no' } })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + GRACE })
    expect(premiumOn(store.getState().premium)).toBe(false)
  })

  // Reaching the shop is the one thing that puts it right, so a single success anywhere
  // in the window starts those two weeks over and the teacher never learns it happened.
  it('starts those two weeks over on one success', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'unreachable', detail: 'no' } })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 13 * DAY })
    shop.answer = { kind: 'granted' }
    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 13 * DAY + 1 })

    // Far past the original two weeks, and still licensed, because the clock moved.
    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 20 * DAY })
    expect(premiumOn(store.getState().premium)).toBe(true)
  })
})

describe('a shop that refuses', () => {
  it('takes the license away at once when the key was withdrawn', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'status', status: 'revoked' })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + CHECK_EVERY })
    expect(premiumOn(store.getState().premium)).toBe(false)
  })

  // A license typed into localStorage by hand looks exactly like this from the shop's
  // side: a key it never sold. This is the whole of what bounds a forgery.
  it('takes away a license the shop has never heard of', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'unknown' } })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + CHECK_EVERY })
    expect(premiumOn(store.getState().premium)).toBe(false)
  })

  // An answer this app does not understand is not a refusal. The shop changing, or a
  // captive portal serving its login page, must not turn off something paid for.
  it('leaves the license alone for an answer it does not understand', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'notOffered' } })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + CHECK_EVERY })
    expect(premiumOn(store.getState().premium)).toBe(true)
  })
})

describe('when it asks at all', () => {
  it('never asks for a teacher with no license', async () => {
    const store = createPremiumStore({ storageName: `test-${String(Math.random())}` })
    const shop = fakeAuthority()

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 30 * DAY })
    expect(shop.asked.validate).toBe(0)
  })

  it('does not ask twice in a day', async () => {
    const store = licensedStore()
    const shop = fakeAuthority()

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 1_000 })
    expect(shop.asked.validate).toBe(0)
  })

  it('asks once a day while all is well', async () => {
    const store = licensedStore()
    const shop = fakeAuthority()

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + CHECK_EVERY })
    expect(shop.asked.validate).toBe(1)
  })

  // Once the warning has started, the shop is asked on every launch: a teacher who has
  // just got back online should not have to wait out the rest of the day.
  it('asks on every launch once the warning has started', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({ kind: 'problem', problem: { kind: 'unreachable', detail: 'no' } })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + WARN_AFTER })
    await reconfirm(store, shop, { clock: () => BOUGHT_AT + WARN_AFTER + 1_000 })
    expect(shop.asked.validate).toBe(2)
  })

  it('asks nothing where there is no shop', async () => {
    const store = licensedStore()
    const shop = fakeAuthority()
    shop.offeredHere = false

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 30 * DAY })
    expect(shop.asked.validate).toBe(0)
    // And takes nothing away: a build with no shop cannot judge a license.
    expect(premiumOn(store.getState().premium)).toBe(true)
  })

  it('takes away a license the shop gave an end date that has passed', async () => {
    const store = createPremiumStore({ storageName: `test-${String(Math.random())}` })
    store.getState().setLicensed(aLicense({ expiresAt: BOUGHT_AT + DAY }))
    const shop = fakeAuthority()

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + 2 * DAY })
    expect(premiumOn(store.getState().premium)).toBe(false)
    // Nothing was asked: the date had passed and no answer would change it.
    expect(shop.asked.validate).toBe(0)
  })
})

describe('what the interface is told to say', () => {
  it('says nothing for a teacher with no license', () => {
    const store = createPremiumStore({ storageName: `test-${String(Math.random())}` })
    expect(standingOf(store.getState().premium, BOUGHT_AT + 30 * DAY)).toEqual({ kind: 'quiet' })
  })

  it('says nothing for the first week', () => {
    const store = licensedStore()
    expect(standingOf(store.getState().premium, BOUGHT_AT + 6 * DAY)).toEqual({ kind: 'quiet' })
  })

  it('counts down once the week is up', () => {
    const store = licensedStore()
    expect(standingOf(store.getState().premium, BOUGHT_AT + WARN_AFTER)).toEqual({
      kind: 'needsChecking',
      daysLeft: 7,
    })
  })

  // Rounded up, so the last day reads as a day left rather than none while the paid
  // features are still working.
  it('never counts down past nothing', () => {
    const store = licensedStore()
    expect(standingOf(store.getState().premium, BOUGHT_AT + 13 * DAY + 1)).toEqual({
      kind: 'needsChecking',
      daysLeft: 1,
    })
    expect(standingOf(store.getState().premium, BOUGHT_AT + 40 * DAY)).toEqual({
      kind: 'needsChecking',
      daysLeft: 0,
    })
  })
})

// A build that has the shop id wrong, which is the owner's mistake and not a teacher's.
//
// The shop answers 422 to a request it will not accept, and that used to arrive here as
// 'unknown' -- the same answer as a key the shop never sold, which is deleted at once.
// So a misconfigured build silently took the premium version away from every teacher who
// had paid for it, and because Google Drive is only built when premium is on, the copy
// they bought the app for stopped existing with nothing on screen to say why.
describe('a shop that will not accept the request this build makes', () => {
  it('leaves a paid license exactly where it is', async () => {
    // Through the real authority rather than a stand-in handed the answer, because the
    // defect was the mapping from a 422 to a problem and a stand-in skips exactly that.
    // A shop answering 422, a real reconfirm, and a license that has to survive it.
    const store = licensedStore()
    const shop = createPolarAuthority({
      shopId: 'shop-1',
      fetch: (() =>
        Promise.resolve(
          new Response('unprocessable', { status: 422 }),
        )) as unknown as typeof globalThis.fetch,
    })

    await reconfirm(store, shop, { clock: () => BOUGHT_AT + CHECK_EVERY })

    expect(premiumOn(store.getState().premium)).toBe(true)
  })

  it('keeps it through the grace period, so a build can be put right before anyone loses anything', async () => {
    const store = licensedStore()
    const shop = fakeAuthority({
      kind: 'problem',
      problem: { kind: 'unreachable', detail: '422 unprocessable' },
    })

    for (const day of [1, 5, 13]) {
      await reconfirm(store, shop, { clock: () => BOUGHT_AT + day * DAY })
      expect(premiumOn(store.getState().premium)).toBe(true)
    }
  })
})
