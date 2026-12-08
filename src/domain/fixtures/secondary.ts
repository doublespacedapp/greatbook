import { calendarDate } from '../dates'
import type { Gradebook, Section } from '../schema'
import { GradebookBuilder, rng } from './build'

// Two sections of Grade 7 math sharing one set of standards, weighted categories,
// one student who joined late. Exercises the many-classes shape. Names are fictional.

const periodThree: [string, string][] = [
  ['Ada', 'Lin'],
  ['Ben', 'Carver'],
  ['Chloe', 'Mbatha'],
  ['Dev', 'Raman'],
  ['Ella', 'Sorensen'],
  ['Finn', 'Gallagher'],
  ['Gia', 'Rossi'],
  ['Hugo', 'Almeida'],
]

const periodFive: [string, string][] = [
  ['Ivy', 'Park'],
  ['Jonah', 'Weiss'],
  ['Kira', 'Adeyemi'],
  ['Leo', 'Marchetti'],
  ['Mina', 'Haas'],
  ['Nico', 'Duarte'],
  ['Opal', 'Reyes'],
]

export function buildSecondaryGradebook(): Gradebook {
  const b = new GradebookBuilder('sec', '2026-27', 'manyClassesOneSubject')

  const weighted = {
    mode: { kind: 'weightedCategories' },
    missingTreatment: { kind: 'exclude' },
    tabs: { schedule: true, lists: true },
  } as const

  // Both periods teach the same course, so each gets its own copy of the same grading
  // periods, categories and standards. The two sets of quarters carry the same dates and
  // are otherwise unrelated: re-dating Period 3's would leave Period 5's where they are.
  const setUp = (section: Section) => {
    const math = b.subject('Math', '#2a78d6', '➗')
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-30')
    b.term(section, 'Quarter 2', '2026-11-02', '2027-01-22')
    const rp = b.standard(math, '7.RP', 'Ratios and proportional relationships')
    const ns = b.standard(math, '7.NS', 'The number system')
    return {
      section,
      math,
      q1,
      homework: b.category('Homework', { weight: 20 }),
      quiz: b.category('Quiz', { weight: 30, dropLowestN: 1 }),
      test: b.category('Test', { weight: 50 }),
      rp1: b.standard(math, '7.RP.A.1', 'Unit rates with fractions', rp),
      rp2: b.standard(math, '7.RP.A.2', 'Proportional relationships', rp),
      ns1: b.standard(math, '7.NS.A.1', 'Add and subtract rational numbers', ns),
    }
  }
  const three = setUp(b.section('Period 3 Math', 7, weighted))
  const five = setUp(b.section('Period 5 Math', 7, weighted))
  const p3 = three.section
  const p5 = five.section

  const p3Students = periodThree.map(([f, l]) => b.student(f, l))
  const p5Students = periodFive.map(([f, l]) => b.student(f, l))
  b.enroll(p3, p3Students)
  const lateJoiner = p5Students[p5Students.length - 1]
  b.enroll(
    p5,
    p5Students,
    lateJoiner === undefined ? {} : { [lateJoiner.id]: calendarDate('2026-09-21') },
  )

  // The same course plan, drawn from each class's own subjects, categories, and
  // standards.
  const planFor = (own: typeof three) =>
    [
      ['Unit rates practice', '2026-09-04', 10, own.homework, [own.rp1]],
      ['Rates quiz', '2026-09-11', 20, own.quiz, [own.rp1]],
      ['Proportions practice', '2026-09-18', 10, own.homework, [own.rp2]],
      ['Proportions quiz', '2026-09-25', 20, own.quiz, [own.rp2]],
      ['Integers practice', '2026-10-02', 10, own.homework, [own.ns1]],
      ['Unit 1 test', '2026-10-09', 50, own.test, [own.rp1, own.rp2, own.ns1]],
    ] as const

  for (const [section, students, seed, own] of [
    [p3, p3Students, 1, three],
    [p5, p5Students, 2, five],
  ] as const) {
    const assignments = planFor(own).map(([title, dueDate, points, category, tagged]) =>
      b.assignment({
        section,
        term: own.q1,
        subject: own.math,
        title,
        dueDate,
        points,
        category,
        standards: [...tagged],
      }),
    )
    students.forEach((student, si) => {
      const rand = rng(seed * 5000 + si * 131)
      const ability = 0.55 + rand() * 0.4
      assignments.forEach((a) => {
        if (student === lateJoiner && a.dueDate < calendarDate('2026-09-21')) return
        const roll = rand()
        if (roll < 0.06) {
          b.score(student, a, { kind: 'missing' })
          return
        }
        const pct = Math.min(1, Math.max(0.2, ability + (rand() - 0.5) * 0.3))
        const total = a.scoreType.kind === 'points' ? a.scoreType.total : 1
        b.score(student, a, { kind: 'scored', value: Math.round(pct * total) }, rand() < 0.08)
      })
    })
  }

  // A six-day rotation, which is the other half of what a schedule has to work for.
  //
  // The elementary fixture is the straight week; this is the case that justifies the block
  // holding one slot field rather than a weekday. Each class meets on three of the six
  // days, which is the ordinary secondary shape and the reason a rotation exists at all:
  // there is no weekday that means "the day Period 3 has math".
  //
  // The two classes share one schedule through a copy group, which is the bell schedule:
  // one set of period times kept in both, so re-timing the day is one edit rather than
  // two. It is the only shipped fixture where a copy group spans two classes, so it is
  // also the one place the interface for that can be seen without being set up by hand.
  const bell = b.copyGroup()
  const periods: [Section, number, string, string][] = [
    [p3, 2, '10:05', '10:55'],
    [p5, 4, '13:10', '14:00'],
  ]
  for (const [section, period, start, end] of periods) {
    b.rotation(section, 'Six-day cycle', {
      dayCount: 6,
      dayNames: ['1', '2', '3', '4', '5', '6'],
      anchorDate: '2026-09-01',
      copyGroup: bell,
    })
    const own = section === p3 ? three : five
    // Three of the six days, which is what a class that does not meet daily looks like.
    for (const slot of [0, 2, 4]) {
      b.block(
        section,
        { kind: 'cycleDay', slot },
        start,
        end,
        { subjectId: own.math.id },
        { note: `Period ${String(period)}` },
      )
    }
    // Prep on the days it does not meet, so the week shows the teacher's day too.
    for (const slot of [1, 3, 5]) {
      b.block(section, { kind: 'cycleDay', slot }, start, end, { label: 'Prep' }, { place: 'away' })
    }
    // One period that stops at the semester and is replaced. This is the January change,
    // and under recurrence it needs no second schedule: the old block ends, a new one
    // starts the next school day.
    b.block(
      section,
      { kind: 'cycleDay', slot: 1 },
      start,
      end,
      { label: 'Study hall' },
      { until: '2027-01-22' },
    )
    b.block(
      section,
      { kind: 'cycleDay', slot: 1 },
      start,
      end,
      { label: 'Lab' },
      { from: '2027-01-25' },
    )
  }

  // One assembly that ate a period, and the rotation moved back a day because of it.
  //
  // The shift is what makes this worth shipping: it is recorded once, on the day it
  // happened, and every day after it reads one lower for the rest of the year.
  // The lessons come off the date and the assembly is a block on it, which is how a day the
  // school ran but this class did not meet is written now. The turn is still spent, because
  // only a closure does not spend it -- which is what the shift below is measured against.
  b.noLessons(p3, '2026-10-14', 'Assembly')
  b.shiftCycle(p3, '2026-10-15', 3, 'The rotation moved back a day')

  // A column or two in each period, so the Lists tab has something in it whichever class a
  // teacher opens. Secondary keeps different things from an elementary room: a seat in a
  // fixed room, the device a student signed out, and who they work with on a lab.
  //
  // Each period keeps its own, which is the point rather than a limitation: these are
  // per-class by design, so Period 3's seating says nothing about Period 5's.
  for (const [section, students] of [
    [p3, p3Students],
    [p5, p5Students],
  ] as const) {
    const seats = b.list(
      section,
      'Lab table',
      { kind: 'choose', pickMany: false },
      { symbol: '🔬' },
    )
    const tables = [
      b.listOption(seats, 'Table A', { color: '#2a78d6' }),
      b.listOption(seats, 'Table B', { color: '#1baf7a' }),
      b.listOption(seats, 'Table C', { color: '#eda100' }),
    ]
    students.forEach((student, i) => {
      const table = tables[i % 3]
      if (table === undefined) return
      b.listEntry(seats, student, { kind: 'choose', optionIds: [table.id] })
    })

    const device = b.list(section, 'Chromebook number', { kind: 'number' }, { symbol: '💻' })
    students.slice(0, 5).forEach((student, i) => {
      b.listEntry(device, student, { kind: 'number', amount: 101 + i })
    })
  }

  return b.build()
}
