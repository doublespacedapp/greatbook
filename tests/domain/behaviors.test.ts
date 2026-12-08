import { describe, expect, it } from 'vitest'

import {
  type CalendarDate,
  type DateRange,
  calendarDate,
  weekdayOf,
  weekdaysBetween,
} from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import {
  selectBehaviorDay,
  selectBehaviorGridModel,
  selectBehaviorLog,
  selectBehaviorTrends,
} from '@/store'

describe('the weekdays of a span', () => {
  it('drops Saturdays and Sundays and keeps everything else', () => {
    const days = weekdaysBetween(calendarDate('2026-09-07'), calendarDate('2026-09-13'))
    expect(days).toEqual(['2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10', '2026-09-11'])
  })

  it('gives one day for a span of one weekday, and none for a weekend', () => {
    expect(weekdaysBetween(calendarDate('2026-09-07'), calendarDate('2026-09-07'))).toHaveLength(1)
    expect(weekdaysBetween(calendarDate('2026-09-12'), calendarDate('2026-09-13'))).toHaveLength(0)
  })

  // weekdayOf reads the date in UTC, which is the whole reason it exists rather than a
  // new Date() at each call site. A known Monday and a known Saturday: read locally, both
  // would come back as the day before on any machine west of Greenwich, sliding every
  // column of a term one place for most of the teachers using this.
  it('reads a date in UTC, not wherever the machine is set', () => {
    expect(weekdayOf(calendarDate('2026-09-07'))).toBe(1)
    expect(weekdayOf(calendarDate('2026-09-12'))).toBe(6)
  })
})

// A grading period as the range of dates it covers, which is all a filter needs of one
// now that nothing is filed under a period by name.
function spanOf(term: { startDate: CalendarDate; endDate: CalendarDate }): DateRange {
  return { start: term.startDate, end: term.endDate }
}

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
  const term = b.term(section, 'Quarter 1', '2026-09-01', '2026-09-30')
  const ada = b.student('Ada', 'Lovelace')
  const bo = b.student('Bo', 'Diddley')
  const [, boEnrollment] = b.enroll(section, [ada, bo])
  if (boEnrollment !== undefined) {
    boEnrollment.status = { kind: 'withdrawn', date: calendarDate('2026-09-20') }
  }
  const calling = b.behavior(section, 'Calling out', 'interfering')
  const helping = b.behavior(section, 'Helped a classmate', 'desired')
  const transition = b.antecedent(section, 'Transition')

  // Two on one Monday, one of each kind, plus one with no time at all.
  b.behaviorRecord({ student: ada, behavior: calling, date: '2026-09-14', time: '10:15' })
  b.behaviorRecord({ student: ada, behavior: helping, date: '2026-09-14', time: '09:05' })
  b.behaviorRecord({ student: ada, behavior: calling, date: '2026-09-14' })
  // A Saturday, which has no weekday column of its own.
  b.behaviorRecord({ student: ada, behavior: calling, date: '2026-09-12' })
  // The withdrawn student, who is out of the grid but not out of the log.
  b.behaviorRecord({
    student: bo,
    behavior: calling,
    date: '2026-09-15',
    antecedents: [transition],
  })

  return { gb: b.build(), term, section, ada, bo }
}

