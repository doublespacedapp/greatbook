import { type Result, err, ok } from 'neverthrow'

import type { Benchmark } from '../schema'

// How a benchmark's raw score is written and read: a plain number, or a time.
//
// One place, so a cell, a hover, a range, a tick up the side of a chart and a report card
// cannot each have their own idea of what 462 looks like. A time is stored as whole
// seconds and only ever shown and typed as minutes and seconds; nothing is converted on
// the way in or out of the document.
export type ScoreFormat = Benchmark['scoreFormat']

// A score as a teacher reads it: "87", "87.5", or "7:42" for a time.
export function scoreText(score: number, format: ScoreFormat): string {
  if (format !== 'time')
    return Number.isInteger(score) ? String(score) : String(Math.round(score * 100) / 100)
  // Whole seconds, which is all a time here holds. A class average is the one figure that
  // arrives with a fraction, and it is rounded rather than shown to a precision no
  // stopwatch reading in the column had.
  const whole = Math.round(Math.abs(score))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const seconds = String(whole % 60).padStart(2, '0')
  const sign = score < 0 && whole > 0 ? '-' : ''
  return hours > 0
    ? `${sign}${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${sign}${String(minutes)}:${seconds}`
}

export type ScoreProblem =
  // Not a number, or not a time, at all.
  | 'unreadable'
  // A time with a fraction of a second, which a time here does not hold.
  | 'fraction'

// What was typed, as a score. A number is a number. A time is minutes and seconds
// ("7:42"), hours with them ("1:02:15"), or seconds on their own ("95").
//
// Seconds past 59 are refused when anything stands in front of them: "7:75" is a slip of
// the finger, and reading it as 8:15 would record a time nobody ran.
export function parseScore(raw: string, format: ScoreFormat): Result<number, ScoreProblem> {
  const text = raw.trim()
  if (format !== 'time') {
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return err('unreadable')
    const score = Number(text)
    return Number.isFinite(score) ? ok(score) : err('unreadable')
  }
  if (/^\d+(?::\d+){0,2}\.\d*$/.test(text)) return err('fraction')
  const parts = /^(?:(?:(\d+):)?(\d+):)?(\d+)$/.exec(text)
  if (parts === null) return err('unreadable')
  const [, hours, minutes, seconds] = parts
  if (minutes !== undefined && Number(seconds) > 59) return err('unreadable')
  if (hours !== undefined && Number(minutes) > 59) return err('unreadable')
  const score = Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds)
  return Number.isFinite(score) ? ok(score) : err('unreadable')
}
