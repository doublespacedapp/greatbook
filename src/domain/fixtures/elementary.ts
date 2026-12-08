import type { BlockRepeat, BlockTopic, Gradebook, Pullout, Student, Subject } from '../schema'
import { GradebookBuilder, rng } from './build'

// Room 14, Grade 4: one class, four subjects, nine standards, fourteen assignments in
// Quarter 1 of 2026-27, and two screeners given twice between them. The same class the UX
// mockups show. All names are fictional.

const roster: [string, string][] = [
  ['Avery', 'Chen'],
  ['Jordan', 'Brooks'],
  ['Maya', 'Okafor'],
  ['Elias', 'Romero'],
  ['Priya', 'Natarajan'],
  ['Theo', 'Lindqvist'],
  ['Sofia', 'Alvarez'],
  ['Noah', 'Kim'],
  ['Amara', 'Diallo'],
  ['Lucas', 'Petrov'],
  ['Harper', 'Nguyen'],
  ['Mateo', 'Silva'],
  ['Zoe', 'Fitzgerald'],
  ['Ibrahim', 'Haddad'],
  ['Lily', 'Anand'],
  ['Caleb', 'Morrison'],
  ['Nora', 'Eriksen'],
  ['Daniel', 'Osei'],
  ['Ruby', 'Tanaka'],
  ['Omar', 'Farouk'],
  ['Grace', 'Whitaker'],
  ['Felix', 'Baptiste'],
  ['Isla', 'MacLeod'],
  ['Sam', 'Delgado'],
]

