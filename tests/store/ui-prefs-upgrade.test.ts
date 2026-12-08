import { beforeEach, describe, expect, it } from 'vitest'

import { createUiPrefsStore, defaultCalendarFilters } from '@/store'

// Opening a preference file written by an older release.
//
// The migration chain had no test at all, which is the worst place in the app not to have
// one: a fresh install never runs it, so no amount of local clicking exercises it, and a
// mistake there lands on somebody else's machine as a reset preference or a store that
// refuses to load. Every release from here adds a step to this chain.
//
// Seeded through localStorage because that is where zustand's persist middleware reads from,
// and the store is built after the seed so the middleware finds it on the way up.

const KEY = 'test-upgrade'

function storedAt(version: number, state: Record<string, unknown>) {
  localStorage.setItem(KEY, JSON.stringify({ version, state }))
  return createUiPrefsStore(KEY).getState()
}

beforeEach(() => {
  localStorage.clear()
})

// Version 15 is what every existing teacher has: the keys that existed then and none that
// did not. Non-default answers throughout, so a migration that quietly reset everything
// reads differently from one that carried it forward.
const v15 = {
  view: 'calendar',
  sectionId: null,
  calendarSpan: 'month',
  calendarFilters: { on: null, studentId: null, alsoSections: [] },
  listsLayout: 'grid',
  setupPanel: 'class',
  theme: 'dark',
  cellHints: false,
  shadeByPerformance: true,
  backupReminderDays: 30,
}

describe('a preference file from the last release', () => {
  it('gains the hours a class draws its grid on, set to nothing', () => {
    // Empty rather than the default written down: every class goes on taking its hours from
    // its own blocks, which is what the grid did before this release. A migration that wrote
    // the default in would pin every existing class to whatever it happened to be today.
    const prefs = storedAt(15, v15)
    expect(prefs.calendarHours).toEqual({})
  })

  it('keeps every answer the teacher had already given', () => {
    const prefs = storedAt(15, v15)
    expect(prefs.calendarSpan).toBe('month')
    expect(prefs.theme).toBe('dark')
    expect(prefs.cellHints).toBe(false)
    expect(prefs.shadeByPerformance).toBe(true)
    expect(prefs.backupReminderDays).toBe(30)
    expect(prefs.view).toBe('calendar')
  })

  it('leaves the tab it was on alone', () => {
    // The Schedule tab existed at 15, so nothing about this upgrade should move a teacher
    // off it. A migration that reset `view` would open everybody on Grades.
    expect(storedAt(15, { ...v15, view: 'lists' }).view).toBe('lists')
  })
})

