import { createStore } from 'zustand/vanilla'
import { persist } from 'zustand/middleware'

import type { LicenseProof } from '@/persistence/google-auth'

import { isBound } from './binding'
import { type Entitlement, parseEntitlement } from './license'

// Whether this teacher has the premium parts of the app.
//
// Kept in its own store rather than folded into either of the two that already exist.
// Interface preferences are about what the app looks like, and this is not a preference
// a teacher gets to hold. The gradebook document is worse: it is what a backup file
// contains and what goes into Google Drive, so putting this there would mean handing
// somebody a backup handed them the paid features along with it.
//
// Stored in localStorage, which is to say on this computer and nowhere else. That is the
// right home for it: what a license buys is checked with the shop and then remembered
// here, and it is not something a gradebook carries.
//
// It can be edited there by anyone who opens the browser's developer tools, and no
// arrangement that runs on the teacher's own machine can prevent that -- whoever can
// change this value can equally change the line that reads it, and the source is
// published. What bounds it is reconfirm: a license this shop never sold is deleted the
// first time the app reaches the shop, so a forged one has to be typed in again every
// two weeks and cannot survive the computer being online.

// One reading of what this teacher is entitled to.
//
// A union rather than a boolean because the interesting question is not only whether the
// paid features are on but on what grounds, and the grounds are what every other part of
// the app needs in order to say anything useful about it.
export type Premium =
  // No license. What every teacher has until they buy one, and where a lapsed or
  // withdrawn license returns to.
  | { kind: 'free' }
  // A key the shop agreed to, and the computer it was agreed for. Not a standing promise
  // that the shop still agrees: that is what confirmedAt and reconfirm are for.
  | { kind: 'licensed'; entitlement: Entitlement }

export type PremiumMode = {
  premium: Premium

  // Records a key the shop has just accepted. The only way the paid features come on.
  setLicensed: (entitlement: Entitlement) => void
  // Back to free, whether because the shop withdrew the key, because the grace period passed
  // without the shop being reachable, or because the teacher removed it from this
  // computer themselves.
  clearLicense: () => void
  // The shop still agrees. Moves the clock the grace period is measured from and changes
  // nothing else, so it is safe to call from a background check on every launch.
  noteConfirmed: (at: number) => void
}

// Whether the paid features are on.
//
// A switch rather than a comparison against 'free', so that a kind added later cannot be
// quietly treated as paid by a check that was written before it existed. Adding one
// breaks this function first, which is the point.
export function premiumOn(premium: Premium): boolean {
  switch (premium.kind) {
    case 'free':
      return false
    case 'licensed':
      return true
    default: {
      const never: never = premium
      throw new Error(`Unhandled premium ${String(never)}`)
    }
  }
}

// The license this teacher holds, if any. Saves every caller a switch to answer the
// question they actually have, which is almost never "which kind is it".
export function heldLicense(premium: Premium): Entitlement | undefined {
  return premium.kind === 'licensed' ? premium.entitlement : undefined
}

// What a Drive refresh sends the token service so it can ask the shop about this
// computer's license, or nothing when there is no license. The account id goes only when
// the license is bound to one, because that is when the shop holds the key to it.
export function licenseProof(premium: Premium): LicenseProof | undefined {
  const held = heldLicense(premium)
  if (held === undefined) return undefined
  return {
    key: held.key,
    activationId: held.activationId,
    ...(isBound(held.boundTo) ? { googleSub: held.boundTo.sub } : {}),
  }
}

export type PremiumDeps = {
  storageName?: string
}

// What an earlier version of this app wrote down.
//
// Version 1 had a third member, 'testing', which was a switch the owner flipped to turn
// the paid features on without paying. It is gone, along with the query string, the build
// flag and the settings-file line that reached it: an app that is selling something must
// not also ship a way to have it for nothing. A computer that still has it written down
// comes back as free, which is what it would have been without the switch.
function rehydrate(persisted: unknown): { premium: Premium } {
  const held = (persisted as { premium?: unknown } | undefined)?.premium
  const kind = (held as { kind?: unknown } | undefined)?.kind

  if (kind === 'licensed') {
    const entitlement = parseEntitlement((held as { entitlement?: unknown }).entitlement)
    // Fail closed. A license that will not parse cannot be asked about either, because
    // asking needs the key and the activation, so carrying it forward would make a state
    // that can never be confirmed and never be cleared.
    return entitlement.isOk()
      ? { premium: { kind: 'licensed', entitlement: entitlement.value } }
      : { premium: { kind: 'free' } }
  }

  return { premium: { kind: 'free' } }
}

export function createPremiumStore(deps: PremiumDeps = {}) {
  return createStore<PremiumMode>()(
    persist(
      (set) => ({
        // Off. Everything paid for is off until something says otherwise, so a teacher
        // who has bought nothing, and every path that forgot to ask, get the free app.
        premium: { kind: 'free' },
        setLicensed: (entitlement) => {
          set({ premium: { kind: 'licensed', entitlement } })
        },
        clearLicense: () => {
          set({ premium: { kind: 'free' } })
        },
        noteConfirmed: (at) => {
          set((state) => {
            if (state.premium.kind !== 'licensed') return {}
            return {
              premium: {
                kind: 'licensed',
                entitlement: { ...state.premium.entitlement, confirmedAt: at },
              },
            }
          })
        },
      }),
      {
        name: deps.storageName ?? 'greatbook-premium',
        version: 2,
        // Only what a teacher's computer should remember, which is the license and
        // nothing else.
        partialize: (s) => ({ premium: s.premium }),
        // Run for a value written by any version, including this one: what it guards
        // against is a value that has been edited by hand as much as one left by an
        // older app, and both arrive the same way.
        migrate: (persisted) => rehydrate(persisted) as PremiumMode,
        merge: (persisted, current) => ({ ...current, ...rehydrate(persisted) }),
      },
    ),
  )
}

export type PremiumStore = ReturnType<typeof createPremiumStore>
