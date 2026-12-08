import { describe, expect, it } from 'vitest'

import { createPolarAuthority } from '@/premium/authority'
import { NOT_BOUND } from '@/premium/binding'
import type { GoogleAccount, LicenseKey } from '@/premium/license'

import { aLicense } from './fixtures'

const SHOP = '00000000-0000-0000-0000-000000000001'
const KEY = 'GRADEBOOK-ABCD-1234' as LicenseKey
const WHO: GoogleAccount = { sub: 'google-sub-1', email: 'teacher@example.org' }

type Sent = { url: string; body: Record<string, unknown> }

// A fetch that records what was asked and answers what a test says. Nothing above the
// authority should know a network exists, so the network is the one thing handed in.
function answering(
  // A body given as a string is sent verbatim, which is how a test says "not JSON at
  // all"; anything else is serialized.
  answer: { status: number; body: unknown },
  sent: Sent[] = [],
): typeof globalThis.fetch {
  return ((url: string, init?: { body?: string }) => {
    sent.push({
      url,
      body: JSON.parse(init?.body ?? '{}') as Record<string, unknown>,
    })
    const text = typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body)
    return Promise.resolve({
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      text: () => Promise.resolve(text),
    })
  }) as unknown as typeof globalThis.fetch
}

const granted = {
  id: 'activation-1',
  license_key: { status: 'granted', limit_activations: 5, expires_at: null },
}

describe('redeeming a key', () => {
  it('tells the shop which shop, which account, and what to call it', async () => {
    const sent: Sent[] = []
    const shop = createPolarAuthority({
      shopId: SHOP,
      apiBase: 'https://shop.test',
      fetch: answering({ status: 200, body: granted }, sent),
    })

    const answer = await shop.activate(KEY, WHO)

    expect(answer._unsafeUnwrap()).toEqual({
      activationId: 'activation-1',
      status: 'granted',
      limitActivations: 5,
      expiresAt: undefined,
    })
    expect(sent[0]?.url).toBe('https://shop.test/v1/customer-portal/license-keys/activate')
    expect(sent[0]?.body).toEqual({
      key: KEY,
      organization_id: SHOP,
      // The address, so the owner can see whose key it is in the dashboard.
      label: WHO.email,
      // Only the account id, because a condition has to keep matching forever and an
      // address can be changed by a teacher or their school.
      conditions: { google_sub: WHO.sub },
    })
  })

  it('registers no condition at all for a license bound to no account', async () => {
    const sent: Sent[] = []
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: answering({ status: 200, body: granted }, sent),
    })

    await shop.activate(KEY, NOT_BOUND)

    // Not an empty conditions object: the shop would then hold the key to that forever.
    expect(sent[0]?.body).not.toHaveProperty('conditions')
  })

  it('turns an end date into something that can be compared', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: answering({
        status: 200,
        body: {
          ...granted,
          license_key: { status: 'granted', expires_at: '2027-06-30T00:00:00Z' },
        },
      }),
    })

    const answer = await shop.activate(KEY, WHO)
    expect(answer._unsafeUnwrap().expiresAt).toBe(Date.parse('2027-06-30T00:00:00Z'))
  })
})

