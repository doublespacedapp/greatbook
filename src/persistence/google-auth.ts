import { ResultAsync, errAsync, okAsync } from 'neverthrow'

import { storage } from '@/copy'
import { DRIVE_SCOPE, googleClientId, tokenServiceUrl } from '@/premium/config'

import { PersistenceError } from './port'

// Getting permission to reach the teacher's Google Drive, and nothing else.
//
// One flow for both builds: the authorization code flow with PKCE, as RFC 8252 describes
// it for an installed application. The teacher is taken to Google's own sign-in page, Google
// sends a code back, and the code is traded for an access token and a refresh token. The
// refresh token is what makes every launch after the first silent: a token comes from it
// without the teacher seeing anything, from a timer as well as at startup.
//
// Google asks a client for its secret on every exchange and every refresh, and neither a
// page nor an installer can keep one, so the exchange goes through the token service in
// token-service/, which holds the two secrets and forwards to Google. The app sends only
// its client id; the worker adds the rest. PKCE is what protects the code itself: the
// verifier is made fresh for each sign-in and never leaves this app until the code is
// redeemed, which is what makes an intercepted code useless.
//
// What differs by platform is handed in. A browser leaves this page for Google's and
// comes back to it with the code in the address, so the sign-in finishes on the next load
// (finishBrowserSignIn); the desktop app takes a port on this machine, hands the teacher
// to their real browser, and reads the code off that port (desktop-google-auth.ts). Where
// the refresh token is kept and how the exchange is sent differ the same way.
//
// Everything above this takes a token as a function that may fail, so no other file has
// to know that Google is involved.

export type AccessToken = {
  value: string
  expiresAt: number
}

export type GoogleAuth = {
  // Whether Drive can be offered here at all: false with no client id or no token service
  // configured. Nothing is loaded and nothing can be blocked, so the answer is final.
  available: () => boolean
  // The same question, for the one caller that wants to wait on it. Nothing to settle on
  // either platform, so this answers at once. Whether Google will actually sign the
  // teacher in is a different question, and the answer to it is a sign-in.
  ready: () => Promise<boolean>
  // A token without asking the teacher anything: the one in hand, or one refreshed through
  // the token service, or a failure. Never shows anything, so it is safe at startup and on
  // every beat. This is the ordinary case on every launch after the first.
  silentToken: () => ResultAsync<AccessToken, PersistenceError>
  // The same, and when there is nothing to refresh, Google's own sign-in. In a browser
  // that leaves this page and the promise never settles; the sign-in finishes on the next
  // load. The desktop app opens the teacher's browser and waits. Either way it is called
  // from something the teacher clicked.
  //
  // resume is whatever the caller wants back once a browser sign-in has finished, read
  // off the finished record afterwards: see takeFinishedSignIn.
  requestToken: (options?: { resume?: string }) => ResultAsync<AccessToken, PersistenceError>
  // Drops the access token, so the next ask refreshes rather than handing back the one
  // Google has just refused. The refresh token stays: if Google has withdrawn the grant,
  // the refresh says so and is what throws the refresh token away.
  forgetToken: () => void
  // The teacher saying they are done with this Google account. The refresh token goes with
  // the access token, so nothing is kept for the next launch to sign in with, and the
  // next sign-in asks which account because every sign-in here does.
  //
  // Local only: nothing is revoked with Google, and the teacher's own account page is
  // still where an app's access is taken away for good.
  signOut: () => Promise<void>
}

// Where the refresh token is kept between launches, which differs by platform.
export type HeldRefreshToken = {
  read: () => Promise<string | undefined>
  write: (token: string) => Promise<void>
  clear: () => Promise<void>
}

// What a sign-in needs to take the teacher to Google and bring back what Google said.
export type AuthorizeAsk = {
  verifier: string
  state: string
  scope: string
  resume?: string
  // Google's address, given the one Google should send the teacher back to. Asked for
  // rather than handed in, because only the platform knows where back is: this page, or
  // a port it has just opened.
  urlFor: (redirectUri: string) => string
}

// What came back, and where it was sent to, because the exchange has to name the same
// redirect_uri Google was given.
export type AuthorizeAnswer = { query: URLSearchParams; redirectUri: string }

// Sends the exchange to the token service and answers with what it said, parsed. Rejects
// when it could not be reached or did not answer in JSON.
export type SendExchange = (body: URLSearchParams) => Promise<unknown>

