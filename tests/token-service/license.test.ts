import { describe, expect, it, vi } from 'vitest'

import {
  type LicenseEnv,
  type Send,
  accountIn,
  grantKind,
  licenseStanding,
  verdict,
  withoutAccess,
} from '../../token-service/license.js'

// The token service's license check, without a Cloudflare runtime or the shop.
//
// The shop is a stand-in that answers one response and keeps what it was asked, so each
// case states what Google granted, what the shop said, and what the worker did with it.

const DRIVE = 'https://www.googleapis.com/auth/drive.file'
const ENV: LicenseEnv = { POLAR_ORG_ID: 'shop-1', POLAR_API: 'https://shop.test' }
const ENFORCING: LicenseEnv = { ...ENV, ENFORCE_LICENSE: 'true' }

// An id_token naming an account, in the shape Google sends: three base64url parts.
const idToken = (sub: string) =>
  `header.${btoa(JSON.stringify({ sub, email: 'a@b.org' })).replace(/=+$/, '')}.signature`

const legacyDrive = (over: Record<string, unknown> = {}) => ({
  access_token: 'token-1',
  expires_in: 3599,
  scope: DRIVE,
  ...over,
})
const accountDrive = (sub = 'sub-1', over: Record<string, unknown> = {}) => ({
  access_token: 'token-1',
  expires_in: 3599,
  refresh_token: 'refresh-1',
  scope: `openid ${DRIVE} https://www.googleapis.com/auth/userinfo.email`,
  id_token: idToken(sub),
  ...over,
})

const licensed = (over: Record<string, string> = {}) =>
  new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: 'refresh-1',
    license_key: 'GREATBOOK-KEY-1',
    activation_id: 'activation-1',
    ...over,
  })
const bare = () => new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'r' })

function shop(answer: Response | Error) {
  const asked: { url: string; body: Record<string, unknown> }[] = []
  const send: Send = (url, init) => {
    const body =
      typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    asked.push({ url, body })
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  }
  return { asked, send }
}

const says = (status: string) => new Response(JSON.stringify({ status }), { status: 200 })
const notFound = () => new Response('{}', { status: 404 })

describe('what Google granted', () => {
  it('tells Drive with the account from Drive alone, by the scope Google granted', () => {
    expect(grantKind(accountDrive())).toBe('accountDrive')
    expect(grantKind(legacyDrive())).toBe('legacyDrive')
  })

  it('counts a sign-in that came back without an access token as a grant', () => {
    expect(grantKind(withoutAccess(accountDrive()))).toBe('accountDrive')
  })

  it('leaves the account-only grant and Google’s refusals alone', () => {
    expect(grantKind({ access_token: 't', scope: 'openid email' })).toBe('other')
    expect(grantKind({ error: 'invalid_grant', scope: DRIVE })).toBe('other')
    expect(grantKind(undefined)).toBe('other')
  })

  it('reads the account from Google’s id_token, and nothing from a broken one', () => {
    expect(accountIn(accountDrive('sub-9'))).toBe('sub-9')
    expect(accountIn({ id_token: 'not-a-token' })).toBeUndefined()
    expect(accountIn({})).toBeUndefined()
  })
})

describe('what the shop says', () => {
  it('asks the shop about the key and activation, for this shop', async () => {
    const polar = shop(says('granted'))
    expect(await licenseStanding(ENV, licensed(), polar.send)).toBe('granted')
    expect(polar.asked[0]?.url).toBe('https://shop.test/v1/customer-portal/license-keys/validate')
    expect(polar.asked[0]?.body).toEqual({
      key: 'GREATBOOK-KEY-1',
      activation_id: 'activation-1',
      organization_id: 'shop-1',
    })
  })

  it('names the account Google granted for, over any account the app sent', async () => {
    const polar = shop(says('granted'))
    await licenseStanding(ENV, licensed({ google_sub: 'claimed' }), polar.send, 'sub-1')
    expect(polar.asked[0]?.body['conditions']).toEqual({ google_sub: 'sub-1' })
  })

  it('reads a withdrawn key, a key never sold, and another account’s activation as refused', async () => {
    expect(await licenseStanding(ENV, licensed(), shop(says('revoked')).send)).toBe('refused')
    expect(await licenseStanding(ENV, licensed(), shop(says('disabled')).send)).toBe('refused')
    expect(await licenseStanding(ENV, licensed(), shop(notFound()).send)).toBe('refused')
  })

  it('reads a shop that is down or unfamiliar as unknown, not refused', async () => {
    expect(await licenseStanding(ENV, licensed(), shop(new Error('offline')).send)).toBe('unknown')
    const down = new Response('busy', { status: 503 })
    expect(await licenseStanding(ENV, licensed(), shop(down).send)).toBe('unknown')
    const portal = new Response('<html>', { status: 200 })
    expect(await licenseStanding(ENV, licensed(), shop(portal).send)).toBe('unknown')
  })

  it('does not ask the shop when no license was sent', async () => {
    const polar = shop(says('granted'))
    expect(await licenseStanding(ENV, bare(), polar.send)).toBe('missing')
    expect(polar.asked).toHaveLength(0)
  })
})