describe('a preference file from further back', () => {
  it('gains the Lists tab at its defaults', () => {
    // Version 14 added Lists. Before it there is nothing to say about which column the
    // grouped view shows or which shape the tab opens in.
    const prefs = storedAt(13, { view: 'grid', theme: 'light' })
    expect(prefs.listsLayout).toBe('grid')
    expect(prefs.listFilters).toBeDefined()
    expect(prefs.calendarHours).toEqual({})
  })

  it('gains the Schedule tab at its defaults', () => {
    // Version 12 added Schedule: no day in view, no student narrowed, no other classes.
    const prefs = storedAt(11, { view: 'grid' })
    expect(prefs.calendarSpan).toBe('week')
    expect(prefs.calendarFilters).toEqual(defaultCalendarFilters)
    expect(prefs.calendarHours).toEqual({})
  })

  it('opens Setup on Class, as Setup always opened', () => {
    expect(storedAt(14, { view: 'grid' }).setupPanel).toBe('class')
  })

  it('comes up at all from the oldest shape there is', () => {
    // Nothing but a version. Every step spreads over whatever was stored, so the whole chain
    // has to survive a state with none of the keys it reads.
    const prefs = storedAt(1, {})
    expect(prefs.calendarSpan).toBe('week')
    expect(prefs.calendarHours).toEqual({})
    expect(prefs.listsLayout).toBe('grid')
    expect(prefs.setupPanel).toBe('class')
    // The empty list, not a list holding nothing: version 17 widens a single id into a
    // list of one, and a file that never held an id must not arrive narrowed to undefined.
    expect(prefs.gradeFilters.subjectIds).toEqual([])
    expect(prefs.behaviorFilters.studentIds).toEqual([])
    expect(prefs.contactFilters.methodIds).toEqual([])
    expect(prefs.benchmarkFilters.subjectIds).toEqual([])
  })

  // Every filter came to hold several choices at once. A teacher who had a tab narrowed to
  // one thing should find it narrowed to that one thing still.
  //
  // Stored at 16, the current version, which is the case that matters and the one a
  // migration step could not answer: zustand does not run `migrate` at all when the stored
  // version already matches, and an unreleased 16 build is exactly what wrote these keys.
  // See the note on `merge`.
  it('carries a single chosen id into a list of one', () => {
    const prefs = storedAt(16, {
      ...v15,
      calendarHours: {},
      calendarBehaviors: 'interfering',
      gradeFilters: {
        subjectId: 'sub-1',
        standardId: 'std-2',
        categoryId: null,
        search: 'quiz',
        sort: 'title',
      },
      behaviorFilters: {
        studentId: 'stu-1',
        behaviorId: null,
        antecedentId: 'ant-3',
        consequenceId: null,
        search: '',
        sort: 'oldest',
      },
      contactFilters: { studentId: 'stu-2', methodId: 'met-1', search: '', sort: 'newest' },
      benchmarkFilters: { subjectId: 'sub-9', benchmarkId: 'bm-1', search: '' },
    })
    expect(prefs.gradeFilters.subjectIds).toEqual(['sub-1'])
    expect(prefs.gradeFilters.standardIds).toEqual(['std-2'])
    // Nothing chosen becomes nothing chosen, rather than a list holding null.
    expect(prefs.gradeFilters.categoryIds).toEqual([])
    // The rest of the object is untouched: only the filters widened.
    expect(prefs.gradeFilters.search).toBe('quiz')
    // The sort the grade filters once carried is gone: the list is in the teacher's own
    // order now, so there is nothing to choose between.
    expect(prefs.behaviorFilters.studentIds).toEqual(['stu-1'])
    expect(prefs.behaviorFilters.antecedentIds).toEqual(['ant-3'])
    expect(prefs.behaviorFilters.behaviorIds).toEqual([])
    expect(prefs.contactFilters.studentIds).toEqual(['stu-2'])
    expect(prefs.contactFilters.methodIds).toEqual(['met-1'])
    expect(prefs.benchmarkFilters.subjectIds).toEqual(['sub-9'])
    // Which test the grid shows is not a filter, and does not become a list.
    expect(prefs.benchmarkFilters.benchmarkId).toBe('bm-1')
    // The calendar's overlay was one answer out of off, all and the two kinds.
    expect(prefs.calendarBehaviors).toEqual(['interfering'])
  })

  // Off and All were answers of the old control that are not kinds, so they are the two the
  // pass has to translate rather than wrap.
  it('reads the calendar overlay off as nothing drawn and all as both kinds', () => {
    expect(storedAt(16, { ...v15, calendarBehaviors: 'off' }).calendarBehaviors).toEqual([])
    expect(storedAt(16, { ...v15, calendarBehaviors: 'all' }).calendarBehaviors).toEqual([
      'interfering',
      'desired',
    ])
  })

  // The list as it stands now, which must come back untouched rather than being wrapped
  // again: merge runs on every rehydration, so this pass sees its own output.
  it('leaves a list of kinds alone', () => {
    const prefs = storedAt(16, { ...v15, calendarBehaviors: ['desired'] })
    expect(prefs.calendarBehaviors).toEqual(['desired'])
  })

  // The Lists filter from before its categories, at the version that is current: migrate
  // does not run on it, so only merge can give it the list the picker reads.
  it('gains no categories on the Lists filter, and keeps the list it was showing', () => {
    const prefs = storedAt(17, {
      ...v15,
      listFilters: { listId: 'lst-1', studentId: null, search: '' },
    })
    expect(prefs.listFilters.categoryIds).toEqual([])
    expect(prefs.listFilters.listId).toBe('lst-1')
  })

  // Stored at the version that is current, from before the behavior charts could count
  // episodes: migrate does not run on it, so only merge can give it the setting.
  it('counts behaviors one record at a time, with the gap ready at thirty minutes', () => {
    const prefs = storedAt(17, v15)
    expect(prefs.behaviorCounting).toEqual({ mode: 'isolated', gapMinutes: 30 })
  })

  it('keeps the gap a teacher set, filling in a missing mode', () => {
    const prefs = storedAt(17, { ...v15, behaviorCounting: { gapMinutes: 45 } })
    expect(prefs.behaviorCounting).toEqual({ mode: 'isolated', gapMinutes: 45 })
  })

  it('is untouched when it is already current', () => {
    const current = createUiPrefsStore(`test-${Math.random()}`).getState()
    const prefs = storedAt(16, { ...v15, calendarHours: { 'sec-1': { from: '09:00' } } })
    expect(prefs.calendarHours).toEqual({ 'sec-1': { from: '09:00' } })
    expect(prefs.calendarSpan).toBe('month')
    // And a fresh install starts where the chain ends up.
    expect(current.calendarHours).toEqual({})
  })
})