describe('what a refusal from the shop means', () => {
  it('reads a refusal to activate as a key with no computers left', async () => {
    const shop = createPolarAuthority({ shopId: SHOP, fetch: answering({ status: 403, body: '' }) })
    expect((await shop.activate(KEY, WHO))._unsafeUnwrapErr()).toEqual({
      kind: 'allUsedUp',
      limit: undefined,
    })
  })

  it('reads a key the shop has never heard of', async () => {
    const shop = createPolarAuthority({ shopId: SHOP, fetch: answering({ status: 404, body: '' }) })
    expect((await shop.activate(KEY, WHO))._unsafeUnwrapErr()).toEqual({ kind: 'unknown' })
  })

  it('reads a request the shop would not accept as the shop not answering, not as a bad key', async () => {
    // A 422 is most likely this build having the shop id wrong, which is the owner's
    // mistake and not the teacher's. Read as 'unknown' it was worse than useless: that
    // is what reconfirm deletes a license for, so a misconfigured build quietly took the
    // premium version away from everybody who had paid, and Google Drive stopped being
    // built at all. 'unreachable' keeps the license through the grace period and retries.
    const shop = createPolarAuthority({ shopId: SHOP, fetch: answering({ status: 422, body: '' }) })
    expect((await shop.activate(KEY, WHO))._unsafeUnwrapErr().kind).toBe('unreachable')
  })

  it('carries a withdrawn key through as a granted answer that says so', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      // Validate answers with the key itself rather than with an activation wrapper,
      // so status sits at the top.
      fetch: answering({ status: 200, body: { status: 'revoked' } }),
    })
    expect((await shop.validate(aLicense()))._unsafeUnwrap().status).toBe('revoked')
  })
})

// The asymmetry, from this side. Only a refusal the app recognizes may cost a teacher
// what they bought; everything else has to come back as the shop being unreachable, so
// that reconfirm leaves the license alone.
describe('answers that must never look like a refusal', () => {
  it('reads a server having a bad day as unreachable', async () => {
    const shop = createPolarAuthority({ shopId: SHOP, fetch: answering({ status: 500, body: '' }) })
    expect((await shop.validate(aLicense()))._unsafeUnwrapErr().kind).toBe('unreachable')
  })

  // What school wifi actually does: serves its own login page where JSON was expected.
  it('reads a captive portal page as unreachable', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: answering({ status: 200, body: '<html>Sign in to the network</html>' }),
    })
    expect((await shop.validate(aLicense()))._unsafeUnwrapErr().kind).toBe('unreachable')
  })

  it('reads an answer in a shape it does not know as unreachable', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: answering({ status: 200, body: { something: 'else' } }),
    })
    expect((await shop.validate(aLicense()))._unsafeUnwrapErr().kind).toBe('unreachable')
  })

  it('reads a fetch that threw as unreachable', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: (() => Promise.reject(new Error('no network'))) as unknown as typeof globalThis.fetch,
    })
    expect((await shop.validate(aLicense()))._unsafeUnwrapErr()).toEqual({
      kind: 'unreachable',
      detail: 'no network',
    })
  })
})

describe('a build with no shop', () => {
  it('is not offered, and asks nothing', async () => {
    const sent: Sent[] = []
    const shop = createPolarAuthority({
      shopId: '',
      fetch: answering({ status: 200, body: granted }, sent),
    })

    expect(shop.offered()).toBe(false)
    expect((await shop.activate(KEY, WHO))._unsafeUnwrapErr()).toEqual({ kind: 'notOffered' })
    expect(sent).toHaveLength(0)
  })
})

describe('checking and handing back a key already redeemed', () => {
  it('names the activation this computer holds', async () => {
    const sent: Sent[] = []
    const shop = createPolarAuthority({
      shopId: SHOP,
      fetch: answering({ status: 200, body: { status: 'granted' } }, sent),
    })
    const license = aLicense()

    await shop.validate(license)

    expect(sent[0]?.url).toContain('/validate')
    expect(sent[0]?.body).toEqual({
      key: license.key,
      organization_id: SHOP,
      activation_id: license.activationId,
      conditions: { google_sub: license.boundTo.sub },
    })
  })

  it('hands a slot back without caring what the shop says about it', async () => {
    const shop = createPolarAuthority({
      shopId: SHOP,
      // Not a shape anything here knows, and still a success: a teacher removing a key
      // from a computer in front of them must not be stopped by an unfamiliar reply.
      fetch: answering({ status: 200, body: { anything: true } }),
    })
    expect((await shop.deactivate(aLicense())).isOk()).toBe(true)
  })
})
