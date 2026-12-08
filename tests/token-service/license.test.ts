import { describe, expect, it, vi } from 'vitest'

import {
  type LicenseEnv,
  type Send,
  licenseStanding,
  mayHandBack,
  reachesDrive,
} from '../../token-service/license.js'

// The token service's license check, without a Cloudflare runtime or the shop.
//
// The shop is a stand-in that answers one response and keeps what it was asked, so each
// case states what the shop said and what the worker did with it.

const DRIVE = 'https://www.googleapis.com/auth/drive.file'
const ENV: LicenseEnv = { POLAR_ORG_ID: 'shop-1', POLAR_API: 'https://shop.test' }

const licensed = (over: Record<string, string> = {}) =>
  new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: 'refresh-1',
    license_key: 'GREATBOOK-KEY-1',
    activation_id: 'activation-1',
    ...over,
  })

function shop(answer: Response | Error) {
  const asked: { url: string; body: Record<string, unknown> }[] = []
  const send: Send = (url, init) => {
    asked.push({ url, body: JSON.parse(init.body as string) as Record<string, unknown> })
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  }
  return { asked, send }
}

const says = (status: string) => new Response(JSON.stringify({ status }), { status: 200 })

describe('which tokens are checked', () => {
  it('checks a token Google granted for Drive', () => {
    expect(reachesDrive({ access_token: 't', scope: `openid ${DRIVE}` })).toBe(true)
  })

  it('leaves the account-only sign-in alone, because buying a key needs it', () => {
    expect(reachesDrive({ access_token: 't', scope: 'openid email' })).toBe(false)
  })

  it('leaves an answer without a token alone, so Google’s own refusals pass through', () => {
    expect(reachesDrive({ error: 'invalid_grant', scope: DRIVE })).toBe(false)
    expect(reachesDrive(undefined)).toBe(false)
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

  it('sends the account condition when the license is bound to one', async () => {
    const polar = shop(says('granted'))
    await licenseStanding(ENV, licensed({ google_sub: 'sub-1' }), polar.send)
    expect(polar.asked[0]?.body['conditions']).toEqual({ google_sub: 'sub-1' })
  })

  it('reads a withdrawn key and a key the shop never sold as refused', async () => {
    expect(await licenseStanding(ENV, licensed(), shop(says('revoked')).send)).toBe('refused')
    expect(await licenseStanding(ENV, licensed(), shop(says('disabled')).send)).toBe('refused')
    const notFound = new Response('{}', { status: 404 })
    expect(await licenseStanding(ENV, licensed(), shop(notFound).send)).toBe('refused')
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
    const bare = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'r' })
    expect(await licenseStanding(ENV, bare, polar.send)).toBe('missing')
    expect(polar.asked).toHaveLength(0)
  })
})

describe('whether the token goes back', () => {
  const bare = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'r' })
  const enforcing: LicenseEnv = { ...ENV, ENFORCE_LICENSE: 'true' }

  it('refuses a missing or refused license when enforcing', async () => {
    expect(await mayHandBack(enforcing, bare, shop(says('granted')).send)).toBe(false)
    expect(await mayHandBack(enforcing, licensed(), shop(says('revoked')).send)).toBe(false)
  })

  it('hands back a granted license, and one the shop could not be asked about', async () => {
    expect(await mayHandBack(enforcing, licensed(), shop(says('granted')).send)).toBe(true)
    expect(await mayHandBack(enforcing, licensed(), shop(new Error('x')).send)).toBe(true)
  })

  it('refuses nothing while not enforcing, so older installs keep working', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    expect(await mayHandBack(ENV, bare, shop(says('granted')).send)).toBe(true)
    expect(await mayHandBack(ENV, licensed(), shop(says('revoked')).send)).toBe(true)
    expect(log).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })

  it('refuses nothing with no shop configured', async () => {
    const polar = shop(says('revoked'))
    expect(await mayHandBack({ ENFORCE_LICENSE: 'true' }, licensed(), polar.send)).toBe(true)
    expect(polar.asked).toHaveLength(0)
  })
})
