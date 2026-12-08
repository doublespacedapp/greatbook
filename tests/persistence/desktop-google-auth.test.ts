import { beforeEach, describe, expect, it } from 'vitest'

import { type LicenseProof, type SignedInAccount, createDesktopGoogleAuth } from '@/persistence'
import { GOOGLE_SCOPE } from '@/premium/config'

// Signing in to Google from the desktop app.
//
// Google refuses to sign anyone in inside an application's own window, so this flow hands
// the teacher to their real browser and waits for a code to come back to a port on this
// machine. Every part of that is handed in below -- the port, the callback, the exchange,
// and where the refresh token is kept -- so the rules are tested without a browser
// opening, a socket binding, or Google answering.

const CLIENT = 'desktop-client.apps.googleusercontent.com'
const SERVICE = 'https://tokens.test'

type Asked = { address: string; body: URLSearchParams }

function fakeGoogle(
  options: {
    answers?: readonly Record<string, unknown>[]
    callbackQuery?: (address: string) => string
    refreshToken?: string
    account?: SignedInAccount
    license?: () => LicenseProof | undefined
  } = {},
) {
  const asked: Asked[] = []
  const held = { value: options.refreshToken }
  const kept: { account: SignedInAccount | undefined } = { account: options.account }
  const answers = [...(options.answers ?? [])]

  const auth = createDesktopGoogleAuth({
    clientId: CLIENT,
    tokenServiceUrl: SERVICE,
    listen: () => Promise.resolve(4321),
    awaitCallback: (address) => {
      asked.push({ address, body: new URLSearchParams() })
      const query =
        options.callbackQuery?.(address) ??
        // Google answers to the port it was given, with the state it was sent.
        `code=the-code&state=${new URLSearchParams(address.split('?')[1] ?? '').get('state') ?? ''}`
      return Promise.resolve(query)
    },
    exchange: (body) => {
      asked.push({ address: 'exchange', body })
      return Promise.resolve(answers.shift() ?? { error: 'invalid_grant' })
    },
    held: {
      read: () => Promise.resolve(held.value),
      write: (token) => {
        held.value = token
        return Promise.resolve()
      },
      clear: () => {
        held.value = undefined
        return Promise.resolve()
      },
    },
    account: {
      read: () => Promise.resolve(kept.account),
      write: (account) => {
        kept.account = account
        return Promise.resolve()
      },
      clear: () => {
        kept.account = undefined
        return Promise.resolve()
      },
    },
    ...(options.license === undefined ? {} : { license: options.license }),
  })

  return { auth, asked, held, kept }
}

const aToken = (over: Record<string, unknown> = {}) => ({
  access_token: 'token-1',
  expires_in: 3600,
  ...over,
})

