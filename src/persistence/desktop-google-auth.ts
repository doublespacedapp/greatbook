import { invoke } from '@tauri-apps/api/core'
import { exists, mkdir, readTextFile, remove, writeTextFile } from '@tauri-apps/plugin-fs'
import { join } from '@tauri-apps/api/path'
import { fetch as throughRust } from '@tauri-apps/plugin-http'

import { GOOGLE_SCOPE, desktopGoogleClientId, tokenServiceUrl } from '@/premium/config'

import { appFolder } from './app-folder'
import {
  type AuthorizeAnswer,
  type AuthorizeAsk,
  type GoogleAuth,
  type GoogleAuthDeps,
  type HeldAccount,
  type HeldRefreshToken,
  type SendExchange,
  createGoogleAuth,
  exchangeThrough,
  readAccount,
} from './google-auth'

// Getting permission to reach the teacher's Google Drive, from the desktop app.
//
// The flow is the one in google-auth.ts; this is the desktop's three answers to what it
// leaves open. Google detects an application's own window -- WKWebView on macOS, WebView2
// on Windows -- and refuses to sign anyone in inside one, so the app takes a port on this
// machine, hands the teacher to their real browser, and Google sends the code back to that
// port. The refresh token is kept in the app's own folder. And every request goes through
// Rust rather than the window, because a page served from the app's own protocol is a
// foreign origin to Google.

// Where the refresh token is kept: the app's own folder, beside which gradebook was last
// open. See app-folder.ts for where that is.
const TOKEN_FILE = 'google.json'

export type DesktopGoogleAuthDeps = {
  clientId?: string
  license?: GoogleAuthDeps['license']
  tokenServiceUrl?: string
  scope?: string
  clock?: () => number
  // Both of these are the platform, handed in so the flow can be tested without a
  // browser opening and without Google answering.
  listen?: () => Promise<number>
  awaitCallback?: (address: string) => Promise<string>
  exchange?: SendExchange
  // Where the refresh token is kept between launches.
  held?: HeldRefreshToken
  // Where the account from the last sign-in is kept.
  account?: HeldAccount
}

// Text kept in a named file in the app folder: the refresh token in google.json, and the
// account it was granted for beside it.
export function tokensIn(file: string): HeldRefreshToken {
  // The name resolved against the app's own folder. Absolute rather than a name plus
  // BaseDirectory.AppConfig, which resolves to a folder named after the bundle
  // identifier: see app-folder.ts.
  const at = async (): Promise<string> => await join(await appFolder(), file)
  return {
    read: async (): Promise<string | undefined> => {
      try {
        const path = await at()
        if (!(await exists(path))) return undefined
        const raw: unknown = JSON.parse(await readTextFile(path))
        if (raw === null || typeof raw !== 'object') return undefined
        const found = (raw as { refreshToken?: unknown }).refreshToken
        return typeof found === 'string' && found !== '' ? found : undefined
      } catch {
        // Unreadable is the same as absent: the teacher is asked to sign in, which is
        // the one thing that can put it right anyway.
        return undefined
      }
    },
    write: async (refreshToken: string): Promise<void> => {
      try {
        await mkdir(await appFolder(), { recursive: true }).catch(() => undefined)
        await writeTextFile(await at(), JSON.stringify({ refreshToken }))
      } catch {
        // Not being able to keep it costs the teacher one sign-in on the next launch.
      }
    },
    clear: async (): Promise<void> => {
      try {
        await remove(await at())
      } catch {
        // Already gone, or never there.
      }
    },
  }
}

const onDisk = tokensIn(TOKEN_FILE)

// The account the sign-in in TOKEN_FILE was for, in a file beside it.
const ACCOUNT_FILE = 'google-account.json'

function accountIn(file: string): HeldAccount {
  const text = tokensIn(file)
  // Kept as the same one-field record tokensIn writes, holding the account as JSON, so
  // reading, writing and clearing a file in the app folder is written down once.
  return {
    read: async () => {
      const found = await text.read()
      if (found === undefined) return undefined
      try {
        return readAccount(JSON.parse(found))
      } catch {
        return undefined
      }
    },
    write: (account) => text.write(JSON.stringify(account)),
    clear: () => text.clear(),
  }
}

const accountOnDisk = accountIn(ACCOUNT_FILE)

// The desktop's way to Google: a port on this machine, which Google is told to send the
// teacher back to, and the shell waiting on it. The shell answers a command it could not
// carry out by rejecting, which is how "the port could not be opened" and "signing in
// took too long" reach the caller.
function loopbackAuthorize(
  listen: () => Promise<number>,
  awaitCallback: (address: string) => Promise<string>,
) {
  return async (ask: AuthorizeAsk): Promise<AuthorizeAnswer> => {
    const port = await listen()
    const redirectUri = `http://127.0.0.1:${String(port)}`
    const query = new URLSearchParams(await awaitCallback(ask.urlFor(redirectUri)))
    return { query, redirectUri }
  }
}

export function createDesktopGoogleAuth(deps: DesktopGoogleAuthDeps = {}): GoogleAuth {
  const serviceUrl = deps.tokenServiceUrl ?? tokenServiceUrl()
  return createGoogleAuth({
    clientId: deps.clientId ?? desktopGoogleClientId(),
    tokenServiceUrl: serviceUrl,
    scope: deps.scope ?? GOOGLE_SCOPE,
    ...(deps.clock === undefined ? {} : { clock: deps.clock }),
    ...(deps.license === undefined ? {} : { license: deps.license }),
    held: deps.held ?? onDisk,
    account: deps.account ?? accountOnDisk,
    send: deps.exchange ?? exchangeThrough(throughRust, serviceUrl),
    authorize: loopbackAuthorize(
      deps.listen ?? (() => invoke<number>('oauth_listen')),
      deps.awaitCallback ?? ((address: string) => invoke<string>('oauth_await', { address })),
    ),
  })
}
