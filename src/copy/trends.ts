import { common } from './common'
import { bullets, count } from './format'

// A benchmark score as the screener reported it: "87 wcpm", or bare when the test has no
// unit to say. Hoisted so that everywhere a figure from a benchmark is read out goes
// through the one function, rather than each spelling out the same absent-unit case.
const scoreWithUnit = (score: string, unit: string | undefined) =>
  unit === undefined ? score : `${score} ${unit}`

// The trends tab: the same question -- how has this been going -- asked of grades,
// benchmarks and behaviors.
//
// The three sources are charted separately because they are measured differently, but a
// teacher moves between them without leaving the tab, so the words they share are shared
// here too: who is being read, whether the class average is beside them, and the link
// that swaps a chart for the numbers behind it.
export const trends = {
  // Which set of results is being charted. Benchmarks and behaviors are named from
  // common; grades is this tab's own word, because here it names where the numbers come
  // from rather than the screen a teacher enters them on.
  source: {
    grades: 'Grades',
    // Its own word rather than common.calendar, for the reason grades has one: here it
    // names where the numbers come from, and what they are is time.
    calendar: 'Time',
  },

  // Whose results. All three sources offer the same pair, and a teacher who learned it
  // on one should meet it unchanged on the next.
  mode: {
    student: 'One student',
    class: 'Whole class',
  },

  // The line a student is read against, as a series label and as the checkbox that adds
  // it. It is the class the student is in, not the whole gradebook.
  classAverage: 'Class average',
  compare: 'Compare with class average',

  // The button beside a heading over a long run of bars. The run keeps the height of a few
  // rows and scrolls inside it; this opens it to its full length, and closes it again.
  showAll: (rows: number) => `Show all ${String(rows)}`,
  showFewer: 'Show fewer',

  // No grading period chosen. The chart is happy to show a whole year, so this is an
  // option rather than a warning. Shared with the behaviors grid, which offers the same
  // choice against the same stored filter.

  // The words for showing the numbers behind a chart have moved to src/copy/explore.ts.
  //
  // Every card used to carry its own link that swapped its chart for a table written by
  // hand under it. There were seven, none of them could be sorted or narrowed, and a
  // teacher who wanted the figures in a spreadsheet copied them out by hand. One table
  // serves all of them now, and the switch that reaches it belongs to the tab rather than
  // to any one card -- so "Show table" and "Hide table" went with the links.

  // Standards over time: one line per standard, for one student or for the class.
  grades: {
    noStandards: 'No standards on this work yet.',

    // The most standards the chart draws at once, under the standards picker in the rail.
    // Shown when the class has more standards than that.
    upTo: (n: number) => `${String(n)} at most.`,

    // The empty state of the standards chart, in place of the lines.
    empty: 'No scored work yet.',

    // What a screen reader is told the chart is. The title already names the student,
    // the subject and the grading period, so this adds only what the axes are.
    chartLabel: (title: string) => `${title}, level over time`,

    // How the class did on one assignment, beneath the lines.
    classResults: 'Class results',
    distributionLabel: (title: string) => `Score distribution for ${title}`,
  },

  // Where the class's time actually goes, and whether each child is getting the time they
  // are owed.
  //
  // The one source here that is mostly not charts. Two of its three questions are magnitudes
  // against a target or against each other, which is a bar and a meter; a line over time
  // would be answering a question nobody asked of a timetable.
  schedule: {
    // The empty state of the Time source when the range holds no school day with a schedule,
    // and of the time-by-subject card when it has no bars.
    empty: 'No scheduled days in this range.',

    // The title of the card that reads each student's scheduled activity minutes against
    // the minutes required. On the whole-class screen and on one student's.
    services: 'Required minutes',
    // The weekly requirement beside an activity's name on that card, where every child under
    // it is owed the same. Where they are not, each row carries its own in a column.
    //
    // This and the three below take a length already written out, not a count of minutes:
    // hours and minutes is a decision about how long something is said to be, and it is the
    // same decision everywhere. See formatDuration.
    required: (howLong: string) => `${howLong}/wk required`,
    // The shortfall, which is the whole point. Said in words as well as drawn, because a bar
    // that stops short is not a number a teacher can put in a meeting.
    short: (howLong: string) => `${howLong} short`,
    overBy: (howLong: string) => `${howLong} over`,
    // The empty state of the whole-class required-minutes card when the class has no
    // activities.
    noServices: 'No activities yet.',
    // The empty state of the same card when the class has activities and none of them has
    // required minutes. Names the screen where they are set.
    noRequirements: 'No required minutes yet. Set them in Setup.',
    // A child's own figure, in the `column.required` column. Children on the same service
    // owed different amounts is the ordinary shape of a caseload.
    aWeekEach: (howLong: string) => `${howLong}/wk`,
    // A child's weeks on the whole-class card, in the `column.weeks` column, which says what
    // the two numbers are.
    weeksMet: (met: number, of: number) => `${String(met)} of ${String(of)}`,
    // The empty state of one student's required-minutes card. The card's title carries the
    // student's name.
    noneFor: 'None in this range.',

    // The verdict over a run of weeks: how many of the weeks that count were met. Beside the
    // activity's name on one student's card.
    metIn: (met: number, of: number) =>
      `met ${String(met)} of ${count(of, { one: 'full week', other: 'full weeks' })}`,
    // In place of the verdict where the range holds no full week. The minutes are still
    // shown beside it.
    noFullWeeks: 'No full week in this range.',
    // Why a week was set aside. A whole week of school is what a weekly requirement assumes.
    why: {
      partWeek: 'part week',
      closed: 'school closed',
      notEnrolled: 'not enrolled',
    },

    // The title of the whole-class card of bars, one per subject, activity or pair of them,
    // over the blocks the class is in the room for.
    byTopic: 'Time by subject',
    // The name of the bar for blocks that name neither a subject nor an activity.
    other: 'Other',

    // The title of one student's card of what the class did while the student was on a
    // block of their own. The student's name and the dates follow it, joined by bullets.
    missed: 'Teaching missed',
    // The empty state of that card.
    missesNothing: 'None in this range.',
    // On the hover of a bar of minutes missed or lost: what they were out of. Both lengths
    // arrive written out. The share follows it, joined by a bullet.
    outOfScheduled: (howLong: string, scheduled: string) => `${howLong} of ${scheduled} scheduled`,
    // One line of a hover that breaks an amount down: a thing, or a week, and how long.
    // The shape of the behaviors source's `breakdownLine`.
    hoverLine: (name: string, howLong: string) => `${name}: ${howLong}`,

    // The title of one student's card of teaching time lost to interfering behaviors, read
    // from the behavior log against the schedule. The student's name and the dates follow
    // it, joined by bullets.
    missedToBehaviors: 'Time lost to behaviors',
    // The empty state of that card.
    missesNothingToBehaviors: 'None in this range.',

    // The title of the whole-class card with one bar per student, both losses on it, most
    // lost first.
    whoMisses: 'Most time missed',
    // The empty state of that card.
    nobodyMisses: 'None in this range.',
    // The two parts of a child's bar, over the column of figures each one is counted in.
    notWithClass: 'Not with the class',
    toBehaviors: common.behaviors,

    column: {
      student: 'Student',
      activity: 'Activity',
      subject: 'Subject',
      week: 'Week of',
      weeks: 'Full weeks met',
      scheduled: 'Scheduled',
      required: 'Required',
      difference: 'Difference',
      minutes: 'Minutes',
      share: 'Share',
    },
  },

  // A screening given a few times a year, read against the test's own ranges.
  benchmarks: {
    // The empty state of the Benchmarks source when the class has no benchmarks: its title,
    // and under it the tab where one is added.
    none: {
      title: 'No benchmarks yet',
      body: 'Add one in the Benchmarks tab.',
    },

    // The unfiltered option of the Subject picker in the rail.
    everySubject: common.all,

    // The unit is named only when the test has one, so a benchmark measured in words a
    // minute says so and a bare one is left alone.
    named: (name: string, unit: string | undefined) =>
      unit === undefined ? name : `${name} (${unit})`,

    ranges: 'Ranges',

    // A figure from this chart, read out: the label at the end of a line and the hover
    // both come through here, so they cannot disagree about it.
    value: scoreWithUnit,

    // What the side of the chart is measuring. The chart draws a position between the
    // bottom of the lowest range and the top of the test, so without this the numbers up
    // the side are a scale nobody named.
    // A test where less is better is drawn with its lowest scores at the top, and says so,
    // because the numbers up the side then run the other way from every other chart.
    axis: (unit: string | undefined, lowerIsBetter?: boolean) =>
      `${unit === undefined ? 'Score' : `Score in ${unit}`}${lowerIsBetter === true ? ', lower is better' : ''}`,

    // At the foot of the rail: the chart covers the whole year whatever dates the other
    // sources are filtered to.
    wholeYear: 'Shows the whole year.',

    // The empty state of the benchmark chart, in place of the lines.
    empty: 'No results yet.',
    chartLabel: (title: string) => `${title}, benchmark score over time`,

    // What a teacher reads on hover: the sitting, the raw score in the test's own units,
    // and the range it landed in.
    sitting: (label: string, score: string, unit: string | undefined, range: string) =>
      bullets([label, scoreWithUnit(score, unit), range]),

    column: {
      sitting: 'Session',
      score: (unit: string | undefined) =>
        unit === undefined ? common.score : `${common.score} (${unit})`,
      range: 'Range',
    },
  },

  // A behavior log from a distance. Counts, never rates: a rate needs a denominator this
  // app does not have.
  behaviors: {
    // How much is behind the chart.
    records: (n: number) => count(n, { one: 'record', other: 'records' }),

    // The options of the Kind picker in the rail. Neither ticked is both.
    kind: {
      interfering: 'Interfering',
      desired: 'Desired',
    },

    // The empty state of the Behaviors source when the class has no grading periods. The
    // body names the screen where they are added.
    noTerms: {
      title: 'No grading periods yet',
      body: 'Add them in Setup.',
    },

    // The empty state of the Behaviors source when the student or class being read has no
    // records in the dates chosen.
    nothing: 'No records in this range.',

    // The name of the chart of records per school week. No component reads this entry.
    weekByWeek: 'By week',
    // Under the title of that chart: which way the bars go.
    weekByWeekHint: 'Interfering above the line, desired below.',

    // The title of the card ranking the behaviors named.
    whatWasRecorded: 'Behaviors',
    // The title of the card ranking the antecedents named.
    whatCameBefore: 'Antecedents',
    // Under that title when no record in the range names an antecedent.
    noAntecedents: 'No antecedents yet.',

    dayOfWeek: 'Day of the week',
    // What a bar is, which is the one thing about this chart a teacher has to be told: not
    // the 14th but every Monday in the span, added together. Nothing about hovering -- no
    // string in this app instructs a gesture, and a hover is not a gesture a tablet has.
    byWeekday: 'Records by day of the week',
    // One day read out, because a single bar cannot show the two kinds and the hover that
    // does is not something a screen reader reaches.
    // How much is said by the caller, as records or episodes, whichever is being counted.
    day: (day: string, amount: string, interfering: number, desired: number) =>
      `${day}: ${amount}, ${String(interfering)} interfering, ${String(desired)} desired`,
    // The two kinds of a day, under the count of it. A record naming one of each is on
    // both numbers, so this is what the day was made of rather than a division of it.
    split: (interfering: number, desired: number) =>
      `${String(interfering)} interfering, ${String(desired)} desired`,
    // One line of a day's breakdown: a child, or a behavior, and how many.
    breakdownLine: (name: string, n: number) => `${name}: ${String(n)}`,
    // The rest of a ranked list the hover has no room for. Worded as integrity's "and 3
    // more" rather than the schedule's "+3 more", which is cramped because a month cell is
    // an inch wide; a hover card has the room for the words.
    andMore: (n: number) => `and ${String(n)} more`,
    // The hover of a day of the week with no records in the dates chosen.
    nothingThatDay: 'No records.',

    timeOfDay: 'Time of day',
    byHour: 'Records by hour of the day',

    // The bar chart read aloud, one sentence per day.
    days: (days: readonly { date: string; interfering: number; desired: number }[]) =>
      'By day. ' +
      days
        .map((d) => `${d.date}: ${String(d.interfering)} interfering, ${String(d.desired)} desired`)
        .join('. '),

    // The empty state of the time-of-day card, when no record in the range has a time.
    noTimes: 'No times yet.',

    // What interfering behavior costs in teaching is on the Time source, beside what being
    // away from the class costs. See schedule.missedToBehaviors above.

    nothingToShow: 'Nothing to show.',

    // The clock as a teacher says it. The 24-hour reading is converted by the caller;
    // what is here is the half of the day and where it sits against the number.
    hour: (hour: number, half: 'am' | 'pm') => `${String(hour)}${half}`,

    column: {
      weekOf: 'Week of',
      interfering: 'Interfering',
      desired: 'Desired',
      day: 'Day',
      hour: 'Hour',
    },

    // How the charts count, in the rail: every record on its own, or a child's records close
    // together as one episode. The two words are the ones the teacher asked for.
    counting: {
      label: 'Count',
      isolated: 'Isolated',
      episodes: 'Episodes',
      // The gap, said around the box it is typed in: "Join records starting within [30]
      // minutes of the last one ending".
      joinWithin: 'Join records starting within',
      minutesAfter: 'minutes of the last one ending',
      // Under the box: how many records the dates hold and how many episodes they make.
      summary: (records: number, episodes: number) =>
        `${count(records, { one: 'record', other: 'records' })}, ${count(episodes, {
          one: 'episode',
          other: 'episodes',
        })}`,
    },
    // How much is behind the chart when counting episodes, the sibling of records.
    episodes: (n: number) => count(n, { one: 'episode', other: 'episodes' }),

    // The title of the card ranking what was done about it.
    whatWasDone: common.consequences,

    // The three lists a line chart can draw, which are the bar cards' titles.
    lines: {
      antecedents: common.antecedents,
      behaviors: common.behaviors,
      consequences: common.consequences,
      // The row under each line chart's axis: how much fell on each day or hour.
      total: 'Total',
      // One line read out: its name and the count at each point.
      series: (name: string, points: readonly string[]) => `${name}: ${points.join(', ')}`,
      // A point's hover: the name, where it is, and the count there.
      point: (name: string, at: string, n: number) => `${name}, ${at}: ${String(n)}`,
    },

    // The table under the charts, which lists what the charts counted.
    table: {
      records: common.records,
      episodes: 'Episodes',
      date: 'Date',
      time: 'Time',
      lasted: 'Lasted',
      student: common.student,
      antecedents: common.antecedents,
      behaviors: common.behaviors,
      consequences: common.consequences,
      note: 'Note',
      // An episode's time: from its first record's start to its last one ending.
      span: (from: string, to: string) => `${from} – ${to}`,
    },
  },
}