describe('the behaviors grid', () => {
  it('gives the term one column per weekday', () => {
    const { gb, section, term } = setup()
    const model = selectBehaviorGridModel(gb, section.id, spanOf(term))
    // September 2026 has 22 weekdays, and one Saturday was recorded on.
    expect(model.columns).toHaveLength(23)
    expect(model.columns.filter((c) => c.isFirstOfWeek)).toHaveLength(4)
  })

  // Without this a Saturday note would land in no column at all: something the teacher
  // entered and then cannot see.
  it('keeps a column for a weekend day something was recorded on', () => {
    const { gb, section, term } = setup()
    const model = selectBehaviorGridModel(gb, section.id, spanOf(term))
    expect(model.columns.map((c) => c.date)).toContain('2026-09-12')
  })

  it('counts a day by kind rather than listing it', () => {
    const { gb, section, term, ada } = setup()
    const model = selectBehaviorGridModel(gb, section.id, spanOf(term))
    const row = model.rows.find((r) => r.student.id === ada.id)
    const monday = model.columns.findIndex((c) => c.date === '2026-09-14')
    // Three records, each naming one behavior, so records is their sum here. A record
    // naming two behaviors of one kind would still be one of each number.
    expect(row?.cells[monday]).toEqual({ records: 3, interfering: 2, desired: 1 })
    expect(row?.interfering).toBe(3)
    expect(row?.desired).toBe(1)
  })

  it('shows active students only, the way the other grids do', () => {
    const { gb, section, term, bo } = setup()
    const model = selectBehaviorGridModel(gb, section.id, spanOf(term))
    expect(model.rows.map((r) => r.student.id)).not.toContain(bo.id)
  })

  // No period chosen means all of them, which is what the same stored filter means to the
  // grades grid and the trends charts. It used to mean nothing to show, and the behaviors
  // tab papered over that by quietly substituting whichever period today fell in.
  it('spans every grading period when none is chosen', () => {
    const { gb, section, first, second } = setupTwoTerms()

    const one = selectBehaviorGridModel(gb, section.id, spanOf(first))
    const dates = one.columns.map((c) => c.date)
    expect(dates).toContain('2026-09-14')
    expect(dates).not.toContain('2026-10-14')

    const all = selectBehaviorGridModel(gb, section.id, {})
    const allDates = all.columns.map((c) => c.date)
    expect(allDates).toContain('2026-09-14')
    expect(allDates).toContain('2026-10-14')
    // Both periods' weekdays, and every column still in date order.
    expect(all.columns).toHaveLength(one.columns.length + second.weekdays)
    expect(allDates).toEqual([...allDates].sort())
  })

  // A record only counts once even where periods touch, or the totals down a row would
  // double for any day two of them share.
  it('counts a day once when two periods cover it', () => {
    const { gb, section, ada } = setupTwoTerms({ overlapping: true })
    const all = selectBehaviorGridModel(gb, section.id, {})
    const row = all.rows.find((r) => r.student.id === ada.id)
    const day = all.columns.filter((c) => c.date === '2026-09-14')
    expect(day).toHaveLength(1)
    expect(row?.interfering).toBe(1)
  })

  // No grading periods is no longer on its own a reason to show nothing: the columns come
  // from the days the class has records on, so a class that never set periods up still
  // gets a grid. What empties it is having nothing dated at all.
  it('has nothing to show for a class with no grading periods and nothing recorded', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
    b.enroll(section, [b.student('Ada', 'Lovelace')])
    expect(selectBehaviorGridModel(b.build(), section.id, {})).toEqual({
      columns: [],
      rows: [],
    })
  })

  it('gives a class with no grading periods a column for each day it recorded on', () => {
    const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
    const ada = b.student('Ada', 'Lovelace')
    b.enroll(section, [ada])
    const calling = b.behavior(section, 'Calling out', 'interfering')
    b.behaviorRecord({ student: ada, behavior: calling, date: '2026-09-14' })
    const model = selectBehaviorGridModel(b.build(), section.id, {})
    expect(model.columns.map((c) => c.date)).toEqual(['2026-09-14'])
  })
})

// Two grading periods with a record in each, for the questions that only have an answer
// when there is more than one period to span.
function setupTwoTerms(options: { overlapping?: boolean } = {}) {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
  const first = b.term(section, 'Quarter 1', '2026-09-01', '2026-09-30')
  // Overlapping on purpose in one case: two periods that both cover mid-September, so a
  // day they share has to arrive as one column rather than two.
  const second =
    options.overlapping === true
      ? b.term(section, 'Quarter 2', '2026-09-10', '2026-09-20')
      : b.term(section, 'Quarter 2', '2026-10-01', '2026-10-31')
  const ada = b.student('Ada', 'Lovelace')
  b.enroll(section, [ada])
  const calling = b.behavior(section, 'Calling out', 'interfering')
  b.behaviorRecord({ student: ada, behavior: calling, date: '2026-09-14' })
  if (options.overlapping !== true)
    b.behaviorRecord({ student: ada, behavior: calling, date: '2026-10-14' })
  return {
    gb: b.build(),
    section,
    ada,
    first,
    second: {
      ...second,
      weekdays: weekdaysBetween(calendarDate(second.startDate), calendarDate(second.endDate))
        .length,
    },
  }
}

