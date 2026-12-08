import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import { z } from 'zod'

import { licenseApiBase, licenseShopConfigured, licenseShopId } from './config'
import { isBound } from './binding'
import type { Entitlement, GoogleAccount, LicenseKey, LicenseProblem } from './license'

// The only file that talks to the shop.
//
// Everything above this works against the shape below and every test is handed a
// stand-in, in the same arrangement drive-api uses and for the same reason: nothing else
// has to know a key is checked over a network, and a test that intercepted a global
// would be a test of the interception.
//
// There is no credential anywhere in here. The two endpoints used are the shop's
// customer-portal ones, which it documents as safe to call from a public client, and
// that is the whole reason this app can sell something without a server of its own. The
// shop id is public and names the shop rather than a buyer.

// What the shop says about a key, reduced to what this app acts on.
export type Activation = {
  activationId: string
  status: 'granted' | 'revoked' | 'disabled'
  // How many computers the key allows. Absent means the shop sets no limit.
  limitActivations: number | undefined
  expiresAt: number | undefined
}

export type LicenseAuthority = {
  // Whether a key can be redeemed here at all. False with no shop configured, which is
  // the shipped default, and false is what keeps the offer off the screen rather than
  // showing one that fails when it is taken up.
  offered: () => boolean
  // Once, on this computer, from something the teacher clicked. Needs the network.
  activate: (key: LicenseKey, who: GoogleAccount) => ResultAsync<Activation, LicenseProblem>
  // Cheap, repeatable, and allowed to come to nothing.
  validate: (held: Entitlement) => ResultAsync<Activation, LicenseProblem>
  // Hands the slot back, so a teacher who is done with this computer can use their key
  // on the next one without writing to anybody.
  deactivate: (held: Entitlement) => ResultAsync<void, LicenseProblem>
}

export type AuthorityDeps = {
  shopId?: string
  apiBase?: string
  fetch?: typeof globalThis.fetch
}

// Only the parts of the shop's answers this app acts on. Anything else it sends is
// ignored, and anything missing that is needed here is a failure rather than a default,
// because a license built out of guesses would be a license that cannot be checked again.
const ShopLicenseKey = z.object({
  status: z.enum(['granted', 'revoked', 'disabled']),
  limit_activations: z.number().int().nullish(),
  expires_at: z.string().nullish(),
})

const ShopActivation = z.object({
  id: z.string().min(1),
  license_key: ShopLicenseKey,
})

// Validate answers with the key itself rather than with an activation, so the activation
// this computer already holds is what carries through.
const ShopValidation = ShopLicenseKey

// The condition the key is registered against, and the only one.
//
// A license is bound to Google's own account id rather than to the address, because the
// condition has to match on every later check and an address can be changed by the
// teacher or by their school. Registered with the shop rather than only remembered here,
// which is what makes it a refusal by somebody other than this app.
const BOUND_CONDITION = 'google_sub'

// The conditions to send, as the part of a request body they occupy, so that an unbound
// license sends no conditions key at all rather than an empty one the shop would then
// hold the key to forever.
function conditionsFor(account: GoogleAccount): Record<string, unknown> {
  if (!isBound(account)) return {}
  return { conditions: { [BOUND_CONDITION]: account.sub } }
}

// Undefined for a body that is not JSON at all, which every schema below then rejects.
// A separate function because JSON.parse throws and nothing else in this file does.
function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function asInstant(iso: string | null | undefined): number | undefined {
  if (iso === null || iso === undefined) return undefined
  const at = Date.parse(iso)
  return Number.isNaN(at) ? undefined : at
}

function fromActivation(id: string, key: z.infer<typeof ShopLicenseKey>): Activation {
  return {
    activationId: id,
    status: key.status,
    limitActivations: key.limit_activations ?? undefined,
    expiresAt: asInstant(key.expires_at),
  }
}

