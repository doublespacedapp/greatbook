// The token service: the one part of this app that runs on a server.
//
// Google's token endpoint asks a web client for its secret on every code exchange and
// every refresh, and a secret in a page is no secret, so a browser cannot hold a refresh
// token on its own. This worker holds the two client secrets: it takes the app's exchange
// or refresh request, adds the secret for the client named in it, forwards it to Google,
// and hands Google's answer back unchanged. No storage, no sessions, no accounts. See
// readme.md for how it is deployed.
//
// It also asks the shop whether a license is still good before handing back a refreshed
// token that reaches Google Drive, because Drive is the paid part of the app and a
// check that ran only inside the app could be edited out of it. Asked of the shop's
// public endpoint, the same one the app uses, so the worker holds no shop credential.
// The check itself is in license.js.

import { LICENSE_NOT_ACCEPTED, mayHandBack, reachesDrive, readJson } from './license.js'

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'

const json = (status, body, headers) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  })

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((one) => one.trim())
    // The desktop app arrives with its webview's origin (http://tauri.localhost on Windows,
    // tauri://localhost on macOS), which the Tauri http plugin adds to every request. A
    // request with no Origin is a caller outside a browser, such as curl.
    const cors =
      origin !== null && allowed.includes(origin)
        ? {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            Vary: 'Origin',
          }
        : {}

    if (new URL(request.url).pathname !== '/token') return json(404, { error: 'not_found' }, cors)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' }, cors)
    if (origin !== null && !allowed.includes(origin))
      return json(403, { error: 'origin_not_allowed' })

    const sent = new URLSearchParams(await request.text())
    const clientId = sent.get('client_id')
    const secret =
      clientId === env.GOOGLE_WEB_CLIENT_ID
        ? env.GOOGLE_WEB_CLIENT_SECRET
        : clientId === env.GOOGLE_DESKTOP_CLIENT_ID
          ? env.GOOGLE_DESKTOP_CLIENT_SECRET
          : undefined
    if (secret === undefined) return json(400, { error: 'invalid_client' }, cors)

    // Only the two grants the app uses, with only the fields each one needs.
    const grant = sent.get('grant_type')
    const wanted =
      grant === 'authorization_code'
        ? ['code', 'code_verifier', 'redirect_uri']
        : grant === 'refresh_token'
          ? ['refresh_token']
          : undefined
    if (wanted === undefined) return json(400, { error: 'unsupported_grant_type' }, cors)
    const forward = new URLSearchParams({
      client_id: clientId,
      client_secret: secret,
      grant_type: grant,
    })
    for (const name of wanted) {
      const value = sent.get(name)
      if (value === null) return json(400, { error: 'invalid_request' }, cors)
      forward.set(name, value)
    }

    const answer = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: forward.toString(),
    })
    const text = await answer.text()

    // Only a refresh is checked. A first sign-in is not, because a teacher signs in before
    // they can activate a key, and a sign-in asks them to click through Google each time.
    if (
      grant === 'refresh_token' &&
      answer.ok &&
      reachesDrive(readJson(text)) &&
      !(await mayHandBack(env, sent, fetch))
    ) {
      return json(403, { error: LICENSE_NOT_ACCEPTED }, cors)
    }

    return new Response(text, {
      status: answer.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
    })
  },
}
