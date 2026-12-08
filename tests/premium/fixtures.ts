import { NOT_BOUND } from '@/premium/binding'
import type { Entitlement } from '@/premium/license'

// A license that would have come from the shop, for tests that need a teacher who has
// paid rather than tests about paying.
//
// One place rather than a literal in each file, because the shape has required fields a
// test does not care about and would otherwise invent differently every time. Overrides
// are for the field the test is actually about: the confirmation time, usually, since
// that is what the grace period is measured from.
export function aLicense(overrides: Partial<Entitlement> = {}): Entitlement {
  return {
    v: 1,
    key: 'GRADEBOOK-TEST-0001',
    activationId: 'activation-1',
    boundTo: { sub: 'google-sub-1', email: 'teacher@example.org' },
    activatedAt: 1_700_000_000_000,
    confirmedAt: 1_700_000_000_000,
    ...overrides,
  }
}

// The license every teacher actually has.
//
// Binding is 'preferred', so a key redeemed today is not tied to a Google account and
// carries the stand-in instead. The fixture above was bound, every test used it, and that
// is exactly why nothing noticed that an unbound license could not be read back off
// storage -- which threw away the license of every teacher who bought 0.9.0 the next time
// they opened the app. Reach for this one wherever the test is about a license at all
// rather than about an account.
export function anUnboundLicense(overrides: Partial<Entitlement> = {}): Entitlement {
  return aLicense({ boundTo: NOT_BOUND, ...overrides })
}