// The license this computer holds, sent with every refresh so the token service can ask
// the shop about it before handing back access to Drive. Plain fields rather than the
// premium store's own type, so nothing here depends on how a license is kept.
export type LicenseProof = {
  key: string
  activationId: string
  // Google's account id, when the license is bound to one.
  googleSub?: string
}

// What the token service answers when the shop turned the license down. Must match
// LICENSE_NOT_ACCEPTED in token-service/license.js.
export const LICENSE_NOT_ACCEPTED = 'license_not_accepted'

export type GoogleAuthDeps = {
  clientId?: string
  // Read at each refresh, because a license can be added or removed while the app is open.
  license?: () => LicenseProof | undefined
  scope?: string
  tokenServiceUrl?: string
  clock?: () => number
  held?: HeldRefreshToken
  send?: SendExchange
  authorize?: (ask: AuthorizeAsk) => Promise<AuthorizeAnswer>
  // How a browser leaves for Google. Tests only; the default sets the page's address.
  navigate?: (url: string) => void
}

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'

// Treated as expired early, so a token is never handed out with so little left that the
// upload it was fetched for outlives it.
export const EXPIRY_MARGIN_MS = 5 * 60_000

// Where a browser keeps the refresh token: localStorage, so it outlives the tab.
//
// Written down on purpose, where the access token never was. The desktop app has always
// kept one in its own folder, and the alternative in a browser was a sign-in on every
// launch -- which is what the app used to ask. It is a credential, and the thing that
// bounds it is the scope: drive.file reaches only the files this app made, and a teacher
// who shares a computer signs out, which clears it.
//
// One per scope. Reaching Drive and knowing which account this is are asked for
// separately, and one key for both let each overwrite the other's token.
const REFRESH_KEY = 'greatbook-google-refresh'

export function refreshTokensIn(scope: string): HeldRefreshToken {
  const key = scope === DRIVE_SCOPE ? REFRESH_KEY : `${REFRESH_KEY} ${scope}`
  return {
    read: () => {
      try {
        const found = localStorage.getItem(key)
        return Promise.resolve(found === null || found === '' ? undefined : found)
      } catch {
        // A browser refusing site storage, which is the same as having no token: the
        // teacher is asked to sign in, and asked again on the next launch.
        return Promise.resolve(undefined)
      }
    },
    write: (token) => {
      try {
        localStorage.setItem(key, token)
      } catch {
        // Not being able to keep it costs the teacher one sign-in on the next launch.
      }
      return Promise.resolve()
    },
    clear: () => {
      try {
        localStorage.removeItem(key)
      } catch {
        // Already gone, or never there.
      }
      return Promise.resolve()
    },
  }
}

// The sign-in a browser is in the middle of, kept across the round trip to Google.
//
// sessionStorage, because the trip is a navigation of this tab and back: the page is
// unloaded and loaded again, so a variable would not survive it, and a closed tab has no
// sign-in to finish.
const PENDING_KEY = 'greatbook-google-pending'

type Pending = {
  verifier: string
  state: string
  scope: string
  redirectUri: string
  resume?: string
}

function readPending(): Pending | undefined {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY)
    if (raw === null) return undefined
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object') return undefined
    const { verifier, state, scope, redirectUri, resume } = parsed as Record<string, unknown>
    if (
      typeof verifier !== 'string' ||
      typeof state !== 'string' ||
      typeof scope !== 'string' ||
      typeof redirectUri !== 'string'
    ) {
      return undefined
    }
    return {
      verifier,
      state,
      scope,
      redirectUri,
      ...(typeof resume === 'string' ? { resume } : {}),
    }
  } catch {
    return undefined
  }
}

function writePending(pending: Pending | undefined): void {
  try {
    if (pending === undefined) sessionStorage.removeItem(PENDING_KEY)
    else sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // Then the sign-in cannot be finished when the teacher comes back, and reads as
    // unconfirmed. Nothing else is affected.
  }
}

// A sign-in that has just finished, left for whoever started it. The license panel reads
// its own back off this to carry on with the key the teacher had pasted.
const FINISHED_KEY = 'greatbook-google-finished'

type Finished = { scope: string; resume?: string }

function writeFinished(finished: Finished): void {
  try {
    sessionStorage.setItem(FINISHED_KEY, JSON.stringify(finished))
  } catch {
    // The sign-in still happened; only what was being done when it started is lost.
  }
}

