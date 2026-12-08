import { type ResultAsync, errAsync, okAsync } from 'neverthrow'

import type { Activation, LicenseAuthority } from '@/premium/authority'
import type { Entitlement, LicenseProblem } from '@/premium/license'

// A shop whose answers a test dictates, in the shape fake-drive is written in and for the
// same reason: nothing above the authority should know a network exists, so a test hands
// it answers rather than intercepting anything.

export type FakeAnswer =
  | { kind: 'granted'; limitActivations?: number; expiresAt?: number }
  | { kind: 'status'; status: 'revoked' | 'disabled' }
  | { kind: 'problem'; problem: LicenseProblem }

export type FakeAuthority = LicenseAuthority & {
  // What the next call will answer. Reassign between calls to test a shop that changes
  // its mind, which is what a refund looks like.
  answer: FakeAnswer
  // Every question asked, so a test can assert that nothing was asked at all -- which is
  // most of what reconfirm is supposed to do.
  asked: { activate: number; validate: number; deactivate: number }
  offeredHere: boolean
}

function activationFor(
  answer: FakeAnswer,
  activationId: string,
): ResultAsync<Activation, LicenseProblem> {
  if (answer.kind === 'problem') return errAsync(answer.problem)
  if (answer.kind === 'status') {
    return okAsync({
      activationId,
      status: answer.status,
      limitActivations: undefined,
      expiresAt: undefined,
    })
  }
  return okAsync({
    activationId,
    status: 'granted' as const,
    limitActivations: answer.limitActivations,
    expiresAt: answer.expiresAt,
  })
}

export function fakeAuthority(answer: FakeAnswer = { kind: 'granted' }): FakeAuthority {
  const shop: FakeAuthority = {
    answer,
    asked: { activate: 0, validate: 0, deactivate: 0 },
    offeredHere: true,
    offered: () => shop.offeredHere,
    activate: () => {
      shop.asked.activate += 1
      return activationFor(shop.answer, 'activation-from-shop')
    },
    validate: (held: Entitlement) => {
      shop.asked.validate += 1
      return activationFor(shop.answer, held.activationId)
    },
    deactivate: () => {
      shop.asked.deactivate += 1
      if (shop.answer.kind === 'problem') return errAsync(shop.answer.problem)
      return okAsync(undefined)
    },
  }
  return shop
}