// A refusal told apart from a bad afternoon.
//
// The asymmetry here is deliberate and is the most load-bearing decision in the file.
// Only a refusal this app recognizes takes anything away from a teacher; anything it
// does not recognize is treated as the shop being unreachable, which takes nothing away
// and is retried. The alternative -- treating an unfamiliar answer as a refusal -- means
// a change at the shop's end, or a captive-portal login page served where JSON was
// expected, quietly turns off a feature somebody paid for. Being slow to notice a real
// refund is the cheaper mistake of the two, and reconfirm bounds how slow.
function refusal(status: number, body: string): LicenseProblem {
  // The shop's own words for a key it will not activate again. Its documented answer
  // for both "this key allows no more computers" and "this product does not do keys",
  // which cannot be told apart from here, so the teacher-facing sentence has to cover
  // the one that is actually possible: the limit.
  if (status === 403) return { kind: 'allUsedUp', limit: undefined }
  if (status === 404) return { kind: 'unknown' }
  // What the shop sends when the request itself was not acceptable. Reached with a key
  // whose shape got past readKey, or a shop id this build has wrong.
  //
  // Not 'unknown', which is what this was and what made it the most expensive line in
  // the file. 'unknown' means the shop has never heard of this key, and reconfirm acts
  // on that by deleting the license -- correctly, because that is what a refund and a
  // key typed in by hand both look like. A 422 is not that. By the comment above it is
  // most likely this build having the shop id wrong, which is the owner's mistake, and
  // the app answered it by silently taking the premium version away from every teacher
  // who had paid for it. Google Drive then stopped being built at all, so the copy they
  // bought the app for went quiet with nothing on screen about why.
  //
  // 'unreachable' is the honest reading: the shop did not answer the question that was
  // asked. It keeps the license through the grace period, it retries, and it says
  // something a teacher can act on rather than one that reads as an accusation.
  if (status === 422) {
    return { kind: 'unreachable', detail: `422 ${body.slice(0, 120)}` }
  }
  return { kind: 'unreachable', detail: `${String(status)} ${body.slice(0, 120)}` }
}

export function createPolarAuthority(deps: AuthorityDeps = {}): LicenseAuthority {
  const shopId = deps.shopId ?? licenseShopId()
  const base = deps.apiBase ?? licenseApiBase()
  const send = deps.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args))

  const configured = deps.shopId === undefined ? licenseShopConfigured() : deps.shopId !== ''

  function ask<T>(
    path: string,
    body: Record<string, unknown>,
    shape: z.ZodType<T>,
  ): ResultAsync<T, LicenseProblem> {
    if (!configured) return errAsync<T, LicenseProblem>({ kind: 'notOffered' })

    return ResultAsync.fromPromise(
      send(`${base}/v1/customer-portal/license-keys/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, organization_id: shopId }),
      }).then(async (response) => ({
        ok: response.ok,
        status: response.status,
        text: await response.text(),
      })),
      // A thrown fetch is no network, a blocked host, or a district's proxy. None of
      // them is the teacher's fault and none is permanent.
      (cause): LicenseProblem => ({
        kind: 'unreachable',
        detail: cause instanceof Error ? cause.message : 'could not reach the shop',
      }),
    ).andThen((response) => {
      if (!response.ok) return errAsync<T, LicenseProblem>(refusal(response.status, response.text))

      // An answer that arrived and cannot be read is not a refusal. It is the shop
      // having changed, or something in the middle having replaced the body -- a
      // captive portal serving its login page is the ordinary way this happens on
      // school wifi -- and either way it must not cost a teacher what they bought.
      const parsed = shape.safeParse(readJson(response.text))
      if (!parsed.success) {
        return errAsync<T, LicenseProblem>({
          kind: 'unreachable',
          detail: 'the shop answered in a shape this app does not know',
        })
      }
      return okAsync<T, LicenseProblem>(parsed.data)
    })
  }

  return {
    offered: () => configured,

    activate: (key, who) =>
      ask(
        'activate',
        {
          key,
          // What the owner reads in the shop's own dashboard when a teacher writes for
          // help, so the address goes here. Only the account id goes in the conditions,
          // because a condition has to keep matching and an address need not.
          label: isBound(who) ? who.email : 'not bound to an account',
          ...conditionsFor(who),
        },
        ShopActivation,
      ).map((answer) => fromActivation(answer.id, answer.license_key)),

    validate: (held) =>
      ask(
        'validate',
        {
          key: held.key,
          activation_id: held.activationId,
          ...conditionsFor(held.boundTo),
        },
        ShopValidation,
      ).map((answer) => fromActivation(held.activationId, answer)),

    deactivate: (held) =>
      ask(
        'deactivate',
        { key: held.key, activation_id: held.activationId },
        // Nothing in the answer is acted on: the slot is either handed back or it is
        // not, and a teacher removing a key from a computer they are holding should not
        // be stopped by the shop's reply being unfamiliar.
        z.unknown(),
      ).map(() => undefined),
  }
}