describe('signing in to Google from the desktop app', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('is not on offer without a client id', async () => {
    const auth = createDesktopGoogleAuth({ clientId: '' })
    expect(auth.available()).toBe(false)
    expect(await auth.ready()).toBe(false)
    expect((await auth.silentToken()).isErr()).toBe(true)
  })

  it('sends the teacher to their own browser, and to the port it was given', async () => {
    const { auth, asked } = fakeGoogle({ answers: [aToken({ refresh_token: 'refresh-1' })] })

    expect((await auth.requestToken())._unsafeUnwrap().value).toBe('token-1')

    const opened = new URLSearchParams(asked[0]?.address.split('?')[1] ?? '')
    expect(asked[0]?.address.startsWith('https://accounts.google.com/')).toBe(true)
    expect(opened.get('redirect_uri')).toBe('http://127.0.0.1:4321')
    expect(opened.get('response_type')).toBe('code')
    expect(opened.get('client_id')).toBe(CLIENT)
  })

  it('proves it holds the verifier rather than shipping a secret', async () => {
    // An installed application cannot keep a secret -- anyone can unzip it -- so the
    // exchange is protected by PKCE, and the secret Google asks for anyway is added by the
    // token service. Google is sent a hash of something only this run knows, and the
    // thing itself is only sent when the code is redeemed.
    const { auth, asked } = fakeGoogle({ answers: [aToken()] })

    await auth.requestToken()

    const opened = new URLSearchParams(asked[0]?.address.split('?')[1] ?? '')
    expect(opened.get('code_challenge_method')).toBe('S256')
    const challenge = opened.get('code_challenge')
    expect(challenge).toBeTruthy()

    const exchanged = asked.find((one) => one.address === 'exchange')?.body
    expect(exchanged?.get('grant_type')).toBe('authorization_code')
    expect(exchanged?.get('code')).toBe('the-code')
    expect(exchanged?.get('redirect_uri')).toBe('http://127.0.0.1:4321')
    expect(exchanged?.get('client_id')).toBe(CLIENT)
    expect(exchanged?.has('client_secret')).toBe(false)
    // The verifier is sent, and is not the challenge: the whole point is that Google only
    // ever saw the hash until now.
    const verifier = exchanged?.get('code_verifier')
    expect(verifier).toBeTruthy()
    expect(verifier).not.toBe(challenge)
  })

  it('asks Google for a refresh token, and keeps the one it is given', async () => {
    const { auth, asked, held } = fakeGoogle({
      answers: [aToken({ refresh_token: 'refresh-1' })],
    })

    await auth.requestToken()

    const opened = new URLSearchParams(asked[0]?.address.split('?')[1] ?? '')
    // Both are needed, or Google answers with an access token alone and the teacher is
    // sent out to a browser on every launch. select_account alongside consent, so that a
    // teacher who signed out to change accounts is asked which one they want.
    expect(opened.get('access_type')).toBe('offline')
    expect(opened.get('prompt')).toBe('consent select_account')
    expect(held.value).toBe('refresh-1')
  })

  it('gets a token afterwards without showing the teacher anything', async () => {
    // The ordinary case on every launch after the first, and the reason the desktop app
    // never has a window flash past the way the browser build did.
    const { auth, asked } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken({ access_token: 'token-2' })],
    })

    expect((await auth.silentToken())._unsafeUnwrap().value).toBe('token-2')

    // No browser was opened at all.
    expect(asked.filter((one) => one.address !== 'exchange')).toEqual([])
    const exchanged = asked[0]?.body
    expect(exchanged?.get('grant_type')).toBe('refresh_token')
    expect(exchanged?.get('refresh_token')).toBe('refresh-1')
  })

  it('does not write undefined over the refresh token it already has', async () => {
    // A refresh answers with an access token and no new refresh token. Keeping the old
    // one is what stops the next launch asking the teacher to sign in for no reason.
    const { auth, held } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken({ access_token: 'token-2' })],
    })

    await auth.silentToken()

    expect(held.value).toBe('refresh-1')
  })

  it('throws away a refresh token Google will not accept, so the next ask can work', async () => {
    // Consent withdrawn, or months unused. Kept, it would answer with the same refusal
    // for ever; thrown away, the next ask is a real sign-in.
    const { auth, held } = fakeGoogle({
      refreshToken: 'stale',
      answers: [{ error: 'invalid_grant' }],
    })

    expect((await auth.silentToken()).isErr()).toBe(true)
    expect(held.value).toBeUndefined()
  })

  it('does not send a signed-in teacher out to a browser again', async () => {
    const { auth, asked } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken({ access_token: 'token-2' })],
    })

    expect((await auth.requestToken())._unsafeUnwrap().value).toBe('token-2')

    expect(asked.filter((one) => one.address !== 'exchange')).toEqual([])
  })

  it('refuses a callback that does not carry the state it sent', async () => {
    // Something other than the request this app made called that port back. Refused
    // rather than trusted, which is the only reason state is sent at all.
    const { auth } = fakeGoogle({
      answers: [aToken()],
      callbackQuery: () => 'code=someone-elses&state=not-ours',
    })

    const asked = await auth.requestToken()

    expect(asked.isErr()).toBe(true)
    expect(asked._unsafeUnwrapErr().message).toContain('could not be confirmed')
  })

  it('says plainly when a teacher declined, rather than reporting a fault', async () => {
    // Google echoes the state on an error too, so this is what really arrives.
    const { auth } = fakeGoogle({
      callbackQuery: (address) =>
        `error=access_denied&state=${new URLSearchParams(address.split('?')[1] ?? '').get('state') ?? ''}`,
    })

    const asked = await auth.requestToken()

    expect(asked._unsafeUnwrapErr().message).toContain('declined')
  })

  it('says the same when the error arrives without a state to check', async () => {
    // Every branch here ends in a refusal, so which one is reached decides only which
    // words a teacher reads. Saying "could not be confirmed" to someone who pressed
    // Cancel would send them looking for a fault that is not there.
    const { auth } = fakeGoogle({ callbackQuery: () => 'error=access_denied' })

    expect((await auth.requestToken())._unsafeUnwrapErr().message).toContain('declined')
  })

  it('hands back the token it has rather than asking again for it', async () => {
    const { auth, asked } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken({ access_token: 'token-2' })],
    })
    await auth.silentToken()

    await auth.silentToken()

    // One exchange, not two: a token with an hour left on it is the answer.
    expect(asked).toHaveLength(1)
  })

  it('asks again once too little is left on the token to be worth handing out', async () => {
    let minutes = 0
    const held = { value: 'refresh-1' as string | undefined }
    const answers = [aToken({ access_token: 'first' }), aToken({ access_token: 'second' })]
    const auth = createDesktopGoogleAuth({
      clientId: CLIENT,
      tokenServiceUrl: SERVICE,
      clock: () => minutes * 60_000,
      exchange: () => Promise.resolve(answers.shift() ?? {}),
      held: {
        read: () => Promise.resolve(held.value),
        write: () => Promise.resolve(),
        clear: () => Promise.resolve(),
      },
    })

    expect((await auth.silentToken())._unsafeUnwrap().value).toBe('first')
    // Fifty-six minutes in, with an hour's token and a five minute margin.
    minutes = 56
    expect((await auth.silentToken())._unsafeUnwrap().value).toBe('second')
  })

  it('forgets the token in memory and refreshes for the next ask, keeping the refresh token', async () => {
    // What a 401 from Drive does. Google refusing an access token it issued is answered
    // by refreshing; only the refresh saying no throws the refresh token away.
    const { auth, held, asked } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken({ access_token: 'first' }), aToken({ access_token: 'second' })],
    })
    await auth.silentToken()

    auth.forgetToken()

    expect((await auth.silentToken())._unsafeUnwrap().value).toBe('second')
    expect(held.value).toBe('refresh-1')
    expect(asked.filter((one) => one.address !== 'exchange')).toEqual([])
  })

  // Signing out leaves nothing on disk for the next launch to sign in with, which is the
  // whole of what it has to do here: unlike the browser, a sign-in only happens when
  // there is no refresh token kept.
  it('leaves nothing behind when the teacher signs out', async () => {
    const { auth, held } = fakeGoogle({
      refreshToken: 'refresh-1',
      answers: [aToken()],
    })
    await auth.silentToken()

    await auth.signOut()

    expect(held.value).toBeUndefined()
  })
})

