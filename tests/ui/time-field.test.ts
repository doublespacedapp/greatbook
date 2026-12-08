import { describe, expect, it } from 'vitest'

import { timeOfDay } from '@/domain/dates'
import { formatTimeOfDay } from '@/ui/lib/format'
import { compose, readWholeTime } from '@/ui/components/time-field'

// Midnight and noon are where a 12-hour clock goes wrong, in both directions: 0 and 12 are
// the two hours whose remainder against 12 is zero, and the answer is 12 rather than 0.
describe('saying a stored time', () => {
  it('reads the middle of the day and the middle of the night as twelve', () => {
    expect(formatTimeOfDay(timeOfDay('00:15'))).toBe('12:15 AM')
    expect(formatTimeOfDay(timeOfDay('12:00'))).toBe('12:00 PM')
  })

  it('says the morning and the afternoon', () => {
    expect(formatTimeOfDay(timeOfDay('09:47'))).toBe('9:47 AM')
    expect(formatTimeOfDay(timeOfDay('13:30'))).toBe('1:30 PM')
    expect(formatTimeOfDay(timeOfDay('23:59'))).toBe('11:59 PM')
  })

  // Rather than the word undefined in the middle of a log.
  it('hands back what it was given when that is not a time', () => {
    expect(formatTimeOfDay('nonsense')).toBe('nonsense')
  })
})

// An incomplete pair of boxes is not a time, and not a request to erase one.
//
// The distinction owners depend on. A cell that read every undefined as "clear this" deleted
// a stored answer the moment a teacher deleted a digit of it -- which is the first keystroke
// of correcting one, the most ordinary edit there is. compose is what reports "not yet"; the
// `how` argument is what separates it from Clear. See TimeField's onChange and list-cell.
describe('a half-typed time', () => {
  it('is not a time while there is no hour', () => {
    expect(compose('', '', 'am')).toBeUndefined()
    // A minute with nothing in front of it is not half past anything. The hour is what makes
    // a time, which is why the default below is one-sided.
    expect(compose('', '30', 'am')).toBeUndefined()
  })

  it('is o clock when the hour reads and the minute box is empty', () => {
    // "9am" is how a time is said and written, and school timetables are mostly on the hour:
    // spelling out the two zeroes was asking for the commonest answer there is. The minute
    // box shows 00 as a placeholder so what is stored is on the screen.
    expect(compose('9', '', 'am')).toBe('09:00')
    expect(compose('9', '', 'pm')).toBe('21:00')
    expect(compose('12', '', 'am')).toBe('00:00')
  })

  it('takes the minute as soon as one is typed', () => {
    expect(compose('9', '30', 'am')).toBe('09:30')
    expect(compose('9', '30', 'pm')).toBe('21:30')
    // And on the way to 9:45 the intermediate answer is 9:00, not nothing -- which is what
    // makes the placeholder honest rather than a guess.
    expect(compose('9', '4', 'am')).toBe('09:04')
    expect(compose('9', '45', 'am')).toBe('09:45')
  })

  it('is nothing for an hour a clock does not have', () => {
    expect(compose('13', '30', 'am')).toBeUndefined()
    expect(compose('9', '75', 'am')).toBeUndefined()
  })
})

describe('the boxes as a stored time', () => {
  it('makes a time from an hour, with or without a minute', () => {
    expect(compose('9', '47', 'am')).toBe('09:47')
    // An hour on its own is o'clock; a minute on its own is nothing. See compose.
    expect(compose('9', '', 'am')).toBe('09:00')
    expect(compose('', '47', 'am')).toBeUndefined()
  })

  it('puts twelve at the ends of the day, not at the start of the afternoon', () => {
    expect(compose('12', '00', 'am')).toBe('00:00')
    expect(compose('12', '30', 'pm')).toBe('12:30')
    expect(compose('1', '30', 'pm')).toBe('13:30')
  })

  // The whole reason this function exists rather than a regex at the call site: it is
  // total, so the panel's undefined means "no time noted" and never "something was typed
  // that we quietly threw away".
  it('refuses an hour or a minute off the clock', () => {
    expect(compose('13', '00', 'am')).toBeUndefined()
    expect(compose('0', '00', 'am')).toBeUndefined()
    expect(compose('9', '60', 'am')).toBeUndefined()
  })
})

describe('a whole time typed into one box', () => {
  it('splits the ways a teacher writes one', () => {
    expect(readWholeTime('9:15')).toEqual({ hour: '9', minute: '15' })
    expect(readWholeTime('915')).toEqual({ hour: '9', minute: '15' })
    expect(readWholeTime('0915')).toEqual({ hour: '9', minute: '15' })
  })

  it('takes the half of the day when it is typed too', () => {
    expect(readWholeTime('9:15pm')).toEqual({ hour: '9', minute: '15', meridiem: 'pm' })
    expect(readWholeTime('9:15 AM')).toEqual({ hour: '9', minute: '15', meridiem: 'am' })
  })

  // A teacher used to writing 13:30 should not have to translate it.
  it('carries the half of the day out of a 24-hour time', () => {
    expect(readWholeTime('13:30')).toEqual({ hour: '1', minute: '30', meridiem: 'pm' })
    expect(readWholeTime('00:15')).toEqual({ hour: '12', minute: '15', meridiem: 'am' })
  })

  // Which is the ordinary case of a teacher part-way through the hour, and the caller
  // then treats what was typed as just the hour rather than guessing at a minute.
  it('is nothing at all while only an hour has been typed', () => {
    expect(readWholeTime('9')).toBeUndefined()
    expect(readWholeTime('')).toBeUndefined()
  })

  it('refuses a time off the clock', () => {
    expect(readWholeTime('25:00')).toBeUndefined()
    expect(readWholeTime('9:75')).toBeUndefined()
  })
})
