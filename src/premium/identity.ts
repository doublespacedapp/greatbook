import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import { z } from 'zod'

import { fetch as throughRust } from '@tauri-apps/plugin-http'

import {
  type GoogleAuth,
  createDesktopGoogleAuth,
  createGoogleAuth,
  runningInDesktopApp,
  takeFinishedSignIn,
  tokensIn,
} from '@/persistence'

import type { GoogleAccount, LicenseProblem } from './license'

// Which Google account this is, asked for on its own.
//
// The app has never known this before: it reaches Drive with the drive.file scope and
// learns nothing about the teacher from it. A license has to be tied to something, and
// the account is the only thing that is the same teacher on two computers.
//
// A second, independent grant rather than the Drive one widened. Google's authorization
// is incremental, so the two never touch, and that buys two things worth having: no
// teacher who has already turned on Drive is asked to consent to anything again, and a
// teacher who bought the app for Classroom import is never asked about their Drive.
//
// Asked for once, from a click, when a key is redeemed. Never at launch: the license
// records the account it was tied to, and nothing about a later launch needs Google to
// confirm it.
//
// In a browser the sign-in leaves this page for Google's and comes back to it, so the
// panel that asked is drawn afresh afterwards. What it was doing goes with the sign-in
// and comes back with it: see resume on askWho, and signInJustFinished.

// The only scope, and the reason this stays an ordinary sign-in. Non-sensitive, so
// Google asks for no security assessment and applies no cap on how many teachers may
// use it -- the same reason the Drive scope stays at drive.file.
export const IDENTITY_SCOPE = 'openid email'

const USERINFO = 'https://www.googleapis.com/oauth2/v3/userinfo'

// Where the desktop keeps this grant's refresh token. Beside Drive's rather than in it:
// see tokensIn.
const IDENTITY_TOKEN_FILE = 'google-who.json'

export type IdentitySource = {
  // Whether an account can be asked for here at all. False with no client id or no
  // token service configured.
  available: () => boolean
  // Google's own sign-in, or the account already signed in to, silently. Called from
  // something the teacher clicked. resume is whatever the caller wants back once a
  // browser sign-in has come back to the page: the key the teacher had pasted.
  askWho: (resume?: string) => ResultAsync<GoogleAccount, LicenseProblem>
  forget: () => void
  // Whether a browser sign-in for this grant has just come back to the page, with what
  // was handed to askWho when it left. Answered once, so a second look says nothing.
  signInJustFinished: () => { resume?: string } | undefined
}

// Only the parts of Google's answer this app uses. sub missing is a failure rather than
// an empty account: a license tied to nothing would be a license that can never be
// checked against anything.
const UserInfo = z.object({
  sub: z.string().min(1),
  email: z.string().min(3),
})

export type IdentityDeps = {
  auth?: GoogleAuth
  fetch?: typeof globalThis.fetch
}

function whoFrom(
  auth: GoogleAuth,
  send: typeof globalThis.fetch,
  resume: string | undefined,
): ResultAsync<GoogleAccount, LicenseProblem> {
  return (
    auth
      .requestToken(resume === undefined ? {} : { resume })
      // A sign-in that did not happen. The teacher declined, or a district blocks
      // Google: either way there is no account to tie a key to, which is the same state
      // as not having tried, and the panel says the same thing about both.
      .mapErr((): LicenseProblem => ({ kind: 'notSignedIn' }))
      .andThen((token) =>
        ResultAsync.fromPromise(
          send(USERINFO, { headers: { Authorization: `Bearer ${token.value}` } }).then(
            async (answer) => ({ ok: answer.ok, text: await answer.text() }),
          ),
          (cause): LicenseProblem => ({
            kind: 'unreachable',
            detail: cause instanceof Error ? cause.message : 'could not reach Google',
          }),
        ).andThen((answer) => {
          if (!answer.ok) {
            return errAsync<GoogleAccount, LicenseProblem>({
              kind: 'unreachable',
              detail: 'Google would not say which account this is',
            })
          }
          let body: unknown
          try {
            body = JSON.parse(answer.text)
          } catch {
            body = undefined
          }
          const parsed = UserInfo.safeParse(body)
          if (!parsed.success) {
            return errAsync<GoogleAccount, LicenseProblem>({
              kind: 'unreachable',
              detail: 'Google answered in a shape this app does not know',
            })
          }
          return okAsync<GoogleAccount, LicenseProblem>({
            sub: parsed.data.sub,
            email: parsed.data.email,
          })
        }),
      )
  )
}

export function createIdentitySource(deps: IdentityDeps = {}): IdentitySource {
  const auth =
    deps.auth ??
    (runningInDesktopApp()
      ? createDesktopGoogleAuth({
          scope: IDENTITY_SCOPE,
          held: tokensIn(IDENTITY_TOKEN_FILE),
        })
      : createGoogleAuth({ scope: IDENTITY_SCOPE }))
  // The desktop reaches Google through Rust for the same reason every Drive request
  // does: a page served from the app's own protocol is a foreign origin to Google.
  const send =
    deps.fetch ?? (runningInDesktopApp() ? throughRust : globalThis.fetch.bind(globalThis))

  return {
    available: () => auth.available(),
    askWho: (resume) => whoFrom(auth, send, resume),
    forget: () => {
      auth.forgetToken()
    },
    // Nothing is ever written for the desktop, whose sign-in waits in place.
    signInJustFinished: () => takeFinishedSignIn(IDENTITY_SCOPE),
  }
}
