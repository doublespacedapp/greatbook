// The license check the worker makes before handing back a refreshed Drive token.
// Apart from worker.js so it can be tested without a Cloudflare runtime.
//
// Drive is the paid part of the app, and a check that ran only inside the app could be
// edited out of it. The shop is asked through its public endpoint, the same one the app
// uses (src/premium/authority.ts), so the worker holds no shop credential.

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

// Whether Google's answer is a token that reaches Drive. Read from the scope Google says
// it granted rather than anything the app sent, so a request cannot dodge the check by
// describing itself as something else. The sign-in that only says which account a
// teacher has is not Drive, and has to keep working without a license because buying
// one needs it.
export function reachesDrive(answer) {
  return (
    answer !== null &&
    typeof answer === 'object' &&
    typeof answer.access_token === 'string' &&
    typeof answer.scope === 'string' &&
    answer.scope.split(' ').includes(DRIVE_SCOPE)
  )
}

// What the shop says about the license sent with a request: 'granted', 'refused',
// 'missing' (none sent), or 'unknown' (the shop could not be asked, or answered in a way
// this does not recognize). Only a refusal the shop actually made counts against a
// teacher, the same asymmetry as src/premium/authority.ts: a shop that is down must not
// turn off what somebody paid for.
export async function licenseStanding(env, sent, send) {
  const key = sent.get('license_key')
  const activationId = sent.get('activation_id')
  if (key === null || key === '' || activationId === null || activationId === '') return 'missing'
  const sub = sent.get('google_sub')
  const body = {
    key,
    activation_id: activationId,
    organization_id: env.POLAR_ORG_ID,
    ...(sub === null || sub === '' ? {} : { conditions: { google_sub: sub } }),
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

// Whether a Drive refresh may go back to the app. With ENFORCE_LICENSE anything but
// "true" the worker only logs what it would have refused, so that installs from before
// the app sent its license keep working until they have updated. With no shop id
// configured there is nothing to ask, and nothing is refused.
export async function mayHandBack(env, sent, send) {
  if (env.POLAR_ORG_ID === undefined || env.POLAR_ORG_ID === '') return true
  const standing = await licenseStanding(env, sent, send)
  if (standing === 'granted' || standing === 'unknown') return true
  if (env.ENFORCE_LICENSE === 'true') return false
  console.log(`license ${standing}, allowed while not enforcing`)
  return true
}