// What was being done when the sign-in for this scope started, taken once.
export function takeFinishedSignIn(scope: string): { resume?: string } | undefined {
  try {
    const raw = sessionStorage.getItem(FINISHED_KEY)
    if (raw === null) return undefined
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object') return undefined
    const { scope: finishedScope, resume } = parsed as Record<string, unknown>
    if (finishedScope !== scope) return undefined
    sessionStorage.removeItem(FINISHED_KEY)
    return typeof resume === 'string' ? { resume } : {}
  } catch {
    return undefined
  }
}

const randomText = (bytes: number): string => {
  const raw = new Uint8Array(bytes)
  crypto.getRandomValues(raw)
  return base64Url(raw)
}

// Base64 without the characters a URL would have opinions about, which is what OAuth
// calls base64url and asks for in both halves of PKCE.
function base64Url(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// The challenge Google is given, from the verifier only this app ever sees.
async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

type TokenAnswer = {
  access_token?: string
  expires_in?: number
  refresh_token?: string
  error?: string
  error_description?: string
}

function asAnswer(raw: unknown): TokenAnswer {
  return raw !== null && typeof raw === 'object' ? raw : {}
}

const refused = (what: string): PersistenceError =>
  new PersistenceError('unavailable', what, [storage.signIn.nothingHappened])

// Whatever went wrong, said in a way a teacher can read, with what it really was kept on
// the end so a report of it is worth something. The promises below can all reject: the
// desktop shell answers a command that failed by rejecting, and so does a request that
// never reached the token service.
const wentWrong = (what: string) => (cause: unknown) =>
  new PersistenceError('unavailable', what, [
    cause instanceof Error ? cause.message : String(cause),
    storage.signIn.nothingHappened,
  ])

// The exchange, posted to the token service as a form and read back as JSON. Google's
// own refusals arrive this way too, as a status with a JSON body, and are read from the
// body; only an answer that is not JSON at all -- a network that dropped, something
// between here and the worker answering instead -- rejects.
//
// Given up on after EXCHANGE_MS, over the request and its body together. Opening the app
// waits on this when a copy is kept in Google Drive, and a request that is neither
// answered nor refused -- which is what some networks do to an address they do not
// know -- would otherwise hold the gradebook behind the opening screen for as long as
// the app stayed open. Giving up rejects, which reads as Google not being reachable: the
// copy on this computer opens and the one in Drive waits to be taken up.
export const EXCHANGE_MS = 15_000

export function exchangeThrough(
  sendWith: typeof globalThis.fetch,
  serviceUrl: string,
  ms: number = EXCHANGE_MS,
): SendExchange {
  return async (body) => {
    const giveUp = new AbortController()
    const timer = setTimeout(() => {
      giveUp.abort()
    }, ms)
    try {
      const answer = await sendWith(`${serviceUrl}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: giveUp.signal,
      })
      return (await answer.json()) as unknown
    } finally {
      clearTimeout(timer)
    }
  }
}

// What Google sent back, checked, and traded for tokens. Every branch but the last ends
// in a refusal, and the only question is which words the teacher reads: nothing is
// granted on the strength of a query alone.
function redeem(
  query: URLSearchParams,
  expected: { state: string; verifier: string; redirectUri: string },
  clientId: string,
  send: SendExchange,
): ResultAsync<TokenAnswer, PersistenceError> {
  // What went wrong first, before anything is checked, because Google echoes the state
  // on an error too and "could not be confirmed" would send a teacher who pressed Cancel
  // looking for a fault that is not there.
  const said = query.get('error')
  if (said !== null) {
    return errAsync(
      refused(said === 'access_denied' ? storage.signIn.declined : storage.signIn.didNotSignIn),
    )
  }
  // Something other than the request this app made came back. Refused rather than
  // trusted, which is the whole reason state is sent at all.
  if (query.get('state') !== expected.state) return errAsync(refused(storage.signIn.unconfirmed))
  const code = query.get('code')
  if (code === null) return errAsync(refused(storage.signIn.didNotSignIn))
  return ResultAsync.fromPromise(
    send(
      new URLSearchParams({
        client_id: clientId,
        code,
        code_verifier: expected.verifier,
        grant_type: 'authorization_code',
        redirect_uri: expected.redirectUri,
      }),
    ),
    wentWrong(storage.signIn.unreachableToFinish),
  ).map(asAnswer)
}

// A browser's way to Google: this page, sent there and back.
//
// The address Google sends the teacher back to is this page's own folder -- the app's
// root in dev, /greatbook/app/ on the site -- with index.html and any query taken off,
// because it has to match one of the addresses the client is registered with exactly.
// The promise never settles: the page is about to be unloaded, and the sign-in finishes
// in finishBrowserSignIn on the next load.
function browserAuthorize(navigate: (url: string) => void) {
  return (ask: AuthorizeAsk): Promise<AuthorizeAnswer> => {
    const redirectUri = new URL('.', location.href).href
    writePending({
      verifier: ask.verifier,
      state: ask.state,
      scope: ask.scope,
      redirectUri,
      ...(ask.resume === undefined ? {} : { resume: ask.resume }),
    })
    navigate(ask.urlFor(redirectUri))
    return new Promise<AuthorizeAnswer>(() => undefined)
  }
}

export function createGoogleAuth(deps: GoogleAuthDeps = {}): GoogleAuth {
  const clientId = deps.clientId ?? googleClientId()
  const serviceUrl = deps.tokenServiceUrl ?? tokenServiceUrl()
  const scope = deps.scope ?? DRIVE_SCOPE
  const now = deps.clock ?? (() => Date.now())
  const held = deps.held ?? refreshTokensIn(scope)
  const send: SendExchange =
    deps.send ?? ((body) => exchangeThrough(globalThis.fetch.bind(globalThis), serviceUrl)(body))
  const authorize =
    deps.authorize ??
    browserAuthorize(
      deps.navigate ??
        ((url) => {
          location.href = url
        }),
    )

  const license = deps.license ?? (() => undefined)

  const usable = clientId !== '' && serviceUrl !== ''
  let token: AccessToken | undefined
  // Refusals that came from the license rather than from Google, which a fresh sign-in
  // would not fix and so must not lead to one.
  const licenseRefusals = new WeakSet<PersistenceError>()

  const keep = (answer: TokenAnswer): ResultAsync<AccessToken, PersistenceError> => {
    if (typeof answer.access_token !== 'string') {
      return errAsync(
        refused(answer.error_description ?? answer.error ?? storage.signIn.didNotSignIn),
      )
    }
    const fresh: AccessToken = {
      value: answer.access_token,
      expiresAt: now() + (answer.expires_in ?? 3600) * 1000,
    }
    token = fresh
    // Only when Google sent one. A refresh answers with a token and no new refresh
    // token, and writing undefined over the one we have would mean signing in again on
    // the next launch for no reason.
    if (typeof answer.refresh_token === 'string' && answer.refresh_token !== '') {
      return ResultAsync.fromSafePromise(held.write(answer.refresh_token)).map(() => fresh)
    }
    return okAsync(fresh)
  }

  // A token from the refresh token, which asks the teacher nothing and shows them
  // nothing.
  const fromHeld = (): ResultAsync<AccessToken, PersistenceError> =>
    ResultAsync.fromSafePromise(held.read()).andThen((refreshToken) => {
      if (refreshToken === undefined) return errAsync(refused(storage.signIn.toKeepACopy))
      const proof = license()
      return ResultAsync.fromPromise(
        send(
          new URLSearchParams({
            client_id: clientId,
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            ...(proof === undefined
              ? {}
              : {
                  license_key: proof.key,
                  activation_id: proof.activationId,
                  ...(proof.googleSub === undefined ? {} : { google_sub: proof.googleSub }),
                }),
          }),
        ),
        wentWrong(storage.signIn.unreachable),
      ).andThen((raw) => {
        const answer = asAnswer(raw)
        // The shop turned the license down, which is not Google withdrawing the sign-in:
        // the refresh token is kept, so a teacher who sorts out their key in Settings is
        // not also asked to sign in again.
        if (answer.error === LICENSE_NOT_ACCEPTED) {
          const refusal = refused(storage.drive.keyNotAccepted)
          licenseRefusals.add(refusal)
          return errAsync(refusal)
        }
        // A refresh token Google will not accept any more, because consent was withdrawn
        // or it has been unused for months. Thrown away, so the next ask is a real
        // sign-in rather than the same refusal again.
        if (typeof answer.access_token !== 'string') {
          return ResultAsync.fromSafePromise(held.clear()).andThen(() =>
            errAsync(refused(storage.signIn.againToKeepACopy)),
          )
        }
        return keep(answer)
      })
    })

  return {
    available: () => usable,
    ready: () => Promise.resolve(usable),

    silentToken: () => {
      const fresh = token
      if (fresh !== undefined && fresh.expiresAt - EXPIRY_MARGIN_MS > now()) return okAsync(fresh)
      if (!usable) return errAsync(refused(storage.drive.notAvailable))
      return fromHeld()
    },

    requestToken: (options = {}) => {
      if (!usable) return errAsync(refused(storage.drive.notAvailable))

      // The refresh token first, because a teacher who is already signed in should not be
      // sent to Google to say so again. Only when there is nothing to refresh, or Google
      // has stopped accepting it, does this become a real sign-in.
      return fromHeld().orElse((problem) =>
        licenseRefusals.has(problem)
          ? errAsync(problem)
          : ResultAsync.fromPromise(
              (async () => {
                const verifier = randomText(48)
                const state = randomText(16)
                const challenge = await challengeFor(verifier)
                const answer = await authorize({
                  verifier,
                  state,
                  scope,
                  ...(options.resume === undefined ? {} : { resume: options.resume }),
                  urlFor: (redirectUri) =>
                    `${AUTHORIZE}?${new URLSearchParams({
                      client_id: clientId,
                      redirect_uri: redirectUri,
                      response_type: 'code',
                      scope,
                      code_challenge: challenge,
                      code_challenge_method: 'S256',
                      state,
                      // Asks for a refresh token, and asks Google to show the consent screen
                      // once so that it issues one. Without both, Google answers with an
                      // access token alone and the teacher signs in on every launch.
                      //
                      // select_account alongside it, so that a teacher who signed out to
                      // change accounts is asked which one. Costing nothing the rest of the
                      // time: this runs only when there is no refresh token kept, which is a
                      // first sign-in or the one straight after a sign-out.
                      access_type: 'offline',
                      prompt: 'consent select_account',
                    }).toString()}`,
                })
                return { ...answer, verifier, state }
              })(),
              // The desktop shell answers a command it could not carry out by rejecting, so
              // this is where "the port could not be opened" and "signing in took too long"
              // arrive.
              wentWrong(storage.signIn.didNotFinish),
            ).andThen(({ query, redirectUri, verifier, state }) =>
              redeem(query, { state, verifier, redirectUri }, clientId, send).andThen(keep),
            ),
      )
    },

    forgetToken: () => {
      token = undefined
    },

    signOut: async () => {
      token = undefined
      await held.clear()
    },
  }
}

export type FinishBrowserSignInDeps = {
  clientId?: string
  tokenServiceUrl?: string
  send?: SendExchange
  // The page's query, and how it is taken off the address. Tests only.
  search?: () => string
  stripQuery?: () => void
}

// The second half of a browser sign-in, run once on every load before anything asks for
// a token: Google sent the teacher back here with a code in the address, or with nothing,
// which is every ordinary load and answers at once.
//
// The code is traded for tokens against the sign-in this tab had pending, and the refresh
// token is kept under that sign-in's scope, so the startup that follows refreshes rather
// than asks. The query is taken off the address either way, so a reload does not try to
// redeem the same code twice. What fails here is said once by whoever called it, and the
// screen that asks for a sign-in reappears by itself because nothing was kept.
export function finishBrowserSignIn(
  deps: FinishBrowserSignInDeps = {},
): ResultAsync<void, PersistenceError> {
  const search = deps.search ?? (() => location.search)
  const query = new URLSearchParams(search())
  if (!query.has('code') && !query.has('error')) return okAsync(undefined)

  const strip =
    deps.stripQuery ??
    (() => {
      history.replaceState(history.state, '', `${location.pathname}${location.hash}`)
    })
  const pending = readPending()
  writePending(undefined)
  strip()
  // A code with no sign-in behind it: a link opened in another tab, or a sign-in this tab
  // has already finished. Refused, which is the same answer a wrong state gets.
  if (pending === undefined) return errAsync(refused(storage.signIn.unconfirmed))

  const clientId = deps.clientId ?? googleClientId()
  const send =
    deps.send ??
    exchangeThrough(globalThis.fetch.bind(globalThis), deps.tokenServiceUrl ?? tokenServiceUrl())
  return redeem(query, pending, clientId, send).andThen((answer) => {
    const refreshToken = answer.refresh_token
    // Without a refresh token nothing can be kept, and the access token alone would be
    // a sign-in that lasts an hour, which is what this flow replaced.
    if (typeof refreshToken !== 'string' || refreshToken === '') {
      return errAsync(
        refused(answer.error_description ?? answer.error ?? storage.signIn.didNotSignIn),
      )
    }
    return ResultAsync.fromSafePromise(refreshTokensIn(pending.scope).write(refreshToken)).map(
      () => {
        writeFinished({
          scope: pending.scope,
          ...(pending.resume === undefined ? {} : { resume: pending.resume }),
        })
      },
    )
  })
}
