// The license check the worker makes before handing back access to Google Drive.
// Apart from worker.js so it can be tested without a Cloudflare runtime.
//
// Drive is the paid part of the app, and a check that ran only inside the app could be
// edited out of it. The shop is asked through its public endpoint, the same one the app
// uses (src/premium/authority.ts), so the worker holds no shop credential.
//
// What is checked depends on what Google granted, read from Google's own answer, which
// nothing on a teacher's computer can change:
//
// - Drive with the account (openid email drive.file) is what this app asks for now. The
//   answer carries an id_token naming the account, and Drive is handed back only for a
//   license the shop grants for that account.
// - Drive alone (drive.file without openid) is what installs from before that asked for.
//   They keep refreshing what they hold, with no license needed, so nobody who has not
//   updated is cut off; but no new grant of that kind is handed out, because anything
//   that could get one could also skip the license.
// - Anything else, such as the account alone, is not Drive and is never checked.

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const DEFAULT_SHOP_API = 'https://api.polar.sh'

// What the app reads to tell a refused license from Google refusing a refresh token.
export const LICENSE_NOT_ACCEPTED = 'license_not_accepted'

export function readJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// Which kind of grant Google's answer is: 'accountDrive', 'legacyDrive', or 'other'. An
// answer without a token is 'other', so Google's own refusals pass through untouched.
export function grantKind(answer) {
  if (
    answer === null ||
    typeof answer !== 'object' ||
    typeof answer.scope !== 'string' ||
    (typeof answer.access_token !== 'string' && typeof answer.refresh_token !== 'string')
  ) {
    return 'other'
  }
  const scopes = answer.scope.split(' ')
  if (!scopes.includes(DRIVE_SCOPE)) return 'other'
  return scopes.includes('openid') ? 'accountDrive' : 'legacyDrive'
}

// Google's id for the account an answer was granted for, read from its id_token.
//
// No signature check, and none is needed: the token came to this worker straight from
// Google's token endpoint over TLS, in answer to a request the worker made itself, so
// there is nobody in between who could have written it.
export function accountIn(answer) {
  const token = answer?.id_token
  if (typeof token !== 'string') return undefined
  const payload = token.split('.')[1]
  if (payload === undefined) return undefined
  try {
    const text = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const sub = JSON.parse(text).sub
    return typeof sub === 'string' && sub !== '' ? sub : undefined
  } catch {
    return undefined
  }
}

const USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo'

// The account an answer was granted for: from its id_token, or, for an answer that came
// without one, from Google itself, asked with the access token it carries. Either way the
// answer is Google's, never the app's.
export async function accountOf(answer, askGoogle) {
  const named = accountIn(answer)
  if (named !== undefined || typeof answer?.access_token !== 'string') return named
  try {
    const reply = await askGoogle(USERINFO, {
      headers: { Authorization: `Bearer ${answer.access_token}` },
    })
    if (!reply.ok) return undefined
    const sub = readJson(await reply.text())?.sub
    return typeof sub === 'string' && sub !== '' ? sub : undefined
  } catch {
    return undefined
  }
}

// What the shop says about the license sent with a request: 'granted', 'refused',
// 'missing' (none sent), or 'unknown' (the shop could not be asked, or answered in a way
// this does not recognize). Only a refusal the shop actually made counts against a
// teacher, the same asymmetry as src/premium/authority.ts: a shop that is down must not
// turn off what somebody paid for.
//
// account, when given, is sent as the activation's condition, so the shop refuses an
// activation made for a different Google account. An activation made without one is not
// compared, which is how keys activated before accounts were checked keep working.
export async function licenseStanding(env, sent, send, account) {
  const key = sent.get('license_key')
  const activationId = sent.get('activation_id')
  if (key === null || key === '' || activationId === null || activationId === '') return 'missing'
  const fromApp = sent.get('google_sub')
  const sub = account ?? (fromApp === null || fromApp === '' ? undefined : fromApp)
  const body = {
    key,
    activation_id: activationId,
    organization_id: env.POLAR_ORG_ID,
    ...(sub === undefined ? {} : { conditions: { google_sub: sub } }),
  }
  let response
  try {
    response = await send(
      `${env.POLAR_API || DEFAULT_SHOP_API}/v1/customer-portal/license-keys/validate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
  } catch {
    return 'unknown'
  }
  if (response.status === 404) return 'refused'
  if (!response.ok) return 'unknown'
  const answer = readJson(await response.text())
  if (answer?.status === 'granted') return 'granted'
  if (answer?.status === 'revoked' || answer?.status === 'disabled') return 'refused'
  return 'unknown'
}

// What to do with Google's answer before it goes back to the app:
//
// - 'pass': hand it back as it came.
// - 'withhold': hand back the sign-in without the access token. A teacher signing in to
//   redeem a key has no license yet, and gets their account and a refresh token; Drive
//   comes with the first refresh after the key is accepted.
// - 'refuse': hand back nothing but LICENSE_NOT_ACCEPTED.
//
// With ENFORCE_LICENSE anything but "true" every answer passes and what would have been
// done is logged. With no shop configured there is nothing to ask, and everything passes.
export async function verdict(env, grant, answer, sent, send, askGoogle = send) {
  if (env.POLAR_ORG_ID === undefined || env.POLAR_ORG_ID === '') return 'pass'
  const kind = grantKind(answer)
  if (kind === 'other') return 'pass'

  let wanted = 'pass'
  if (kind === 'legacyDrive') {
    if (grant === 'authorization_code') {
      wanted = 'refuse'
    } else {
      const standing = await licenseStanding(env, sent, send)
      wanted = standing === 'refused' ? 'refuse' : 'pass'
    }
  } else {
    const account = await accountOf(answer, askGoogle)
    const standing =
      account === undefined ? 'refused' : await licenseStanding(env, sent, send, account)
    const good = standing === 'granted' || standing === 'unknown'
    wanted = good ? 'pass' : grant === 'authorization_code' ? 'withhold' : 'refuse'
  }

  if (wanted === 'pass' || env.ENFORCE_LICENSE === 'true') return wanted
  console.log(`${kind} ${grant}: would ${wanted}, allowed while not enforcing`)
  return 'pass'
}

// Google's answer without the access token, for 'withhold'.
export function withoutAccess(answer) {
  const { access_token: _token, expires_in: _expires, ...rest } = answer
  return rest
}
