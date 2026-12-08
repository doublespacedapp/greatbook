import { beforeEach, describe, expect, it } from 'vitest'

import {
  type LicenseProof,
  createGoogleAuth,
  exchangeThrough,
  finishBrowserSignIn,
  takeFinishedSignIn,
} from '@/persistence'
import { GOOGLE_SCOPE } from '@/premium/config'

// Signing in to Google from a browser.
//
// The page leaves for Google's sign-in and comes back with a code in its address, and the
// code is traded for tokens through the token service. Both halves are handed in below --
// where the page goes, what the service answers, what the address says on return -- so
// the rules are tested without a navigation, a worker, or Google answering.

const CLIENT_ID = 'test-client.apps.googleusercontent.com'
const SERVICE = 'https://tokens.test'
const REFRESH_KEY = 'greatbook-google-refresh'

type Asked = URLSearchParams

// The token service, standing still: answers in order, and keeps what it was sent.
function fakeService(answers: readonly (Record<string, unknown> | Error)[] = []) {
  const queue = [...answers]
  const asked: Asked[] = []
  return {
    asked,
    send: (body: URLSearchParams): Promise<unknown> => {
      asked.push(body)
      const next = queue.shift() ?? { error: 'invalid_grant' }
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    },
  }
}

const aToken = (over: Record<string, unknown> = {}) => ({
  access_token: 'token-1',
  expires_in: 3600,
  ...over,
})

function browser(
  options: {
    answers?: readonly (Record<string, unknown> | Error)[]
    scope?: string
    clock?: () => number
    clientId?: string
    serviceUrl?: string
    license?: () => LicenseProof | undefined
  } = {},
) {
  const service = fakeService(options.answers)
  const went: string[] = []
  const auth = createGoogleAuth({
    ...(options.license === undefined ? {} : { license: options.license }),
    clientId: options.clientId ?? CLIENT_ID,
    tokenServiceUrl: options.serviceUrl ?? SERVICE,
    ...(options.scope === undefined ? {} : { scope: options.scope }),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    send: service.send,
    navigate: (url) => {
      went.push(url)
    },
  })
  return { auth, service, went }
}

type Pending = Partial<{
  verifier: string
  state: string
  scope: string
  redirectUri: string
  resume: string
}>

const pending = (): Pending =>
  JSON.parse(sessionStorage.getItem('greatbook-google-pending') ?? '{}') as Pending

const openedParams = (url: string | undefined): URLSearchParams =>
  new URLSearchParams(url?.split('?')[1] ?? '')

// The page coming back from Google: what the address says, and what the exchange answers.
function comingBack(
  query: string,
  answers: readonly (Record<string, unknown> | Error)[] = [aToken({ refresh_token: 'refresh-1' })],
) {
  const service = fakeService(answers)
  let stripped = 0
  const finished = finishBrowserSignIn({
    clientId: CLIENT_ID,
    tokenServiceUrl: SERVICE,
    send: service.send,
    search: () => query,
    stripQuery: () => {
      stripped += 1
    },
  })
  return { finished, service, stripped: () => stripped }
}