describe('one day', () => {
  // "Sometime today" cannot honestly be placed between half past nine and ten, so it goes
  // after both rather than being guessed at.
  it('runs by the clock, with the untimed record last', () => {
    const { gb, ada } = setup()
    const day = selectBehaviorDay(gb, ada.id, calendarDate('2026-09-14'))
    expect(day.map((e) => e.record.timeOfDay)).toEqual(['09:05', '10:15', undefined])
  })

  it('looks up the words a panel shows', () => {
    const { gb, bo } = setup()
    const day = selectBehaviorDay(gb, bo.id, calendarDate('2026-09-15'))
    expect(day[0]?.behaviors[0]?.name).toBe('Calling out')
    expect(day[0]?.antecedents.map((a) => a.name)).toEqual(['Transition'])
  })
})

describe('the log', () => {
  // Every record the class has, in the order the log opens on. The log comes back flat
  // now rather than grouped by day, which is what lets it be sorted by anything other
  // than the date; the list groups it under date headings itself.
  const noFilter = {
    studentIds: [],
    behaviorIds: [],
    antecedentIds: [],
    consequenceIds: [],
    kinds: [],
    range: {},
    search: '',
    sort: 'newest' as const,
  }

  const daysOf = (entries: { record: { date: string } }[]) => [
    ...new Set(entries.map((e) => e.record.date)),
  ]

  it('reads newest day first', () => {
    const { gb, section } = setup()
    const log = selectBehaviorLog(gb, section.id, noFilter)
    expect(daysOf(log)).toEqual(['2026-09-15', '2026-09-14', '2026-09-12'])
  })

  it('reads oldest day first when asked', () => {
    const { gb, section } = setup()
    const log = selectBehaviorLog(gb, section.id, { ...noFilter, sort: 'oldest' })
    expect(daysOf(log)).toEqual(['2026-09-12', '2026-09-14', '2026-09-15'])
  })

  // Sorting by child is the reason the log stopped coming back grouped by day: a grouping
  // by date is an ordering by date, so this order had no way to exist.
  it('reads by child when asked, keeping each child’s records together', () => {
    const { gb, section, ada, bo } = setup()
    const log = selectBehaviorLog(gb, section.id, { ...noFilter, sort: 'student' })
    const ids = log.map((e) => e.record.studentId)
    // Diddley before Lovelace, and neither child's records interrupted by the other's.
    expect(ids.indexOf(bo.id)).toBeLessThan(ids.indexOf(ada.id))
    const runs = ids.filter((id, i) => i === 0 || ids[i - 1] !== id)
    expect(runs).toEqual([bo.id, ada.id])
  })

  // The grid is where a term is read; the log is where anyone looking back at a child who
  // has since left will find them.
  it('keeps a withdrawn student', () => {
    const { gb, section, bo } = setup()
    const log = selectBehaviorLog(gb, section.id, noFilter)
    expect(log.map((e) => e.record.studentId)).toContain(bo.id)
  })

  it('narrows to one student', () => {
    const { gb, section, bo } = setup()
    const log = selectBehaviorLog(gb, section.id, { ...noFilter, studentIds: [bo.id] })
    expect(log).toHaveLength(1)
  })

  // Two names chosen keep a record holding either. A filter that had quietly stayed
  // single-select would answer with one of the two counts; one that required both would
  // answer with nothing, since no record here holds them both.
  it('keeps a record naming any of the behaviors chosen', () => {
    const { gb, section } = setup()
    const byName = (name: string) => {
      const found = Object.values(gb.behaviors).find((x) => x.name === name)
      if (found === undefined) throw new Error('fixture changed')
      return found.id
    }
    const calling = byName('Calling out')
    const helping = byName('Helped a classmate')
    const log = (ids: readonly (typeof calling)[]) =>
      selectBehaviorLog(gb, section.id, { ...noFilter, behaviorIds: ids })

    expect(log([calling, helping])).toHaveLength(log([calling]).length + log([helping]).length)
    expect(log([calling, helping]).length).toBeGreaterThan(log([calling]).length)
    // And every record, which is what choosing nothing means.
    expect(log([calling, helping])).toHaveLength(log([]).length)
  })

  // A record names behaviors, not a kind, so this reads each name to what it is. The
  // fixture holds four interfering records and one desired one.
  it('narrows to one kind of behavior', () => {
    const { gb, section } = setup()
    const byKind = (kinds: readonly ('interfering' | 'desired')[]) =>
      selectBehaviorLog(gb, section.id, { ...noFilter, kinds })
    expect(byKind(['interfering'])).toHaveLength(4)
    expect(byKind(['desired'])).toHaveLength(1)
    // Both kinds is every record, and so is neither: with two kinds those are one answer,
    // which is why the picker's empty list reads as All here.
    expect(byKind(['interfering', 'desired'])).toHaveLength(5)
    expect(byKind([])).toHaveLength(5)
  })

  it('narrows to a range of dates', () => {
    const { gb, section } = setup()
    const log = selectBehaviorLog(gb, section.id, {
      ...noFilter,
      range: { start: calendarDate('2026-09-14'), end: calendarDate('2026-09-14') },
    })
    expect(daysOf(log)).toEqual(['2026-09-14'])
  })

  // Everything on the row is searchable, which is the whole point of the box: a teacher
  // works from a fragment and cannot know which field it landed in.
  it('finds a record by its behavior', () => {
    const { gb, section } = setup()
    const all = selectBehaviorLog(gb, section.id, noFilter)
    const calling = all.filter((e) => e.behaviors.some((b) => b.name === 'Calling out'))
    const found = selectBehaviorLog(gb, section.id, { ...noFilter, search: 'calling' })
    expect(found.map((e) => e.record.id)).toEqual(calling.map((e) => e.record.id))
    expect(found.length).toBeGreaterThan(0)
    expect(found.length).toBeLessThan(all.length)
  })

  // The child's name is on the row, so it is searchable too -- and it is the field a
  // teacher is most likely to reach for.
  it('finds a record by its student, including one who has left', () => {
    const { gb, section, bo } = setup()
    const found = selectBehaviorLog(gb, section.id, { ...noFilter, search: 'diddley' })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((e) => e.record.studentId === bo.id)).toBe(true)
  })

  it('finds nothing for words no record holds', () => {
    const { gb, section } = setup()
    expect(selectBehaviorLog(gb, section.id, { ...noFilter, search: 'nothing here' })).toEqual([])
  })
})

