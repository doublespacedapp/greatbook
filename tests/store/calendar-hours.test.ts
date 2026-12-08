import { describe, expect, it } from 'vitest'

import { timeOfDay } from '@/domain/dates'
import type { SectionId } from '@/domain/ids'
import { createUiPrefsStore } from '@/store'

// Which hours a class draws its schedule grid on, remembered per class.
//
// Kept beside calendarSpan rather than in calendarFilters: a filter narrows which records a
// tab shows, and this narrows nothing -- it is how the grid is drawn, which is the question
// the span answers too. Held per class because the one teacher who needs it is the one whose
// classes do not all run at the same time of day.

const A = 'sec-a' as SectionId
const B = 'sec-b' as SectionId

const fresh = () => createUiPrefsStore(`test-${Math.random()}`)

describe('the hours a class draws its grid on', () => {
  it('starts out said for no class', () => {
    // Absent is not the same as the default written down: absent means the class goes on
    // taking its hours from its own blocks, so a class nobody has touched is never pinned to
    // whatever the default happened to be the day the preference was made.
    expect(fresh().getState().calendarHours).toEqual({})
  })

  it('remembers either end on its own', () => {
    // Wanting the empty afternoon off the bottom is a whole answer, and being made to name a
    // start as well is being asked for one a teacher has not got.
    const store = fresh()
    store.getState().setCalendarHours(A, { to: timeOfDay('15:00') })
    expect(store.getState().calendarHours[A]).toEqual({ to: timeOfDay('15:00') })

    store.getState().setCalendarHours(A, { from: timeOfDay('09:00'), to: timeOfDay('15:00') })
    expect(store.getState().calendarHours[A]).toEqual({
      from: timeOfDay('09:00'),
      to: timeOfDay('15:00'),
    })
  })

  it('keeps one class answer clear of another', () => {
    const store = fresh()
    store.getState().setCalendarHours(A, { from: timeOfDay('09:00') })
    store.getState().setCalendarHours(B, { from: timeOfDay('11:00') })
    expect(store.getState().calendarHours[A]).toEqual({ from: timeOfDay('09:00') })
    expect(store.getState().calendarHours[B]).toEqual({ from: timeOfDay('11:00') })
  })

  it('drops the class rather than writing the default in', () => {
    // What "cleared" has to mean. Setting the default explicitly would pin the class to those
    // hours for ever, so the grid would stop following its blocks -- and a block added
    // outside them would be hidden by a preference the teacher no longer holds.
    const store = fresh()
    store.getState().setCalendarHours(A, { from: timeOfDay('09:00'), to: timeOfDay('15:00') })
    store.getState().setCalendarHours(A, null)
    expect(store.getState().calendarHours).toEqual({})
    expect(A in store.getState().calendarHours).toBe(false)
  })

  it('leaves the other classes alone when one is cleared', () => {
    const store = fresh()
    store.getState().setCalendarHours(A, { from: timeOfDay('09:00') })
    store.getState().setCalendarHours(B, { from: timeOfDay('11:00') })
    store.getState().setCalendarHours(A, null)
    expect(store.getState().calendarHours).toEqual({ [B]: { from: timeOfDay('11:00') } })
  })

  it('survives switching class, which withdraws nothing', () => {
    // setSection resets the filters, deliberately. It must not reset this: the map holds
    // every class's answer at once, and moving to another class is not a teacher taking back
    // what they said about the one they left.
    const store = fresh()
    store.getState().setCalendarHours(A, { from: timeOfDay('09:00') })
    store.getState().setSection(B)
    expect(store.getState().calendarHours[A]).toEqual({ from: timeOfDay('09:00') })
  })

  it('is written down, so it outlives a restart', () => {
    // The whole point of it being a preference. Built twice against the same storage name,
    // which is what a relaunch is.
    const name = `test-${Math.random()}`
    createUiPrefsStore(name)
      .getState()
      .setCalendarHours(A, { from: timeOfDay('09:00'), to: timeOfDay('14:00') })
    expect(createUiPrefsStore(name).getState().calendarHours[A]).toEqual({
      from: timeOfDay('09:00'),
      to: timeOfDay('14:00'),
    })
  })
})
