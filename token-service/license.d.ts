// Types for license.js, which the worker runs as plain JavaScript and the tests import.

export type LicenseEnv = {
  POLAR_ORG_ID?: string
  POLAR_API?: string
  ENFORCE_LICENSE?: string
}

export type Standing = 'granted' | 'refused' | 'missing' | 'unknown'

export type Send = (url: string, init: RequestInit) => Promise<Response>

export const LICENSE_NOT_ACCEPTED: 'license_not_accepted'
export function readJson(text: string): unknown
export function reachesDrive(answer: unknown): boolean
export function licenseStanding(
  env: LicenseEnv,
  sent: URLSearchParams,
  send: Send,
): Promise<Standing>
export function mayHandBack(env: LicenseEnv, sent: URLSearchParams, send: Send): Promise<boolean>