describe('behavior trends', () => {
  it('buckets a term into school days, keeping the quiet ones', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const dates = trends.days.map((d) => d.date)
    // Every school day is a bar whether or not anything happened on it: a missing day
    // would read as one bad two days.
    expect(dates).toEqual([...dates].sort())
    // A weekend day is there only for what was recorded on it.
    expect(trends.days.every((d) => (weekdayOf(d.date) % 6 === 0 ? d.count > 0 : true))).toBe(true)
    expect(dates).toContain('2026-09-15')
    expect(dates).toContain('2026-09-16')
    expect(trends.days.some((d) => d.interfering === 0 && d.desired === 0)).toBe(true)
  })

  // A Saturday is drawn when something happened on it, and not otherwise.
  it('adds a weekend day only when it was recorded on', () => {
    const b2 = new GradebookBuilder('w', '2026-27', 'oneClassManySubjects')
    const room = b2.section('Room 2', 2, { tabs: { behaviors: true } })
    const kid = b2.student('Cy', 'Twombly')
    b2.enroll(room, [kid])
    const shouting = b2.behavior(room, 'Calling out', 'interfering')
    b2.behaviorRecord({ student: kid, behavior: shouting, date: '2026-09-11', time: '10:15' })
    b2.behaviorRecord({ student: kid, behavior: shouting, date: '2026-09-19', time: '10:15' })
    const trends = selectBehaviorTrends(b2.build(), room.id, {}, {})
    expect(trends.days.map((d) => d.date)).toEqual([
      '2026-09-11',
      '2026-09-14',
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
      '2026-09-18',
      '2026-09-19',
    ])
    expect(trends.days.at(-1)?.students).toEqual([
      expect.objectContaining({ name: 'Twombly, Cy', count: 1 }),
    ])
  })

  it('keeps the two kinds apart rather than netting them off', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const week = trends.days.filter((d) => d.date >= '2026-09-14' && d.date <= '2026-09-18')
    expect(week.reduce((n, d) => n + d.interfering, 0)).toBe(3)
    expect(week.reduce((n, d) => n + d.desired, 0)).toBe(1)
    // Who and what made each day up, for the hover.
    for (const d of week) expect(d.students.reduce((n, s) => n + s.count, 0)).toBe(d.count)
  })

  it('narrows to one student', () => {
    const { gb, section, term, bo } = setup()
    const all = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), { studentId: bo.id })
    expect(one.total).toBe(1)
    expect(one.total).toBeLessThan(all.total)
  })

  it('ranks what was recorded and what came before it', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    expect(trends.behaviors[0]?.name).toBe('Calling out')
    expect(trends.behaviors[0]?.count).toBe(4)
    expect(trends.antecedents.map((a) => a.name)).toEqual(['Transition'])
  })

  // "When does this happen" answered from half the records is a different answer, so the
  // ones with no time are counted separately rather than quietly left out.
  it('counts the hours it can and says how many it cannot', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    expect(trends.hours.map(({ hour, count }) => ({ hour, count }))).toEqual([
      { hour: 9, count: 1 },
      { hour: 10, count: 1 },
    ])
    expect(trends.untimed).toBe(3)
  })

  it('reads every grading period when none is chosen', () => {
    const { gb, section, term } = setup()
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const all = selectBehaviorTrends(gb, section.id, {}, {})
    // One term in the fixture, so all of them and that one are the same answer. What is
    // pinned here is that no period chosen means every period rather than none.
    expect(all.total).toBe(one.total)
    expect(all.total).toBeGreaterThan(0)
  })

  // The opposite of what this used to assert, and for the reason the grid changed too: a
  // class with no grading periods is no longer a class with nothing to show. The chart is
  // bounded by a range now, and a range with open ends is closed by the days the class has
  // records on -- so what a teacher recorded is charted whether or not they ever set a
  // quarter up.
  it('charts a class with no grading periods from the days it recorded on', () => {
    const b2 = new GradebookBuilder('n', '2026-27', 'oneClassManySubjects')
    const bare = b2.section('Room 2', 2, { tabs: { behaviors: true } })
    const kid = b2.student('Cy', 'Twombly')
    b2.enroll(bare, [kid])
    const shouting = b2.behavior(bare, 'Calling out', 'interfering')
    b2.behaviorRecord({ student: kid, behavior: shouting, date: '2026-09-14', time: '10:15' })
    const gb = b2.build()
    const trends = selectBehaviorTrends(gb, bare.id, {}, {})
    expect(trends.total).toBe(1)
    expect(trends.days).toHaveLength(1)
  })

  // What does empty it: nothing dated to bound the chart with.
  it('has nothing to say for a class that has recorded nothing', () => {
    const b2 = new GradebookBuilder('n2', '2026-27', 'oneClassManySubjects')
    const bare = b2.section('Room 2', 2, { tabs: { behaviors: true } })
    b2.enroll(bare, [b2.student('Cy', 'Twombly')])
    const gb = b2.build()
    expect(selectBehaviorTrends(gb, bare.id, {}, {}).total).toBe(0)
    expect(selectBehaviorTrends(gb, bare.id, {}, {}).days).toEqual([])
  })

  it('narrows to one behavior', () => {
    const { gb, section, term } = setup()
    const all = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const callingOut = all.behaviors.find((b) => b.name === 'Calling out')
    expect(callingOut).toBeDefined()
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), {
      behaviorIds: [callingOut?.id as never],
    })
    expect(one.total).toBe(4)
    expect(one.behaviors.map((b) => b.name)).toEqual(['Calling out'])
  })

  it('narrows to one antecedent', () => {
    const { gb, section, term } = setup()
    const all = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const transition = all.antecedents.find((a) => a.name === 'Transition')
    expect(transition).toBeDefined()
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), {
      antecedentIds: [transition?.id as never],
    })
    expect(one.total).toBe(transition?.count)
    expect(one.antecedents.map((a) => a.name)).toEqual(['Transition'])
  })

  // Narrowing to one kind empties the other half of the week chart rather than
  // rescaling it, which is the point: a run of good days read on its own.
  it('narrows to one kind', () => {
    const { gb, section, term } = setup()
    const interfering = selectBehaviorTrends(gb, section.id, spanOf(term), {
      kinds: ['interfering'],
    })
    const desired = selectBehaviorTrends(gb, section.id, spanOf(term), { kinds: ['desired'] })
    const all = selectBehaviorTrends(gb, section.id, spanOf(term), {})

    expect(interfering.total + desired.total).toBe(all.total)
    expect(interfering.days.every((d) => d.desired === 0)).toBe(true)
    expect(desired.days.every((d) => d.interfering === 0)).toBe(true)
  })

  // Every week of the term stays a bar however hard the filter narrows, so a quiet
  // stretch still reads as quiet rather than vanishing.
  it('keeps the whole term of days under any filter', () => {
    const { gb, section, term } = setup()
    const all = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), { kinds: ['desired'] })
    expect(one.days).toHaveLength(all.days.length)
  })

  // The five school days whether or not anything happened on them, because a quiet Friday
  // is the answer this chart exists to give and a Friday missing from the axis is not an
  // answer at all. The Saturday is here because something was recorded on it, which is the
  // same compromise the grid's columns keep.
  it('gives every school day a bar, and a weekend day only when it was recorded on', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    expect(trends.weekdays.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6])
  })

  // The same counting the week bars use: one record is one thing that happened, and the two
  // kinds are what it was made of rather than a division of it.
  it('counts records for a day and keeps the two kinds apart', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const monday = trends.weekdays.find((d) => d.weekday === 1)
    expect(monday?.count).toBe(3)
    expect(monday?.interfering).toBe(2)
    expect(monday?.desired).toBe(1)
    expect(trends.weekdays.find((d) => d.weekday === 5)?.count).toBe(0)
  })

  // The hover on the whole class. A withdrawn child is the case worth pinning: the roster
  // has lost them, so a breakdown built from the roster would have a blank or a raw id here.
  it('names the children behind a day, including one who has left', () => {
    const { gb, section, term, ada, bo } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    expect(trends.weekdays.find((d) => d.weekday === 1)?.students).toEqual([
      { id: ada.id, name: 'Lovelace, Ada', count: 3 },
    ])
    expect(trends.weekdays.find((d) => d.weekday === 2)?.students).toEqual([
      { id: bo.id, name: 'Diddley, Bo', count: 1 },
    ])
  })

  // The hover on one child, which counts behaviors named rather than records: the Monday
  // above is three records and three behaviors, and a record naming two would make those
  // two different numbers.
  it('names the behaviors behind a day, ranked', () => {
    const { gb, section, term } = setup()
    const trends = selectBehaviorTrends(gb, section.id, spanOf(term), {})
    const monday = trends.weekdays.find((d) => d.weekday === 1)
    expect(monday?.behaviors.map((b) => [b.name, b.count])).toEqual([
      ['Calling out', 2],
      ['Helped a classmate', 1],
    ])
  })

  // The sibling of the week assertion above: the school days survive any narrowing, so a
  // day the filter emptied reads as empty. The Saturday goes, having held nothing desired.
  it('keeps every school day under any filter', () => {
    const { gb, section, term } = setup()
    const one = selectBehaviorTrends(gb, section.id, spanOf(term), { kinds: ['desired'] })
    expect(one.weekdays.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5])
    expect(one.weekdays.find((d) => d.weekday === 1)?.count).toBe(1)
    expect(one.weekdays.find((d) => d.weekday === 2)?.count).toBe(0)
  })

  // What empties the row of days is the same thing that empties the weeks: nothing dated to
  // bound the chart with. A class that has recorded nothing gets no chart rather than five
  // bars of zero.
  it('gives no days at all to a class that has recorded nothing', () => {
    const b2 = new GradebookBuilder('n3', '2026-27', 'oneClassManySubjects')
    const bare = b2.section('Room 2', 2, { tabs: { behaviors: true } })
    b2.enroll(bare, [b2.student('Cy', 'Twombly')])
    expect(selectBehaviorTrends(b2.build(), bare.id, {}, {}).weekdays).toEqual([])
  })
})

