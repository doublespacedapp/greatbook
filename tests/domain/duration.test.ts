import { describe, expect, it } from 'vitest'

import { formatDuration } from '@/domain/format'

// How long something lasted, said in hours and minutes.
//
// A count of minutes stops being a quantity anyone can picture somewhere around ninety.
// "225" of resource room a week is a number a teacher has to divide before it means
// anything, and it is a number they put in a meeting, so every length in the app is written
// through here.

describe('how long something lasted', () => {
  it('says minutes alone under an hour, so a short block stays short', () => {
    expect(formatDuration(45)).toBe('45m')
    expect(formatDuration(5)).toBe('5m')
  })

  it('drops the minutes on a whole hour', () => {
    expect(formatDuration(60)).toBe('1h')
    expect(formatDuration(180)).toBe('3h')
  })

  it('says both halves otherwise', () => {
    expect(formatDuration(80)).toBe('1h 20m')
    expect(formatDuration(225)).toBe('3h 45m')
  })

  it('does not wrap at a day, because a term of one subject is more than a day', () => {
    expect(formatDuration(1500)).toBe('25h')
  })

  it('says nothing rather than an empty string for no time at all', () => {
    // Zero is a real answer on this screen: a week the child was scheduled and got none.
    expect(formatDuration(0)).toBe('0m')
  })

  it('rounds to the minute, since a summary can average to a fraction of one', () => {
    // The pivot combines minutes and hands back a mean, which is rarely whole.
    expect(formatDuration(59.6)).toBe('1h')
    expect(formatDuration(30.4)).toBe('30m')
  })
})
