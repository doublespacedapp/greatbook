import { describe, expect, it } from 'vitest'

import { type PlaceQuestion, type WhatIsKept, needsAPlace, safetyOf, worthSaying } from '@/store'

// Whether a gradebook is kept anywhere but this browser.
//
// Every combination, because the three inputs come from three parts of the app that do
// not talk to each other, and the wrong answer here is either a teacher told their year
// is at risk when it is not, or told nothing when it is.

const kept = (over: Partial<WhatIsKept> = {}): WhatIsKept => ({
  kept: [],
  needsPermission: [],
  backupsSurviveTheBrowser: false,
  storagePersisted: false,
  ...over,
})

describe('how safe a gradebook is', () => {
  it('says nothing at all when a copy is being kept', () => {
    const safety = safetyOf(kept({ kept: ['deviceFile'] }))

    expect(safety).toEqual({ kind: 'keptOutside', where: ['deviceFile'] })
    expect(worthSaying(safety)).toBe(false)
  })

  it('still says nothing when one place is kept and another lost its permission', () => {
    // The work is outside this browser, which is the question being asked. That the file
    // has stopped catching up is a copy's own status and is reported as one.
    const safety = safetyOf(kept({ kept: ['drive'], needsPermission: ['deviceFile'] }))

    expect(safety.kind).toBe('keptOutside')
  })

  it('asks for the lapsed permission back before anything else', () => {
    const safety = safetyOf(kept({ needsPermission: ['deviceFile'] }))

    expect(safety).toEqual({ kind: 'needsPermission', where: 'deviceFile' })
    expect(worthSaying(safety)).toBe(true)
  })

  it('asks for the permission back even where the backups are safe', () => {
    // One click fixes this, and nothing fixes the other by itself, so this is the thing
    // worth putting in front of a teacher.
    const safety = safetyOf(
      kept({ needsPermission: ['deviceFile'], backupsSurviveTheBrowser: true }),
    )

    expect(safety.kind).toBe('needsPermission')
  })

  it('counts backups that outlive this browser as a real copy, quietly', () => {
    const safety = safetyOf(kept({ backupsSurviveTheBrowser: true }))

    // Not silence: the backups are taken on a beat, so the last hour of marking is still
    // only in this browser. Not the loudest either, because the year is not at stake.
    expect(safety).toEqual({ kind: 'onlyBackups' })
    expect(worthSaying(safety)).toBe(true)
  })

  it('says so plainly when there is nowhere else at all', () => {
    const safety = safetyOf(kept({ storagePersisted: true }))

    expect(safety).toEqual({ kind: 'onlyThisBrowser', persisted: true })
    expect(worthSaying(safety)).toBe(true)
  })

  it('carries whether the browser even promised to keep it', () => {
    // The difference between bad and worse. A browser that has made no promise may throw
    // the gradebook away on its own, which is the one case with no copy and no promise.
    expect(safetyOf(kept())).toEqual({ kind: 'onlyThisBrowser', persisted: false })
  })
})

// The one screen in the app that stops a teacher, so what it does not fire on matters as
// much as what it does.

const asking = (over: Partial<PlaceQuestion> = {}): PlaceQuestion => ({
  desktop: false,
  kept: [],
  needsPermission: [],
  carriedOnWithoutAFile: false,
  ...over,
})

describe('whether to ask where the gradebook should be kept', () => {
  it('asks a teacher in a browser with nowhere to keep it', () => {
    expect(needsAPlace(asking())).toBe(true)
  })

  it('never asks in the Windows or macOS app, which has its own file', () => {
    expect(needsAPlace(asking({ desktop: true }))).toBe(false)
  })

  it('does not ask again once somewhere is being kept', () => {
    expect(needsAPlace(asking({ kept: ['deviceFile'] }))).toBe(false)
    expect(needsAPlace(asking({ kept: ['drive'] }))).toBe(false)
  })

  it('does not stop a teacher whose permission merely lapsed', () => {
    // That is one click in a banner, and would be insulting as a screen: they chose a
    // file already, and the app is asking the browser rather than asking them.
    expect(needsAPlace(asking({ needsPermission: ['deviceFile'] }))).toBe(false)
  })

  it('does not ask again once a teacher was let past without answering', () => {
    // A school can forbid the file dialog on a device where the dialog exists, so nothing
    // the teacher does can work and Settings is inside the app they cannot reach. Locked
    // out with no gradebook is worse than in with one copy and a line saying so.
    expect(needsAPlace(asking({ carriedOnWithoutAFile: true }))).toBe(false)
  })

  // The sample class is not a case here on purpose: it lives in its own in-memory stores
  // and never becomes the open gradebook, so there is nothing to ask about. Needing an
  // exception for it was the sign that replacing a teacher's gradebook with Room 14 in
  // order to show it to them was the wrong shape.
})