// An id_token naming an account, in the shape Google sends: three base64url parts.
const idToken = (sub: string, email = 'teacher@school.org') =>
  `header.${btoa(JSON.stringify({ sub, email })).replace(/=+$/, '')}.signature`

// The token service's answer to a sign-in for a teacher whose key the shop has not
// accepted: the sign-in and the account, without access to Drive.
const withheld = (sub = 'sub-1') => ({
  refresh_token: 'refresh-1',
  id_token: idToken(sub),
  scope: GOOGLE_SCOPE,
})

describe('the one sign-in, for Drive and the account together', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('asks Google for Drive and the account in one grant', async () => {
    const { auth, asked } = fakeGoogle({ answers: [withheld()] })

    await auth.account()

    const sentTo = asked.find((one) => one.address !== 'exchange')?.address ?? ''
    expect(new URLSearchParams(sentTo.split('?')[1]).get('scope')).toBe(GOOGLE_SCOPE)
  })

  // Redeeming a key: the teacher signs in before the shop has heard of them, so the token
  // service hands back no access to Drive. The account comes from Google's id_token, and
  // the sign-in is kept for Drive to use once the key is accepted.
  it('names the account and keeps the sign-in when Drive is held back', async () => {
    const { auth, held, kept } = fakeGoogle({ answers: [withheld('sub-7')] })

    const account = await auth.account()

    expect(account._unsafeUnwrap()).toEqual({ sub: 'sub-7', email: 'teacher@school.org' })
    expect(held.value).toBe('refresh-1')
    expect(kept.account?.sub).toBe('sub-7')
  })

  it('answers from what it kept, without asking Google again', async () => {
    const who = { sub: 'sub-1', email: 'teacher@school.org' }
    const { auth, asked } = fakeGoogle({ refreshToken: 'refresh-1', account: who })

    expect((await auth.account())._unsafeUnwrap()).toEqual(who)
    expect(asked).toEqual([])
  })

  // A sign-in from before the account was asked for: Drive alone, with no account kept.
  // Replaced by the one sign-in rather than answered with nobody.
  it('signs in again when it holds a sign-in but no account', async () => {
    const { auth, kept } = fakeGoogle({
      refreshToken: 'old-drive-only',
      answers: [withheld('sub-2')],
    })

    expect((await auth.account())._unsafeUnwrap().sub).toBe('sub-2')
    expect(kept.account?.sub).toBe('sub-2')
  })

  it('says the sign-in did not happen when Google named no account', async () => {
    const { auth } = fakeGoogle({ answers: [{ error: 'invalid_grant' }] })

    expect((await auth.account()).isErr()).toBe(true)
  })

  // Drive asked for with a key the shop does not accept. Said as the key, not as a
  // sign-in, and the sign-in is kept: signing in again would not fix the key.
  it('says the key was not accepted, and does not sign in again for it', async () => {
    const { auth, held, asked } = fakeGoogle({
      answers: [withheld(), { error: 'license_not_accepted' }],
    })

    const first = await auth.requestToken()
    expect(first._unsafeUnwrapErr().message).toContain('key was not accepted')
    expect(held.value).toBe('refresh-1')

    const signIns = asked.filter((one) => one.address !== 'exchange').length
    const second = await auth.requestToken()
    expect(second._unsafeUnwrapErr().message).toContain('key was not accepted')
    expect(asked.filter((one) => one.address !== 'exchange')).toHaveLength(signIns)
  })

  it('sends the license with the sign-in, so Drive can come with it', async () => {
    const { auth, asked } = fakeGoogle({
      answers: [aToken({ refresh_token: 'refresh-1', id_token: idToken('sub-1') })],
      license: () => ({ key: 'KEY-1', activationId: 'act-1', googleSub: 'sub-1' }),
    })

    await auth.requestToken()

    const exchanged = asked.find((one) => one.address === 'exchange')?.body
    expect(exchanged?.get('grant_type')).toBe('authorization_code')
    expect(exchanged?.get('license_key')).toBe('KEY-1')
    expect(exchanged?.get('activation_id')).toBe('act-1')
  })

  it('forgets the account along with the sign-in', async () => {
    const who = { sub: 'sub-1', email: 'teacher@school.org' }
    const { auth, kept } = fakeGoogle({ refreshToken: 'refresh-1', account: who })

    await auth.signOut()

    expect(kept.account).toBeUndefined()
  })
})