// Until the page has left for Google. Hashing the verifier settles on a later turn than a
// single tick, so this waits for the navigation rather than for a number of ticks.
async function left(page: ReturnType<typeof browser>): Promise<void> {
  for (let tries = 0; page.went.length === 0 && tries < 100; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  if (page.went.length === 0) throw new Error('the page never left for Google')
}

// A sign-in this tab started, as the pending record left behind it.
async function started(options: { scope?: string; resume?: string } = {}) {
  const page = browser(options.scope === undefined ? {} : { scope: options.scope })
  void page.auth.requestToken(options.resume === undefined ? {} : { resume: options.resume })
  await left(page)
  const opened = openedParams(page.went[0])
  return { page, opened, state: opened.get('state') ?? '', verifier: pending().verifier ?? '' }
}

describe('signing in to Google from a browser', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('is not on offer without a client id or a token service', async () => {
    // Either one missing means a browser cannot hold a refresh token, so Drive is not
    // offered rather than offered and then failing.
    const withoutId = browser({ clientId: '' })
    expect(withoutId.auth.available()).toBe(false)
    expect(await withoutId.auth.ready()).toBe(false)
    expect((await withoutId.auth.silentToken()).isErr()).toBe(true)

    const withoutService = browser({ serviceUrl: '' })
    expect(withoutService.auth.available()).toBe(false)
    expect((await withoutService.auth.requestToken()).isErr()).toBe(true)
    expect(withoutService.went).toEqual([])
  })

  it('fails quietly when nothing is held, and never leaves the page for it', async () => {
    // What every beat and every startup asks. A page that left for Google on its own
    // would take the teacher's work with it.
    const page = browser()

    expect((await page.auth.silentToken()).isErr()).toBe(true)

    expect(page.went).toEqual([])
    expect(page.service.asked).toEqual([])
  })

  it('leaves for Google with a challenge, asking for a refresh token, and writes down the sign-in', async () => {
    const { page, opened, state } = await started()

    expect(page.went[0]?.startsWith('https://accounts.google.com/o/oauth2/v2/auth?')).toBe(true)
    expect(opened.get('client_id')).toBe(CLIENT_ID)
    expect(opened.get('response_type')).toBe('code')
    expect(opened.get('code_challenge_method')).toBe('S256')
    expect(opened.get('code_challenge')).toBeTruthy()
    // Both are needed, or Google answers with an access token alone and the teacher
    // signs in on every launch. select_account alongside consent, so that a teacher who
    // signed out to change accounts is asked which one they want.
    expect(opened.get('access_type')).toBe('offline')
    expect(opened.get('prompt')).toBe('consent select_account')
    // This page's own folder, which has to match the registered address exactly.
    expect(opened.get('redirect_uri')).toMatch(/\/$/)
    expect(opened.get('redirect_uri')).toBe(new URL('.', location.href).href)

    // What the next load needs to finish it. The verifier is never sent to Google here:
    // the challenge is its hash, and the thing itself goes only with the code.
    const kept = pending()
    expect(kept.state).toBe(state)
    expect(kept.verifier).toBeTruthy()
    expect(kept.verifier).not.toBe(opened.get('code_challenge'))
    expect(kept.redirectUri).toBe(opened.get('redirect_uri'))
    expect(page.service.asked).toEqual([])
  })

  it('finishes the sign-in on the way back: code and verifier for tokens, refresh token kept, address cleaned', async () => {
    const { state, verifier, opened } = await started()

    const back = comingBack(`?code=the-code&state=${state}`)
    expect((await back.finished).isOk()).toBe(true)

    const exchanged = back.service.asked[0]
    expect(exchanged?.get('grant_type')).toBe('authorization_code')
    expect(exchanged?.get('code')).toBe('the-code')
    expect(exchanged?.get('code_verifier')).toBe(verifier)
    expect(exchanged?.get('redirect_uri')).toBe(opened.get('redirect_uri'))
    expect(exchanged?.get('client_id')).toBe(CLIENT_ID)
    // The worker adds the secret; the page never holds one.
    expect(exchanged?.has('client_secret')).toBe(false)

    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    // A reload must not redeem the same code twice, and the sign-in is no longer pending.
    expect(back.stripped()).toBe(1)
    expect(sessionStorage.getItem('greatbook-google-pending')).toBeNull()
  })

  it('answers at once on an ordinary load, with nothing in the address', async () => {
    const back = comingBack('')
    expect((await back.finished).isOk()).toBe(true)
    expect(back.service.asked).toEqual([])
    expect(back.stripped()).toBe(0)
  })

  it('refuses a code that does not carry the state it sent', async () => {
    // Something other than the sign-in this tab started came back. Refused rather than
    // trusted, which is the whole reason state is sent at all.
    await started()

    const back = comingBack('?code=someone-elses&state=not-ours')
    const finished = await back.finished

    expect(finished._unsafeUnwrapErr().message).toContain('could not be confirmed')
    expect(back.service.asked).toEqual([])
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
  })

  it('refuses a code with no sign-in pending behind it', async () => {
    // A link opened in another tab, or a sign-in this tab has already finished.
    const back = comingBack('?code=the-code&state=whatever')
    const finished = await back.finished

    expect(finished._unsafeUnwrapErr().message).toContain('could not be confirmed')
    expect(back.stripped()).toBe(1)
  })

  it('says plainly when a teacher declined, rather than reporting a fault', async () => {
    const { state } = await started()

    const back = comingBack(`?error=access_denied&state=${state}`)

    expect((await back.finished)._unsafeUnwrapErr().message).toContain('declined')
    expect(back.service.asked).toEqual([])
  })

  it('says the service could not be reached when finishing the sign-in failed to reach it', async () => {
    const { state } = await started()

    const back = comingBack(`?code=the-code&state=${state}`, [new Error('offline')])

    expect((await back.finished)._unsafeUnwrapErr().message).toContain('could not be reached')
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
  })

  it('gets a token at startup from the refresh token, without leaving the page', async () => {
    // The ordinary case on every launch after the first, and the whole point: a browser
    // used to ask on every launch because it could keep nothing.
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({ answers: [aToken({ access_token: 'token-2' })] })

    expect((await page.auth.silentToken())._unsafeUnwrap().value).toBe('token-2')

    expect(page.went).toEqual([])
    const exchanged = page.service.asked[0]
    expect(exchanged?.get('grant_type')).toBe('refresh_token')
    expect(exchanged?.get('refresh_token')).toBe('refresh-1')
    expect(exchanged?.get('client_id')).toBe(CLIENT_ID)
  })

  it('does not send a signed-in teacher to Google again', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({ answers: [aToken({ access_token: 'token-2' })] })

    expect((await page.auth.requestToken())._unsafeUnwrap().value).toBe('token-2')

    expect(page.went).toEqual([])
  })

  it('does not write undefined over the refresh token it already has', async () => {
    // A refresh answers with an access token and no new refresh token. Keeping the old
    // one is what stops the next launch asking the teacher to sign in for no reason.
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({ answers: [aToken()] })

    await page.auth.silentToken()

    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
  })

  it('hands back the token it has rather than refreshing again for it', async () => {
    let minutes = 0
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({
      answers: [aToken({ access_token: 'first' }), aToken({ access_token: 'second' })],
      clock: () => minutes * 60_000,
    })

    expect((await page.auth.silentToken())._unsafeUnwrap().value).toBe('first')
    minutes = 10
    expect((await page.auth.silentToken())._unsafeUnwrap().value).toBe('first')
    expect(page.service.asked).toHaveLength(1)

    // Fifty-six minutes in, with an hour's token and a five minute margin: refreshed
    // from a timer, with nobody clicking anything.
    minutes = 56
    expect((await page.auth.silentToken())._unsafeUnwrap().value).toBe('second')
    expect(page.went).toEqual([])
  })

  it('throws away a refresh token Google will not accept, and says to sign in again', async () => {
    // Consent withdrawn, or months unused. Kept, it would answer with the same refusal
    // for ever; thrown away, the next ask is a real sign-in.
    localStorage.setItem(REFRESH_KEY, 'stale')
    const page = browser({ answers: [{ error: 'invalid_grant' }] })

    const asked = await page.auth.silentToken()

    expect(asked._unsafeUnwrapErr().message).toContain('Sign in to Google again')
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
  })

  it('sends the license this computer holds with a refresh', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({
      answers: [aToken()],
      license: () => ({ key: 'KEY-1', activationId: 'act-1', googleSub: 'sub-1' }),
    })

    await page.auth.silentToken()

    const sent = page.service.asked[0]
    expect(sent?.get('license_key')).toBe('KEY-1')
    expect(sent?.get('activation_id')).toBe('act-1')
    expect(sent?.get('google_sub')).toBe('sub-1')
  })

  it('sends no license fields when there is no license, or no account it is bound to', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const none = browser({ answers: [aToken()] })
    await none.auth.silentToken()
    expect(none.service.asked[0]?.has('license_key')).toBe(false)

    const unbound = browser({
      answers: [aToken()],
      license: () => ({ key: 'KEY-1', activationId: 'act-1' }),
    })
    await unbound.auth.silentToken()
    expect(unbound.service.asked[0]?.get('license_key')).toBe('KEY-1')
    expect(unbound.service.asked[0]?.has('google_sub')).toBe(false)
  })

  it('keeps the refresh token and does not send the teacher to Google when the key is refused', async () => {
    // A key the shop turned down is not a sign-in Google withdrew. Signing in again would
    // not fix it, and throwing the refresh token away would mean a second sign-in once
    // the key is sorted out.
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({
      answers: [{ error: 'license_not_accepted' }],
      license: () => ({ key: 'KEY-1', activationId: 'act-1' }),
    })

    const asked = await page.auth.requestToken()

    expect(asked._unsafeUnwrapErr().message).toContain('key was not accepted')
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(page.went).toEqual([])
  })

  it('says the service could not be reached, and keeps the refresh token for next time', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({ answers: [new Error('offline')] })

    const asked = await page.auth.silentToken()

    expect(asked._unsafeUnwrapErr().message).toContain('could not be reached')
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
  })

  it('keeps the refresh token for another scope apart from the one for Drive', async () => {
    // Knowing which account this is and reaching Drive are asked for separately. One key
    // for both let each overwrite the other's token.
    const { state } = await started({ scope: 'openid email' })
    expect(pending().scope).toBe('openid email')

    await comingBack(`?code=the-code&state=${state}`, [aToken({ refresh_token: 'who-1' })]).finished

    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
    expect(localStorage.getItem(`${REFRESH_KEY} openid email`)).toBe('who-1')

    // And the identity source refreshes from its own.
    const identity = browser({ scope: 'openid email', answers: [aToken({ access_token: 'who' })] })
    expect((await identity.auth.silentToken())._unsafeUnwrap().value).toBe('who')
    expect(identity.service.asked[0]?.get('refresh_token')).toBe('who-1')
  })

  it('hands back what was being done when the sign-in started, once, to its own scope', async () => {
    const { state } = await started({ scope: 'openid email', resume: 'GREATBOOK-ABCD-1234' })
    expect(pending().resume).toBe('GREATBOOK-ABCD-1234')

    await comingBack(`?code=the-code&state=${state}`).finished

    expect(takeFinishedSignIn('https://www.googleapis.com/auth/drive.file')).toBeUndefined()
    expect(takeFinishedSignIn('openid email')).toEqual({ resume: 'GREATBOOK-ABCD-1234' })
    expect(takeFinishedSignIn('openid email')).toBeUndefined()
  })

  it('leaves nothing to resume when the sign-in did not finish', async () => {
    const { state } = await started({ scope: 'openid email', resume: 'GREATBOOK-ABCD-1234' })

    await comingBack(`?error=access_denied&state=${state}`).finished

    expect(takeFinishedSignIn('openid email')).toBeUndefined()
  })

  it('forgets the token in hand and refreshes for the next ask, keeping the refresh token', async () => {
    // What a 401 from Drive does. Google refusing an access token it issued is answered
    // by refreshing; only the refresh saying no throws the refresh token away.
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({
      answers: [aToken({ access_token: 'first' }), aToken({ access_token: 'second' })],
    })
    await page.auth.silentToken()

    page.auth.forgetToken()

    expect((await page.auth.silentToken())._unsafeUnwrap().value).toBe('second')
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(page.went).toEqual([])
  })

  it('leaves nothing behind when the teacher signs out', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const page = browser({ answers: [aToken()] })
    await page.auth.silentToken()

    await page.auth.signOut()

    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
    expect((await page.auth.silentToken()).isErr()).toBe(true)
    // The next sign-in is a real one, and it asks which account: see the prompt above.
    void page.auth.requestToken()
    await left(page)
    expect(openedParams(page.went[0]).get('prompt')).toContain('select_account')
  })
})

