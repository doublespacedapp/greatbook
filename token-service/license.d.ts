// Types for license.js, which the worker runs as plain JavaScript and the tests import.

export type LicenseEnv = {
  POLAR_ORG_ID?: string
  POLAR_API?: string
  ENFORCE_LICENSE?: string
}

export type Standing = 'granted' | 'refused' | 'missing' | 'unknown'
export type GrantKind = 'accountDrive' | 'legacyDrive' | 'other'
export type Verdict = 'pass' | 'withhold' | 'refuse'

export type Send = (url: string, init: RequestInit) => Promise<Response>

export const LICENSE_NOT_ACCEPTED: 'license_not_accepted'
export function readJson(text: string): unknown
export function grantKind(answer: unknown): GrantKind
export function accountIn(answer: unknown): string | undefined
export function accountOf(answer: unknown, askGoogle: Send): Promise<string | undefined>
export function licenseStanding(
  env: LicenseEnv,
  sent: URLSearchParams,
  send: Send,
  account?: string,
): Promise<Standing>
export function verdict(
  env: LicenseEnv,
  grant: string,
  answer: Record<string, unknown>,
  sent: URLSearchParams,
  send: Send,
  askGoogle?: Send,
): Promise<Verdict>
export function withoutAccess(answer: Record<string, unknown>): Record<string, unknown>
