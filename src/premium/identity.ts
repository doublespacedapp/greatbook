import type { ResultAsync } from 'neverthrow'

import {
  type GoogleAuth,
  createDesktopGoogleAuth,
  createGoogleAuth,
  refreshTokensIn,
  runningInDesktopApp,
  takeFinishedSignIn,
  tokensIn,
} from '@/persistence'

import { GOOGLE_SCOPE } from './config'
import type { GoogleAccount, LicenseProblem } from './license'

// Which Google account this is, for tying a key to it.
//
// Asked for with the same sign-in that reaches Drive (GOOGLE_SCOPE), so a teacher signs in
// once: the key is tied to the account Google names, and Drive is there after the app
// reopens without a second sign-in. The account comes from Google's id_token rather than a
// request made with an access token, because until the shop has accepted the key the token
// service hands back the sign-in without Drive access: see token-service/license.js.
//
// Asked for once, from a click, when a key is redeemed. Never at launch: the license
// records the account it was tied to, and nothing about a later launch needs Google to
// confirm it.
//
// In a browser the sign-in leaves this page for Google's and comes back to it, so the
// panel that asked is drawn afresh afterwards. What it was doing goes with the sign-in
// and comes back with it: see resume on askWho, and signInJustFinished.

export type IdentitySource = {
  // Whether an account can be asked for here at all. False with no client id or no
  // token service configured.
  available: () => boolean
  // Google's own sign-in, or the account already signed in to, silently. Called from
  // something the teacher clicked. resume is whatever the caller wants back once a
  // browser sign-in has come back to the page: the key the teacher had pasted.
  askWho: (resume?: string) => ResultAsync<GoogleAccount, LicenseProblem>
  forget: () => void
  // Whether a browser sign-in has just come back to the page, with what was handed to
  // askWho when it left. Answered once, so a second look says nothing.
  signInJustFinished: () => { resume?: string } | undefined
}

export type IdentityDeps = {
  auth?: GoogleAuth
}

// Where earlier versions kept a second sign-in, for the account alone. Nothing reads it
// now, and a credential nothing reads is better not kept.
const SEPARATE_SCOPE = 'openid email'
const SEPARATE_FILE = 'google-who.json'

function forgetSeparateSignIn(): void {
  void (runningInDesktopApp() ? tokensIn(SEPARATE_FILE) : refreshTokensIn(SEPARATE_SCOPE))
    .clear()
    .catch(() => undefined)
}

export function createIdentitySource(deps: IdentityDeps = {}): IdentitySource {
  const auth = deps.auth ?? (runningInDesktopApp() ? createDesktopGoogleAuth() : createGoogleAuth())
  if (deps.auth === undefined) forgetSeparateSignIn()

  return {
    available: () => auth.available(),
    // A sign-in that did not happen -- the teacher declined, or a district blocks Google
    // -- leaves no account to tie a key to, which is the same state as not having tried,
    // and the panel says the same thing about both.
    askWho: (resume) =>
      auth
        .account(resume === undefined ? {} : { resume })
        .mapErr((): LicenseProblem => ({ kind: 'notSignedIn' })),
    forget: () => {
      auth.forgetToken()
    },
    // Nothing is ever written for the desktop, whose sign-in waits in place.
    signInJustFinished: () => takeFinishedSignIn(GOOGLE_SCOPE),
  }
}