describe('the token service when it never answers', () => {
  // What some networks do to an address they do not know: neither an answer nor a
  // refusal. Opening the app waits on this request, so it has to end by itself.
  it('gives up on a request that is never answered', async () => {
    const neverAnswers = ((_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })) as typeof globalThis.fetch
    const send = exchangeThrough(neverAnswers, SERVICE, 20)
    await expect(send(new URLSearchParams({ grant_type: 'refresh_token' }))).rejects.toThrow(
      'aborted',
    )
  })

  it('passes on an answer that arrives in time', async () => {
    const answers = (() =>
      Promise.resolve(new Response(JSON.stringify(aToken())))) as typeof globalThis.fetch
    const send = exchangeThrough(answers, SERVICE, 20)
    await expect(send(new URLSearchParams())).resolves.toEqual(aToken())
  })
})

describe('the one sign-in, from a browser', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  const idToken = (sub: string) =>
    `header.${btoa(JSON.stringify({ sub, email: 'teacher@school.org' })).replace(/=+$/, '')}.sig`

  // The sign-in comes back to the page with the account in Google's id_token, and with no
  // access to Drive when the token service held it back. Both the sign-in and the account
  // are kept, so the panel that started it reads the account back without asking again.
  it('keeps the account Google named beside the sign-in', async () => {
    const { state } = await started()

    const back = comingBack(`?code=the-code&state=${state}`, [
      { refresh_token: 'refresh-1', id_token: idToken('sub-3') },
    ])
    ;(await back.finished)._unsafeUnwrap()

    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(JSON.parse(localStorage.getItem(`${REFRESH_KEY} account`) ?? '{}')).toEqual({
      sub: 'sub-3',
      email: 'teacher@school.org',
    })

    const page = browser()
    expect((await page.auth.account())._unsafeUnwrap().sub).toBe('sub-3')
    expect(page.went).toEqual([])
  })

  // Installs from before held Drive alone in the same place. The one sign-in reads it, so
  // a teacher who already turned Drive on is not asked to sign in again by updating.
  it('keeps the sign-in from before the account was asked for in the same place', async () => {
    localStorage.setItem(REFRESH_KEY, 'old-drive-only')
    const page = browser({ answers: [aToken()] })

    expect((await page.auth.silentToken()).isOk()).toBe(true)
    expect(page.service.asked[0]?.get('refresh_token')).toBe('old-drive-only')
  })

  it('asks Google for Drive and the account in one grant', async () => {
    const { opened } = await started()

    expect(opened.get('scope')).toBe(GOOGLE_SCOPE)
  })
})