describe('behavior trends counted in episodes', () => {
  // One child's morning: three records twenty minutes apart, the middle one also naming a
  // desired behavior, then one an hour and a half later.
  function morning() {
    const b = new GradebookBuilder('e', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
    b.term(section, 'Quarter 2', '2026-11-01', '2026-11-30')
    const ada = b.student('Ada', 'Lovelace')
    b.enroll(section, [ada])
    const calling = b.behavior(section, 'Calling out', 'interfering')
    const roaming = b.behavior(section, 'Out of seat', 'interfering')
    const helping = b.behavior(section, 'Helped a classmate', 'desired')
    const transition = b.antecedent(section, 'Transition')
    const reminder = b.consequence(section, 'Reminder')
    const moved = b.consequence(section, 'Moved seats')
    const on = { student: ada, date: '2026-11-02' }
    b.behaviorRecord({
      ...on,
      behavior: calling,
      time: '09:00',
      antecedents: [transition],
      consequences: [reminder],
    })
    b.behaviorRecord({
      ...on,
      behavior: [roaming, helping],
      time: '09:20',
      consequences: [reminder],
    })
    b.behaviorRecord({ ...on, behavior: calling, time: '09:40', consequences: [moved] })
    b.behaviorRecord({ ...on, behavior: roaming, time: '11:10', antecedents: [transition] })
    return { gb: b.build(), section, calling, helping }
  }
  const episodes = { kind: 'episodes', gapMinutes: 30 } as const

  it('counts each episode once on the date, the weekday and the hour', () => {
    const { gb, section } = morning()
    const trends = selectBehaviorTrends(gb, section.id, {}, {}, episodes)
    expect(trends.units).toHaveLength(2)
    expect(trends.total).toBe(4)
    expect(trends.days[0]).toMatchObject({ interfering: 2, desired: 1, count: 2 })
    expect(trends.weekdays.find((d) => d.weekday === 1)?.count).toBe(2)
    expect(trends.hours.map(({ hour, count }) => [hour, count])).toEqual([
      [9, 1],
      [11, 1],
    ])
  })

  it('counts a name once for each episode that holds it', () => {
    const { gb, section } = morning()
    const trends = selectBehaviorTrends(gb, section.id, {}, {}, episodes)
    expect(trends.behaviors.map((t) => [t.name, t.count])).toEqual([
      ['Out of seat', 2],
      ['Calling out', 1],
      ['Helped a classmate', 1],
    ])
    expect(trends.consequences.map((t) => [t.name, t.count])).toEqual([
      ['Moved seats', 1],
      ['Reminder', 1],
    ])
  })

  it('ranks consequences when counting records too', () => {
    const { gb, section } = morning()
    const trends = selectBehaviorTrends(gb, section.id, {}, {})
    expect(trends.consequences.map((t) => [t.name, t.count])).toEqual([
      ['Reminder', 2],
      ['Moved seats', 1],
    ])
  })

  // An episode is what happened, so narrowing to one behavior keeps every episode it was
  // part of, whole.
  it('narrows after grouping, keeping the whole episode', () => {
    const { gb, section, helping } = morning()
    const trends = selectBehaviorTrends(gb, section.id, {}, { behaviorIds: [helping.id] }, episodes)
    expect(trends.units).toHaveLength(1)
    expect(trends.total).toBe(3)
    expect(trends.behaviors.map((t) => t.name)).toContain('Calling out')
  })

  it('draws each name along the days and hours the bars count', () => {
    const { gb, section } = morning()
    const trends = selectBehaviorTrends(gb, section.id, {}, {}, episodes)
    const monday = trends.weekdays.findIndex((d) => d.weekday === 1)
    const roaming = trends.byWeekday.behaviors.find((s) => s.name === 'Out of seat')
    expect(roaming?.counts[monday]).toBe(2)
    expect(roaming?.counts).toHaveLength(trends.weekdays.length)
    expect(trends.byHour.antecedents.find((s) => s.name === 'Transition')?.counts).toEqual([1, 1])
    expect(trends.byHour.consequences.map((s) => s.counts)).toEqual([
      [1, 0],
      [1, 0],
    ])
  })
})