export function buildElementaryGradebook(): Gradebook {
  const b = new GradebookBuilder('elem', '2026-27', 'oneClassManySubjects')

  const room14 = b.section('Room 14', 4, {
    tabs: {
      benchmarks: true,
      behaviors: true,
      contacts: true,
      calendar: true,
      lists: true,
    },
  })

  const q1 = b.term(room14, 'Quarter 1', '2026-09-08', '2026-10-30')
  b.term(room14, 'Quarter 2', '2026-11-02', '2027-01-22')
  b.term(room14, 'Quarter 3', '2027-01-25', '2027-03-26')
  b.term(room14, 'Quarter 4', '2027-03-29', '2027-06-11')

  const math = b.subject('Math', '#2a78d6', '➗')
  const reading = b.subject('Reading', '#eb6834', '📖')
  const writing = b.subject('Writing', '#1baf7a', '✏️')
  const science = b.subject('Science', '#eda100', '🔬')

  const homework = b.category('Homework')
  const quiz = b.category('Quiz')
  const test = b.category('Test')
  const project = b.category('Project')
  b.category('Participation')

  const nbt = b.standard(math, '4.NBT', 'Number and operations in base ten')
  const oa = b.standard(math, '4.OA', 'Operations and algebraic thinking')
  const nf = b.standard(math, '4.NF', 'Fractions')
  const rl = b.standard(reading, 'RL', 'Reading literature')
  const ri = b.standard(reading, 'RI', 'Reading informational text')
  const w = b.standard(writing, 'W', 'Writing')
  const ps = b.standard(science, '4-PS', 'Physical science')

  const nbt1 = b.standard(math, '4.NBT.A.1', 'Place value to 1,000,000', nbt)
  const nbt5 = b.standard(math, '4.NBT.B.5', 'Multiply multi-digit numbers', nbt)
  const oa3 = b.standard(math, '4.OA.A.3', 'Multi-step word problems', oa)
  const nf1 = b.standard(math, '4.NF.A.1', 'Equivalent fractions', nf)
  const rl1 = b.standard(reading, 'RL.4.1', 'Details and inferences', rl)
  const ri2 = b.standard(reading, 'RI.4.2', 'Main idea and summary', ri)
  const w1 = b.standard(writing, 'W.4.1', 'Opinion writing', w)
  const w3 = b.standard(writing, 'W.4.3', 'Narrative writing', w)
  const ps3 = b.standard(science, '4-PS3-2', 'Energy transfer', ps)

  const students = roster.map(([first, last]) => b.student(first, last))
  b.enroll(room14, students)

  const asg = (
    title: string,
    dueDate: string,
    points: number,
    category: typeof quiz,
    subject: typeof math,
    standards: (typeof nbt1)[],
  ) =>
    b.assignment({
      section: room14,
      term: q1,
      subject,
      title,
      dueDate,
      points,
      category,
      standards,
    })

  const assignments = [
    asg('Place value check', '2026-09-10', 10, quiz, math, [nbt1]),
    asg('Reading log wk 1', '2026-09-11', 5, homework, reading, [rl1]),
    asg('Multiplication set A', '2026-09-15', 20, homework, math, [nbt5]),
    asg('Opinion paragraph', '2026-09-17', 12, project, writing, [w1]),
    asg('Exit ticket 9/18', '2026-09-18', 4, quiz, math, [nbt5, oa3]),
    asg('Energy stations lab', '2026-09-22', 15, project, science, [ps3]),
    asg('Main idea quiz', '2026-09-24', 10, quiz, reading, [ri2]),
    asg('Word problems set B', '2026-09-29', 16, homework, math, [oa3]),
    asg('Unit 1 math test', '2026-10-02', 40, test, math, [nbt1, nbt5, oa3]),
    asg('Personal narrative', '2026-10-06', 20, project, writing, [w3]),
    asg('Reading log wk 5', '2026-10-08', 5, homework, reading, [rl1]),
    asg('Fractions quiz 1', '2026-10-09', 12, quiz, math, [nf1]),
    asg('Inference check', '2026-10-13', 8, quiz, reading, [rl1, ri2]),
    asg('Multiplication set C', '2026-10-15', 20, homework, math, [nbt5]),
  ]

  // Two screeners, so the benchmarks tab has something to look at: a reading one given
  // twice with the autumn and winter goals a published screener actually uses, and a math
  // one given once and scored out of a fixed number.
  //
  // The winter reading sitting carries its own ranges, because that is the thing about
  // benchmarks worth seeing in a sample: the same words a minute is at benchmark in
  // September and below it by January.
  const orf = b.benchmark({
    section: room14,
    subject: reading,
    name: 'Oral reading fluency',
    unit: 'wcpm',
    bands: [
      { label: 'Well below benchmark', minScore: 0, color: '#e34948' },
      { label: 'Below benchmark', minScore: 70, color: '#eb6834' },
      { label: 'At benchmark', minScore: 90, color: '#1baf7a' },
      { label: 'Above benchmark', minScore: 115, color: '#2a78d6' },
    ],
    standards: [rl1],
  })
  const orfAutumn = b.benchmarkWindow(orf, 'Autumn', '2026-09-15')
  const orfWinter = b.benchmarkWindow(orf, 'Winter', '2027-01-14', [
    { label: 'Well below benchmark', minScore: 0, color: '#e34948' },
    { label: 'Below benchmark', minScore: 84, color: '#eb6834' },
    { label: 'At benchmark', minScore: 103, color: '#1baf7a' },
    { label: 'Above benchmark', minScore: 130, color: '#2a78d6' },
  ])

  const facts = b.benchmark({
    section: room14,
    subject: math,
    name: 'Multiplication fact fluency',
    unit: 'facts in 2 min',
    max: 40,
    bands: [
      { label: 'Needs practice', minScore: 0, color: '#e34948' },
      { label: 'Approaching', minScore: 20, color: '#eda100' },
      { label: 'Fluent', minScore: 32, color: '#1baf7a' },
    ],
    standards: [nbt5],
  })
  const factsAutumn = b.benchmarkWindow(facts, 'Autumn', '2026-09-16')

  // Screener results, from the same ability the scores below use so a student who reads
  // well on paper reads well here too. Two students are left unassessed in each sitting,
  // which is what an ordinary class looks like.
  students.forEach((student, si) => {
    const ability = 0.58 + ((si * 37) % 24) / 60
    const rand = rng(4000 + si * 104729)
    const wobble = () => (rand() - 0.5) * 12

    if (si % 11 !== 4) {
      const autumn = Math.round(46 + ability * 78 + wobble())
      b.benchmarkResult(student, orfAutumn, Math.max(8, autumn))
      // Most children gain through the year, and a couple do not.
      if (si % 13 !== 6) {
        const gain = rand() < 0.15 ? rand() * 4 - 2 : 8 + rand() * 14
        b.benchmarkResult(student, orfWinter, Math.max(8, Math.round(autumn + gain)))
      }
    }

    if (si % 9 !== 3) {
      const scored = Math.round(6 + ability * 30 + (rand() - 0.5) * 6)
      b.benchmarkResult(student, factsAutumn, Math.min(40, Math.max(0, scored)))
    }
  })

  // Deterministic scores. The most recent assignment is only partly graded.
  students.forEach((student, si) => {
    const ability = 0.58 + ((si * 37) % 24) / 60
    const rand = rng(1000 + si * 7919)
    assignments.forEach((a, ai) => {
      const isLatest = ai === assignments.length - 1
      if (isLatest && si % 3 !== 0) return
      const roll = rand()
      if (roll < 0.05) {
        b.score(student, a, { kind: 'missing' })
        return
      }
      if (roll < 0.075) {
        b.score(student, a, { kind: 'excused' })
        return
      }
      const noise = (rand() - 0.5) * 0.28
      const pct = Math.min(1, Math.max(0.3, ability + noise))
      const total = a.scoreType.kind === 'points' ? a.scoreType.total : 1
      b.score(student, a, { kind: 'scored', value: Math.round(pct * total) }, rand() < 0.1)
    })
  })

  // A behavior log with a pattern in it rather than noise, because the sample class is
  // what the guided tour runs on and what a teacher clicks around before trusting the app
  // with their own year. Three children, mostly around transitions, mostly mid-morning,
  // with enough praise recorded that the tab does not read as a list of complaints.
  const callingOut = b.behavior(room14, 'Calling out', 'interfering')
  const outOfSeat = b.behavior(room14, 'Out of seat', 'interfering')
  const helped = b.behavior(room14, 'Helped a classmate', 'desired')
  const transition = b.antecedent(room14, 'Transition')
  const independent = b.antecedent(room14, 'Independent work')
  const wholeGroup = b.antecedent(room14, 'Whole-group lesson')
  const reminder = b.consequence(room14, 'Reminder')
  const movedSeats = b.consequence(room14, 'Moved seats')
  const calledHome = b.consequence(room14, 'Call home')
  const praised = b.consequence(room14, 'Named it to the class')

  // Indexes into the roster rather than names, so the log follows if the roster is edited.
  //
  // Some records name two antecedents and two consequences and some name none, because
  // that is the range a teacher's own log has in it and the tab has to read well at both
  // ends of it.
  const logged = [
    {
      at: 2,
      date: '2026-09-14',
      behavior: callingOut,
      time: '10:15',
      minutes: 4,
      after: [transition],
      then: [reminder],
    },
    {
      at: 2,
      date: '2026-09-14',
      behavior: callingOut,
      time: '11:40',
      after: [wholeGroup],
      then: [reminder],
    },
    {
      at: 2,
      date: '2026-09-16',
      behavior: outOfSeat,
      time: '10:05',
      minutes: 2,
      after: [transition, independent],
      then: [movedSeats],
    },
    {
      at: 2,
      date: '2026-09-21',
      behavior: callingOut,
      time: '10:20',
      minutes: 6,
      after: [transition],
      then: [reminder, movedSeats],
    },
    {
      at: 2,
      date: '2026-09-28',
      behavior: callingOut,
      time: '09:55',
      minutes: 3,
      after: [wholeGroup],
      then: [reminder],
    },
    {
      at: 2,
      date: '2026-10-05',
      behavior: helped,
      time: '13:10',
      after: [independent],
      then: [praised],
    },
    {
      at: 7,
      date: '2026-09-15',
      behavior: outOfSeat,
      time: '13:30',
      minutes: 5,
      after: [independent],
      then: [reminder],
    },
    {
      at: 7,
      date: '2026-09-29',
      behavior: outOfSeat,
      time: '13:45',
      minutes: 8,
      after: [independent, transition],
      then: [movedSeats, calledHome],
    },
    { at: 7, date: '2026-10-06', behavior: helped, time: '09:30', then: [praised] },
    // Nothing but the day, which is the ordinary case for something written up afterwards.
    { at: 11, date: '2026-09-22', behavior: callingOut },
    { at: 11, date: '2026-10-01', behavior: helped, time: '11:15', after: [wholeGroup] },
    {
      at: 2,
      date: '2026-10-12',
      behavior: callingOut,
      time: '10:10',
      minutes: 5,
      after: [transition],
      then: [reminder, calledHome],
      note: 'Third time this week, always right after we move to the carpet.',
    },
    // The second quarter, so the log is not empty on the day the sample is opened in it,
    // and so teaching missed to behavior has rows in more than one subject: Reading, Reading
    // during Centers, Writing, Science and Math. None on a Monday or a Friday: the day-of-the-week
    // chart is read for a count of Mondays and for a Friday with nothing on it.
    {
      at: 2,
      date: '2026-11-11',
      behavior: callingOut,
      time: '10:25',
      minutes: 5,
      after: [transition],
      then: [reminder],
    },
    {
      at: 2,
      date: '2026-11-11',
      behavior: callingOut,
      time: '13:40',
      minutes: 4,
      after: [independent],
      then: [reminder],
    },
    {
      at: 2,
      date: '2026-11-19',
      behavior: outOfSeat,
      time: '12:10',
      minutes: 7,
      after: [independent],
      then: [movedSeats],
    },
    {
      at: 7,
      date: '2026-11-10',
      behavior: outOfSeat,
      time: '13:35',
      minutes: 6,
      after: [independent],
      then: [reminder],
    },
    {
      at: 11,
      date: '2026-11-12',
      behavior: callingOut,
      time: '09:20',
      minutes: 7,
      after: [wholeGroup],
      then: [reminder],
    },
    // During speech, which is this child's own block: the minutes are lost speech, and the
    // sample needs one so the card shows a row for a block that is not the class's.
    {
      at: 2,
      date: '2026-11-12',
      behavior: callingOut,
      time: '10:30',
      minutes: 5,
      after: [transition],
      then: [reminder],
    },
    { at: 11, date: '2026-11-17', behavior: helped, time: '12:20', then: [praised] },
    { at: 7, date: '2026-11-17', behavior: outOfSeat, minutes: 5, after: [transition] },
  ]
  for (const entry of logged) {
    const student = students[entry.at]
    if (student === undefined) continue
    b.behaviorRecord({
      student,
      behavior: entry.behavior,
      date: entry.date,
      ...(entry.time === undefined ? {} : { time: entry.time }),
      ...(entry.minutes === undefined ? {} : { minutes: entry.minutes }),
      ...(entry.after === undefined ? {} : { antecedents: entry.after }),
      ...(entry.then === undefined ? {} : { consequences: entry.then }),
      ...(entry.note === undefined ? {} : { note: entry.note }),
    })
  }

  // A contact log that answers the question the tab exists for. Two children rung
  // several times and most of the class never, because that is what a real September
  // looks like and it is what makes the Last column worth reading: a tour that showed
  // every family contacted would be showing a class nobody teaches.
  //
  // The two children rung are the two with the heaviest behavior logs above, so the
  // sample class reads as one class rather than as two unrelated demos.
  const phone = b.contactMethod(room14, 'Phone call')
  const email = b.contactMethod(room14, 'Email')
  const inPerson = b.contactMethod(room14, 'In person')
  const noteHome = b.contactMethod(room14, 'Note home')

  const contacted = [
    {
      at: 2,
      date: '2026-09-16',
      method: phone,
      who: 'Mum',
      note: 'Talked through the transitions. She sees the same thing at home before school.',
    },
    { at: 2, date: '2026-09-29', method: email, who: 'Mum', note: 'Sent the week in summary.' },
    {
      at: 2,
      date: '2026-10-12',
      method: phone,
      who: 'Mum',
      note: 'Agreed to try a two-minute warning before we move to the carpet.',
    },
    {
      at: 7,
      date: '2026-09-30',
      method: inPerson,
      who: 'Grandad',
      note: 'Caught him at pickup. Reading at home most nights.',
    },
    { at: 11, date: '2026-10-01', method: noteHome, who: 'Dad' },
    // Nobody named, which is the ordinary case for a quick note logged after the fact.
    { at: 4, date: '2026-09-18', method: email },
  ]
  for (const entry of contacted) {
    const student = students[entry.at]
    if (student === undefined) continue
    b.contact({
      student,
      method: entry.method,
      date: entry.date,
      ...(entry.who === undefined ? {} : { contacted: entry.who }),
      ...(entry.note === undefined ? {} : { note: entry.note }),
    })
  }

  // The week, and it carries one of every case on purpose, because a case missing from the
  // fixture is a case no screenshot shows and no sweep reaches.
  //
  // Two students pulled to one speech block rather than two blocks of one, which is the
  // whole reason a block names a list; a reading group that is away from nothing, so the
  // all-in-class track must not break for it; one standing early dismissal; one day the
  // school is closed and one the class is out while the school is open, which are the two
  // the rotation counts differently.
  // No rotation: this class is on an ordinary week, which is said by there being no
  // rotation row rather than by choosing "weekly" anywhere.
  const speech = b.pullout(room14, 'Speech', { minutesPerWeek: 60 })
  const resource = b.pullout(room14, 'Resource room', { minutesPerWeek: 225 })
  // An activity the whole class does in the room, with nothing required of it.
  const centers = b.pullout(room14, 'Centers')

  // The other adults this class sees, and the sample week uses all four combinations of
  // where the children are and where their teacher is -- which is the point of the pair of
  // fields and is not legible from a description of them.
  const therapist = b.adult(room14, 'Ms Alvarez', { role: 'Speech', symbol: '🗣️' })
  const aide = b.adult(room14, 'Dana', { role: 'Aide' })

  const asSubject = (s: Subject): BlockTopic => ({ subjectId: s.id })
  const asService = (s: Pullout): BlockTopic => ({ pulloutId: s.id })
  const called = (label: string): BlockTopic => ({ label })

  // One row per block of the week rather than one per block per day, which is what
  // recurrence bought: this week was forty-eight rows and is sixteen.
  const on = (days: number[], every = 1): BlockRepeat => ({
    kind: 'weekdays',
    days,
    every,
    unit: 'weeks',
  })
  const everyDay = on([1, 2, 3, 4, 5])

  b.block(room14, everyDay, '08:40', '09:00', called('Homeroom'))
  // Skipped on the 18th, when an assembly takes the morning: see the Friday below.
  b.block(room14, everyDay, '09:00', '10:05', asSubject(math), { except: ['2026-09-18'] })
  // Out of the room and the teacher goes too: it is a duty rather than free time, and it
  // is what the second field exists to tell apart from the specials below. And out of the
  // planner, because nobody writes a plan for recess.
  b.block(room14, everyDay, '10:05', '10:20', called('Recess'), {
    place: 'away',
    planner: 'leaveOut',
  })
  b.block(room14, everyDay, '10:20', '11:25', asSubject(reading))
  b.block(room14, everyDay, '11:25', '12:05', called('Lunch'), {
    place: 'away',
    teacher: 'notWithThem',
  })
  b.block(room14, everyDay, '12:05', '12:45', asSubject(writing))
  b.block(room14, everyDay, '14:20', '14:45', called('Pack up'))
  // Specials land on two afternoons and the science they displace moves to the slot the
  // second literacy block has on the other three days.
  // The class is away and the teacher is not with them, which is the forty minutes a
  // specialist period actually gives back and is why recess above says something different.
  b.block(room14, on([2]), '12:45', '13:30', called('Art'), {
    place: 'away',
    teacher: 'notWithThem',
  })
  b.block(room14, on([4]), '12:45', '13:30', called('Music'), {
    place: 'away',
    teacher: 'notWithThem',
  })
  b.block(room14, on([2, 4]), '13:30', '14:20', asSubject(science))
  b.block(room14, on([1, 3, 5]), '12:45', '13:30', asSubject(science))
  // The second literacy block is Reading done as centers: a subject and an activity on one
  // block, which is the pair every total on the Data tab is cut by. Without one in the
  // sample, no screen of it ever shows a row that names both.
  b.block(room14, on([1, 3, 5]), '13:30', '14:20', {
    subjectId: reading.id,
    pulloutId: centers.id,
  })

  // Out of class every day, during math.
  b.block(room14, everyDay, '09:05', '09:50', asService(resource), {
    students: pick(students, [3]),
    place: 'away',
    teacher: 'notWithThem',
  })
  // Speech twice a week, both students in the one block -- and canceled on one Thursday,
  // which is a date on `except` rather than the whole day copied and rearranged.
  b.block(room14, on([2, 4]), '10:20', '10:50', asService(speech), {
    students: pick(students, [2, 5]),
    place: 'away',
    teacher: 'notWithThem',
    adults: [therapist],
    except: ['2026-10-15'],
  })
  // The fourth combination, and the one that could not be written down at all before: the
  // children are in the room, and their teacher is not. An aide covers the last of the
  // afternoon while the teacher is at a meeting, once a fortnight.
  b.block(room14, on([3], 2), '14:20', '14:45', called('Covered'), {
    teacher: 'notWithThem',
    adults: [aide],
    note: 'Dana covers',
  })
  // And the meeting itself, which has no children on it at all.
  //
  // The pair is worth having in a sample: the block above is what happens to the class, and
  // this is what happens to the teacher, and before the third audience the two could only
  // be written as one row that was wrong about one of them. This one counts towards no
  // subject and carves no hole in the all-in-class track -- it is not time this class got.
  b.block(room14, on([3], 2), '14:20', '14:45', called('IEP meeting'), {
    noStudents: true,
    place: 'away',
    adults: [therapist],
  })
  // Prep, in the teacher's own room while the class is at their special. No children and
  // nobody else: the commonest block in a week that has nothing to do with the roster.
  b.block(room14, on([2, 4]), '12:45', '13:30', called('Prep'), { noStudents: true })
  // What each child on speech is actually owed, which is not the same number.
  //
  // The activity says sixty a week, and that is right for one of the two children in the
  // block and wrong for the other: thirty for one and ninety for another is the ordinary
  // shape of a caseload, and a screen that reads a per-child requirement needs a document
  // where the children differ or it is only ever tested against the easy case.
  //
  // The third is the case the requirement exists for: a child owed the service with nothing
  // on the timetable. Nothing can be read off a week about her, so she is owed ninety
  // minutes and short by ninety every week until somebody schedules it.
  const [onSpeech, alsoSpeech, notScheduled] = pick(students, [2, 5, 8])
  if (onSpeech !== undefined) b.requires(speech, onSpeech, 60)
  if (alsoSpeech !== undefined) b.requires(speech, alsoSpeech, 30)
  if (notScheduled !== undefined) b.requires(speech, notScheduled, 90)

  // A group on the rug: some students, still in the room, and a second adult with them
  // while the teacher carries on with the rest of the class.
  //
  // Who that adult is used to be typed into the note, which is what the note's own comment
  // offered it for and what the adults list replaces: a name in a note cannot be counted,
  // cannot be renamed in one place, and reads as two people the fortnight somebody types
  // "Mrs Diaz" instead.
  b.block(room14, on([1, 5]), '10:20', '11:05', called('Reading group'), {
    students: pick(students, [2, 5, 23]),
    teacher: 'notWithThem',
    adults: [aide],
  })
  // A second thing the child in the resource room leaves for, during a different subject:
  // half an hour of Writing on Tuesdays. One child missing two subjects to two things is
  // what the "what they miss" card is for, and the sample had nobody who did.
  b.block(room14, on([2]), '12:05', '12:35', called('Counseling'), {
    students: pick(students, [3]),
    place: 'away',
    teacher: 'notWithThem',
  })
  // Leaves early every Friday, which needs no new shape: it is a block she is away for.
  b.block(room14, on([5]), '14:00', '14:45', called('Early dismissal'), {
    students: pick(students, [4]),
    place: 'away',
    teacher: 'notWithThem',
  })
  // Every other Wednesday, counted from the week it starts in. A biweekly lesson has
  // to be in a fixture or no screenshot ever shows one.
  b.block(room14, on([3], 2), '13:30', '14:15', called('Band'), {
    students: pick(students, [7]),
    place: 'away',
    teacher: 'notWithThem',
    from: '2026-09-09',
  })

  // Days that are not what the blocks say. One is a closure, one is a day the class spent
  // elsewhere, and the third only carries a note.
  const laborDayInRoom14 = b.day(room14, '2026-09-07', { kind: 'closed' }, { note: 'Labor Day' })
  b.day(room14, '2026-09-23', { kind: 'asUsual' }, { note: 'Picture day' })

  // The field trip, which is the case the third day shape used to exist for and which is
  // now said the way every other rearranged day is said: the lessons come off the date, and
  // the thing that happened instead is a block.
  //
  // Worth having in the fixture exactly because it is the case that argued for a shape. The
  // day is not blank -- it holds the trip, at the hours the trip ran, with the class away
  // and their teacher with them -- which is more than "Class not meeting" ever said.
  b.noLessons(room14, '2026-10-09', 'Field trip to the aquarium')
  b.block(room14, { kind: 'once' }, '09:00', '14:45', called('Field trip'), {
    place: 'away',
    from: '2026-10-09',
  })

  // One Friday with an assembly on it, which is the case a whole-day replacement used to
  // exist for and which is now said on the blocks themselves.
  //
  // Worth having in the fixture exactly because it is the awkward case: a teacher does
  // this with the controls they already know, and what they end up with is three ordinary
  // rows that stay true whatever else they edit afterwards.
  b.day(room14, '2026-09-18', { kind: 'asUsual' }, { note: 'Assembly' })
  // The assembly takes the slot math had, and nothing else about the day moves.
  //
  // In the slot rather than beside it, which is what a teacher actually does and what the
  // first version of this got wrong: it put the assembly at nine and the displaced math
  // at ten, where math then ran straight through recess and reading. Two blocks in one
  // minute is a thing a teacher can enter and the app has to draw, but it is not a thing
  // a sample class should be teaching by example.
  b.block(room14, { kind: 'once' }, '09:00', '10:05', called('Assembly'), {
    place: 'away',
    from: '2026-09-18',
  })

  // ------------------------------------------------------------------- the class's lists
  //
  // Four of the six kinds, chosen so that a screen reading these meets each shape it has to
  // draw rather than four of the easiest one: a set of choices with colors, a plain yes or
  // no, a number, and one column whose answers name another child.
  //
  // Partly filled in on purpose. A column every student has an answer to is the case that
  // never catches anything -- a cell with no answer is the ordinary state of a new column,
  // and "not set" has to be a thing the grid draws and the grouped view collects.
  //
  // Two categories, and deliberately not every column filed under one: a column filed
  // under nothing is the ordinary state of every column that existed before categories
  // did, so the panel has to draw that row as readily as a filed one.
  const seating = b.listCategory(room14, 'Seating charts')
  const paperwork = b.listCategory(room14, 'Paperwork')

  const tableGroup = b.list(
    room14,
    'Table group',
    { kind: 'choose', pickMany: false },
    {
      symbol: '🪑',
      category: seating,
    },
  )
  const groups = [
    b.listOption(tableGroup, 'Group 1', { color: '#2a78d6' }),
    b.listOption(tableGroup, 'Group 2', { color: '#1baf7a' }),
    b.listOption(tableGroup, 'Group 3', { color: '#eda100' }),
  ]
  students.forEach((student, i) => {
    // Every seventh child left unplaced, so the grouped view has a real "not set" pile
    // without emptying a group. Skipping every third emptied the third group entirely --
    // the same index chose the group and chose who to skip -- which made the sample look
    // like a broken feature rather than an unfinished seating plan.
    if (i % 7 === 6) return
    const group = groups[i % 3]
    if (group === undefined) return
    b.listEntry(tableGroup, student, { kind: 'choose', optionIds: [group.id] })
  })

  const slip = b.list(
    room14,
    'Permission slip',
    { kind: 'check' },
    { symbol: '📝', category: paperwork },
  )
  students.forEach((student, i) => {
    // Most back, a few not, and several not asked yet -- so "eighteen in, six outstanding"
    // is a figure this document can actually be used to work out.
    if (i % 5 === 4) return
    b.listEntry(slip, student, { kind: 'check', checked: i % 4 !== 3 })
  })

  const starTurns = b.list(room14, 'Star student turns', { kind: 'number' }, { symbol: '⭐' })
  students.slice(0, 6).forEach((student, i) => {
    b.listEntry(starTurns, student, { kind: 'number', amount: i % 3 })
  })

  // A column whose answers name another child, which is the one kind that points back at
  // the roster. Paired off in twos, and one child left without a buddy, because an odd
  // roster is the usual one.
  const buddy = b.list(
    room14,
    'Reading buddy',
    { kind: 'student', pickMany: false },
    {
      note: 'Who they read with on Fridays',
    },
  )
  for (let i = 0; i + 1 < 6; i += 2) {
    const [one, other] = [students[i], students[i + 1]]
    if (one === undefined || other === undefined) continue
    b.listEntry(buddy, one, { kind: 'student', studentIds: [other.id] })
    b.listEntry(buddy, other, { kind: 'student', studentIds: [one.id] })
  }

  // ------------------------------------------------------------------ the second class
  //
  // Room 12 Math: the block this teacher takes somebody else's class for.
  //
  // A second class, because for a long time the sample had one and everything about the
  // app that is *between* classes was invisible in it -- the class picker in the top bar
  // had nothing to switch to, "Other classes" on the week had nothing to draw, a day off
  // kept in several classes could not be shown, and nor could a pull-out two classes
  // share. A teacher clicking around a sample to decide whether to trust the app with
  // their year saw a smaller app than the one they were being offered, and every browser
  // walk and screenshot had the same blind spot.
  //
  // A single-subject class rather than a second homeroom: it is the commonest second class
  // an elementary teacher has, it is small enough not to bury Room 14 in the pickers, and
  // one of its blocks is deliberately at the same time as one of Room 14's, which is the
  // case the cross-class view exists for.
  const room12 = b.section('Room 12 Math', 4, {
    tabs: { calendar: true, contacts: true, lists: true },
  })

  const q1b = b.term(room12, 'Quarter 1', '2026-09-08', '2026-10-30')
  b.term(room12, 'Quarter 2', '2026-11-02', '2027-01-22')
  b.term(room12, 'Quarter 3', '2027-01-25', '2027-03-26')
  b.term(room12, 'Quarter 4', '2027-03-29', '2027-06-11')

  // Its own subject row, because subjects belong to a class: two classes both teaching
  // math keep two rows, and that is what makes minutes and grades per class add up.
  const math12 = b.subject('Math', '#2a78d6', '➗')
  const homework12 = b.category('Homework')
  const quiz12 = b.category('Quiz')
  const test12 = b.category('Test')

  const nbt12 = b.standard(math12, '4.NBT', 'Number and operations in base ten')
  const oa12 = b.standard(math12, '4.OA', 'Operations and algebraic thinking')
  const nbt12a = b.standard(math12, '4.NBT.A.1', 'Place value to 1,000,000', nbt12)
  const nbt12b = b.standard(math12, '4.NBT.B.5', 'Multiply multi-digit numbers', nbt12)
  const oa12a = b.standard(math12, '4.OA.A.3', 'Multi-step word problems', oa12)

  const otherRoster: [string, string][] = [
    ['Rosa', 'Iglesias'],
    ['Dmitri', 'Volkov'],
    ['Anika', 'Sharma'],
    ['Cormac', 'Byrne'],
    ['Yuki', 'Tanabe'],
    ['Malik', 'Robinson'],
    ['Esther', 'Mwangi'],
    ['Tobias', 'Frank'],
    ['Leila', 'Rahmani'],
    ['Santiago', 'Vargas'],
    ['Freya', 'Olsen'],
    ['Jonah', 'Bergman'],
    ['Nadia', 'Haddadi'],
    ['Pablo', 'Cruz'],
    ['Simone', 'Laurent'],
    ['Arthur', 'Okonkwo'],
    ['Wren', 'Halloway'],
    ['Kaito', 'Ishikawa'],
  ]
  const otherStudents = otherRoster.map(([first, last]) => b.student(first, last))
  b.enroll(room12, otherStudents)

  const asg12 = (
    title: string,
    dueDate: string,
    points: number,
    category: typeof quiz12,
    standards: (typeof nbt12a)[],
  ) =>
    b.assignment({
      section: room12,
      term: q1b,
      subject: math12,
      title,
      dueDate,
      points,
      category,
      standards,
    })

  const work12 = [
    asg12('Place value check', '2026-09-11', 10, quiz12, [nbt12a]),
    asg12('Times tables set A', '2026-09-16', 20, homework12, [nbt12b]),
    asg12('Word problems set A', '2026-09-23', 16, homework12, [oa12a]),
    asg12('Exit ticket 9/25', '2026-09-25', 4, quiz12, [nbt12b]),
    asg12('Unit 1 test', '2026-10-05', 40, test12, [nbt12a, nbt12b, oa12a]),
    asg12('Times tables set B', '2026-10-14', 20, homework12, [nbt12b]),
  ]

  // Scored the same deterministic way Room 14 is, with the last piece of work only partly
  // graded: a sample where every cell is filled teaches nothing about the ones that are not.
  otherStudents.forEach((student, si) => {
    const ability = 0.55 + ((si * 29) % 26) / 60
    const rand = rng(7000 + si * 6151)
    work12.forEach((a, ai) => {
      if (ai === work12.length - 1 && si % 4 !== 0) return
      const roll = rand()
      if (roll < 0.06) {
        b.score(student, a, { kind: 'missing' })
        return
      }
      const noise = (rand() - 0.5) * 0.26
      const pct = Math.min(1, Math.max(0.3, ability + noise))
      const total = a.scoreType.kind === 'points' ? a.scoreType.total : 1
      b.score(student, a, { kind: 'scored', value: Math.round(pct * total) }, rand() < 0.08)
    })
  })

  // Speech, kept in both classes.
  //
  // A child in speech is in speech whichever room they are in, so the two rows are joined
  // by a copy group and one rename reaches both. This is the shape the app already uses
  // for a quiz set in three periods -- see src/domain/copies.ts -- and the sample had no
  // example of it until there were two classes to share something between.
  const speechEverywhere = b.copyGroup('speech')
  speech.copyGroupId = speechEverywhere
  const speech12 = b.pullout(room12, 'Speech', {
    minutesPerWeek: 60,
    copyGroup: speechEverywhere,
  })

  // Its week: math every afternoon, and one of the blocks is at the same time as Room 14's
  // reading. Two classes cannot both be taught at once and the app does not pretend
  // otherwise -- it draws the other class's block behind this one's, which is the whole
  // reason the cross-class view exists.
  b.block(room12, on([1, 2, 3, 4, 5]), '13:30', '14:20', asSubject(math12), { from: '2026-08-01' })
  // And one first thing, before Room 14's own homeroom.
  //
  // Not decoration. Every other block in this class is in the afternoon, so a teacher who
  // turned Other classes on and looked at the Day view saw nothing at all: a day opens at
  // the top and scrolls, and everything there was to show was below the fold. The sample has
  // to carry the feature where a teacher will actually meet it.
  //
  // Every weekday, so it is there whichever day the Day view happens to open on. On three
  // days it was absent from four days in five, which for a sample is the same as absent.
  //
  // It also puts the second class outside the first one's hours, which is a case of its own:
  // a day whose window was built from Room 14's blocks alone began at 8:00 and had nothing
  // to say about a class meeting before that.
  b.block(room12, on([1, 2, 3, 4, 5]), '08:00', '08:35', called('Morning work'), {
    from: '2026-08-01',
  })
  b.block(room12, on([2, 4]), '12:45', '13:25', called('Duty'), {
    place: 'away',
    from: '2026-08-01',
  })
  b.block(room12, on([3]), '13:30', '14:00', asService(speech12), {
    place: 'away',
    teacher: 'notWithThem',
    from: '2026-08-01',
    students: pick(otherStudents, [1, 6]),
  })

  // The same days off, in both classes, joined per date.
  //
  // Labor Day is a fact about the school: one press with both classes ticked writes a row
  // in each and joins them, so moving it moves both. A group per date rather than one for
  // the pair of them -- see setDayShape.
  const laborDay = b.copyGroup('labor-day')
  laborDayInRoom14.copyGroupId = laborDay
  b.day(room12, '2026-09-07', { kind: 'closed' }, { note: 'Labor Day', copyGroup: laborDay })
  const staffDay = b.copyGroup('staff-day')
  b.day(
    room14,
    '2026-10-16',
    { kind: 'closed' },
    { note: 'Staff development', copyGroup: staffDay },
  )
  b.day(
    room12,
    '2026-10-16',
    { kind: 'closed' },
    { note: 'Staff development', copyGroup: staffDay },
  )

  // One column in the second class, so the tab has something in it whichever class a
  // teacher opens -- and so the two classes visibly keep their own, which is what per-class
  // columns mean: Room 12's groups say nothing about Room 14's.
  const group12 = b.list(room12, 'Table group', { kind: 'choose', pickMany: false })
  const tables12 = [
    b.listOption(group12, 'Group 1', { color: '#2a78d6' }),
    b.listOption(group12, 'Group 2', { color: '#1baf7a' }),
  ]
  otherStudents.forEach((student, i) => {
    const table = tables12[i % 2]
    if (table === undefined) return
    b.listEntry(group12, student, { kind: 'choose', optionIds: [table.id] })
  })

  return b.build()
}

// Students by their place on the roster, so the schedule above reads as the classroom
// rather than as a list of indexes.
function pick(students: Student[], at: number[]): Student[] {
  return at.map((i) => students[i]).filter((s): s is Student => s !== undefined)
}