describe('installs from before the one sign-in', () => {
  it('keep refreshing with no license, so nobody who has not updated is cut off', async () => {
    expect(
      await verdict(ENFORCING, 'refresh_token', legacyDrive(), bare(), shop(says('granted')).send),
    ).toBe('pass')
  })

  it('lose a refresh only for a license the shop refuses', async () => {
    const refused = shop(says('revoked'))
    expect(await verdict(ENFORCING, 'refresh_token', legacyDrive(), licensed(), refused.send)).toBe(
      'refuse',
    )
  })

  it('get no new Drive-only sign-in, because anything that could get one could skip the license', async () => {
    const code = new URLSearchParams({ grant_type: 'authorization_code' })
    expect(
      await verdict(
        ENFORCING,
        'authorization_code',
        legacyDrive(),
        code,
        shop(says('granted')).send,
      ),
    ).toBe('refuse')
  })
})

describe('the one sign-in, with the account', () => {
  it('hands Drive back for a license the shop grants for that account', async () => {
    const polar = shop(says('granted'))
    expect(
      await verdict(ENFORCING, 'refresh_token', accountDrive('sub-1'), licensed(), polar.send),
    ).toBe('pass')
    expect(polar.asked[0]?.body['conditions']).toEqual({ google_sub: 'sub-1' })
  })

  it('refuses a refresh with no license, or one made for another account', async () => {
    expect(
      await verdict(ENFORCING, 'refresh_token', accountDrive(), bare(), shop(says('granted')).send),
    ).toBe('refuse')
    expect(
      await verdict(ENFORCING, 'refresh_token', accountDrive(), licensed(), shop(notFound()).send),
    ).toBe('refuse')
  })

  it('refuses when Google’s answer names no account', async () => {
    const answer = accountDrive('sub-1', { id_token: undefined })
    expect(
      await verdict(ENFORCING, 'refresh_token', answer, licensed(), shop(says('granted')).send),
    ).toBe('refuse')
  })

  // A refresh may come back without an id_token. The account is then asked of Google with
  // the access token it carries, and is still never taken from the app.
  it('asks Google whose token it is when the answer has no id_token', async () => {
    const polar = shop(says('granted'))
    const google = shop(new Response(JSON.stringify({ sub: 'sub-5' }), { status: 200 }))
    const answer = accountDrive('ignored', { id_token: undefined })

    expect(
      await verdict(ENFORCING, 'refresh_token', answer, licensed(), polar.send, google.send),
    ).toBe('pass')
    expect(google.asked[0]?.url).toBe('https://openidconnect.googleapis.com/v1/userinfo')
    expect(polar.asked[0]?.body['conditions']).toEqual({ google_sub: 'sub-5' })
  })

  it('refuses when neither the answer nor Google names the account', async () => {
    const answer = accountDrive('ignored', { id_token: undefined })
    const google = shop(new Error('unreachable'))

    expect(
      await verdict(
        ENFORCING,
        'refresh_token',
        answer,
        licensed(),
        shop(says('granted')).send,
        google.send,
      ),
    ).toBe('refuse')
  })

  it('withholds the access token from a sign-in with no license, and keeps the rest', async () => {
    const code = new URLSearchParams({ grant_type: 'authorization_code' })
    const answer = accountDrive()
    expect(
      await verdict(ENFORCING, 'authorization_code', answer, code, shop(says('granted')).send),
    ).toBe('withhold')
    const kept = withoutAccess(answer)
    expect(kept).not.toHaveProperty('access_token')
    expect(kept).not.toHaveProperty('expires_in')
    expect(kept['refresh_token']).toBe('refresh-1')
    expect(kept['id_token']).toBe(answer.id_token)
  })

  it('hands Drive back when the shop cannot be asked', async () => {
    expect(
      await verdict(
        ENFORCING,
        'refresh_token',
        accountDrive(),
        licensed(),
        shop(new Error('x')).send,
      ),
    ).toBe('pass')
  })
})

describe('switches', () => {
  it('refuses nothing while not enforcing, and logs what it would have done', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    expect(
      await verdict(ENV, 'refresh_token', accountDrive(), bare(), shop(says('granted')).send),
    ).toBe('pass')
    const code = new URLSearchParams({ grant_type: 'authorization_code' })
    expect(
      await verdict(ENV, 'authorization_code', legacyDrive(), code, shop(says('granted')).send),
    ).toBe('pass')
    expect(log).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })

  it('refuses nothing with no shop configured', async () => {
    const polar = shop(says('revoked'))
    expect(
      await verdict(
        { ENFORCE_LICENSE: 'true' },
        'refresh_token',
        accountDrive(),
        bare(),
        polar.send,
      ),
    ).toBe('pass')
    expect(polar.asked).toHaveLength(0)
  })

  it('never checks a grant that is not Drive', async () => {
    const polar = shop(says('revoked'))
    const who = { access_token: 't', scope: 'openid email', id_token: idToken('s') }
    expect(await verdict(ENFORCING, 'refresh_token', who, bare(), polar.send)).toBe('pass')
    expect(polar.asked).toHaveLength(0)
  })
})
