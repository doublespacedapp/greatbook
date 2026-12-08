import { common } from './common'
import { count } from './format'

// The table viewer: every number behind the Trends tab, as a table a teacher can order,
// narrow and take away with them.
//
// It replaced seven small links, each of which opened its own hand-written table under its
// own chart. Seven places to learn, none of which could be sorted or narrowed, and a
// teacher who wanted the figures in a spreadsheet had to copy them out by hand. Five of
// the seven turned out to be the same behavior log grouped five different ways, which is
// why this is one screen over a choice of datasets rather than a table per card.
//
// Its own area rather than a section of trends, because the words here are not about
// charts: they are about a table, and the domain reads them to name its own columns.
export const explore = {
  // The accessible name of the table pane. Read by a screen reader only.
  title: 'Table',

  // The two ways of looking at this tab, as the switch at the head of its toolbar.
  //
  // The same control every data tab uses for its spreadsheet and its list, because this is
  // the same kind of choice: one tab, two ways of reading it, and the teacher moves between
  // them. It replaced seven small links that each opened one hand-written table under one
  // chart -- seven places to learn, none of which could be sorted.
  //
  // "Charts" and "Table" rather than the app's Grid and List, which on the other tabs mean
  // a spreadsheet or a set of cards. Here the difference is between a picture of how it has
  // gone and the figures underneath, so the words say that.
  way: {
    // What the pair of buttons is called, so two switches read apart to a screen reader.
    // Follows the shape the other tabs use for theirs: "Show behaviors as".
    showAs: 'Show this tab as',
    chart: 'Charts',
    data: 'Table',
  },

  // Which body of figures is being read. The tab's own name, because the four it offers are
  // the tab's four sources and the picker is the tab asking which one -- "Showing" read as a
  // state of the table rather than as the choice it is.
  showing: 'Data',

  // The two shapes, named for what a teacher gets rather than for what is done to the rows.
  //
  // Not the app's Grid and List, which on five other tabs mean a spreadsheet or a set of
  // cards. And not "One row each" and "Crossed", which were the first attempt: the first is
  // a description of the rows rather than a name for the view, and nobody says the second
  // out loud.
  //
  // Details and Summary are true as well as plain. The first is every fact the gradebook
  // holds, one to a line; the second groups them and puts a figure in each cell, which is a
  // summary in the ordinary sense of the word.
  shape: {
    long: 'Details',
    pivoted: 'Summary',
  },

  // Coloring the figures. Two labels because there are two things a figure is colored by,
  // and each is named the way the tab it was entered on names it: a mark by its level,
  // which is the grades grid's own "Shade cells by level", and a benchmark score by its
  // range, which is what the benchmarks tab calls a band.
  shade: {
    level: 'Shade cells by level',
    bands: 'Shade cells by range',
  },

  // The three choices that build a summary.
  //
  // The spreadsheet words, because that is where a teacher has met this before and they are
  // shorter than the plain-English attempt they replaced -- "Down the side", "Across the
  // top" and "In each cell" were unambiguous and took three words each to say what one
  // says.
  rows: 'Rows',
  columns: 'Columns',
  value: 'Cells',
  // The option in the Rows and Columns pickers of a summary that groups by no column.
  noColumns: 'None',
  // Putting what is down the side across the top and the other way about. "Swap" rather than
  // "Transpose", which is the word for the operation and not the word a teacher would use
  // for wanting to see the same figures the other way round.
  swap: 'Swap rows and columns',

  // What is in a cell, when the cell holds more than one result. Said beside the choice,
  // because a teacher reading 80% has to know whether it is one score or the mean of four.
  combined: (measure: string, how: string) => `${measure}, ${how}`,
  // How several rows become one figure, after the measure's name in the Cells picker of a
  // summary: "Minutes, total".
  how: {
    sum: 'total',
    mean: 'average',
    median: 'median',
    count: 'count',
    min: 'lowest',
    max: 'highest',
    // The most recent of a running figure over a group of rows.
    last: 'latest',
  },

  // Narrowing. One picker per column, each offering the values the table actually holds,
  // with its own search so a long list can be typed into rather than scrolled.
  // The rail's heading over what is currently narrowed.
  //
  // The plain word rather than "Narrow to". A teacher who has used a spreadsheet knows what
  // a filter is, and the section holds several of them, so a noun reads better over a list
  // than an instruction does.
  narrow: 'Filters',
  // One column's funnel, named for a screen reader. The funnel itself says nothing.
  filterBy: (what: string) => `Filter by ${what.toLowerCase()}`,
  // The control that offers the columns not yet filtered.
  //
  // Deliberately a second way to do what the funnel on each heading already does. The
  // heading is where a teacher looks once they are reading the table; the rail is where
  // they look before they have started, and in the crossed shape there are no column
  // headings to reach for at all.
  addNarrowing: 'Add filter',
  // The way back to the table as it opened. "Reset" rather than "Clear", which would read
  // as emptying the table rather than putting it back.
  reset: 'Reset',

  // Taking a column off the table, and putting it back.
  //
  // Hiding is offered on the heading, because a teacher deciding a column is in the way is
  // looking at it. Bringing one back has to be offered somewhere else, because a hidden
  // column has no heading left to press -- so the rail lists what is hidden.
  hideColumn: (what: string) => `Hide ${what.toLowerCase()}`,
  hidden: 'Hidden columns',
  showColumn: (what: string) => `Show ${what.toLowerCase()}`,
  // The accessible name of the button beside a filter in the rail that removes the filter,
  // as opposed to clearing the values it keeps.
  removeFilter: (what: string) => `Remove ${what.toLowerCase()} filter`,
  // The unfiltered state of one picker is common.all, the app's own "All".
  //
  // It was "Every student", "Every date" and so on, following grid.everyGradingPeriod. That
  // reads well on a dropdown standing alone and badly in a column of filters, where the
  // control already says which column it is and the long form repeats it back: "Student
  // Every student". The short word leaves the column's name doing that job once.
  // A row with nothing recorded in the column being grouped or narrowed by. Its own value
  // rather than a dropped row, because "how many records named no antecedent" is a fair
  // question and none of the old tables could answer it.
  nothingRecorded: 'Not recorded',
  // How many rows there are, and how many survived the narrowing. Both, because a teacher
  // who cannot see what a filter took away thinks the download is wrong.
  rowCount: (n: number) => count(n, { one: 'row', other: 'rows' }),
  narrowedTo: (shown: number, all: number) => `${String(shown)} of ${explore.rowCount(all)}`,

  // Choosing rows to get figures for. Named after what is in the row rather than where it
  // sits, because where it sits is exactly what ordering changes: "row 4" is a different
  // child a moment later.
  chooseRow: (what: string) => `Choose ${what}`,
  chooseEvery: 'Choose every row shown',
  // What the choice comes to, as one sentence.
  //
  // One sentence and one text node, because this is read out as well as drawn: a live
  // region holding six separately-styled numbers announces them one at a time in an order
  // nobody chose.
  chosen: (n: number, shown: number) => `${String(n)} of ${explore.rowCount(shown)} chosen`,
  // One column's figures, for the sentence that is read out.
  //
  // A dash between the column and its figures, and commas between the figures themselves.
  // It was a colon and the same middle dot the whole line is joined with, which put "Level:
  // Average: Meeting" on screen and left no way to tell where one column's figures ended
  // and the next column's name began.
  figures: (measure: string, parts: readonly string[]) => `${measure} — ${parts.join(', ')}`,
  // Plain labels, paired with their figure by labeled() where they are drawn.
  //
  // They read the other way round -- "82% on average", "50% lowest" -- which is how a person
  // says it about a percentage and falls apart the moment the figure is words: "Meeting on
  // average" and "Approaching lowest" are not sentences. Naming the figure first holds for
  // both, and it lines the labels up so a teacher reads down them rather than hunting for
  // where each number ends.
  //
  // Words rather than composed strings, so the line can be drawn with the labels recessive
  // and the figures dominant and still be read out as one sentence.
  figure: {
    total: 'Total',
    average: 'Average',
    lowest: 'Lowest',
    highest: 'Highest',
    // Rows in the choice that had nothing in this column. Said, because "eighteen rows, 82%
    // on average" is misleading when eleven of them were never marked. The same word the
    // Status column uses for a piece of work nobody handed in.
    missing: 'Missing',
  },

  // The note under a summary grouped by a column that can hold several values at a time,
  // such as the standards on an assignment or the behaviors on a record. A row is counted
  // once under each value.
  countedTwice: 'Work tagged with several is counted under each.',

  // Nothing survived the narrowing. Not a warning: narrowing to a child who was away that
  // fortnight is a reasonable thing to have asked for.
  nothing: 'Nothing to show.',
  // A summary that cannot be drawn until one column is settled, naming it and saying why.
  //
  // Two sentences: what to do, then what would go wrong otherwise. A teacher told only to
  // choose a benchmark would reasonably read it as a control they had missed rather than as
  // a figure the app is declining to invent.
  //
  // "Benchmark" and "subject", which are what the app calls those things everywhere else.
  // Not "screener", which is a word for the same idea that appears nowhere a teacher reads.
  settleFirst: (what: string, why: string) =>
    `Choose one ${what.toLowerCase()} to summarize. ${why}`,
  // The second sentence of settleFirst, in place of the summary. Chosen by which column
  // has to be settled.
  settleWhy: {
    // The Benchmark column.
    benchmark: 'Results from different benchmarks cannot be averaged.',
    // The Subject column.
    subject: 'Scores from different subjects cannot be averaged.',
    // The Session column. The second sentence names the other way to compare sessions.
    sitting:
      'Scores from different sessions cannot be averaged. To compare sessions, set Columns to Session.',
    // Any other column that has to be settled and has no sentence of its own.
    other: 'These figures cannot be averaged.',
  },

  // Taking the table away. "Download" rather than "Export", because Setup exports a class
  // template, which is a file this app can read back, and this is a file for a spreadsheet
  // the app will never see again.
  download: 'Download',
  // The label at the head of the download menu, above the two choices: how many rows the
  // file will hold.
  whatGoesOut: (n: number) => `${explore.rowCount(n)}, as shown`,
  // The two choices in the download menu. The first downloads an .xlsx file and the second
  // a .csv file.
  forSpreadsheet: 'Excel or Google Sheets',
  asPlainText: 'CSV file',
  // Where it went. Named, because a download lands somewhere the app cannot see and
  // "Saved" is not something a teacher can go and find.
  saved: (fileName: string) => `Saved ${fileName}`,

  // What each body of figures is, and what one of its rows is.
  //
  // The grain is on screen, not only here. A table whose grain is unstated is a table a
  // teacher can misread without finding out: forty rows for twenty children means one
  // thing if a row is a child and quite another if a row is a piece of work.
  sets: {
    // Two bodies of figures about the same marks, and the difference between them is the
    // one thing a teacher has to be told, because it decides what a row count means.
    //
    // Scores is one row per piece of work. Standards is one row per standard on a piece of
    // work, so a paper tagged with two standards is two rows -- and it can carry the running
    // level, which only exists per standard. They cannot be one dataset: merging them would
    // either double the rows on the scores table or drop the running level, and work tagged
    // with no standard at all would vanish from it.
    // The four are named after the tab's own four sources -- Grades, Standards, Benchmarks,
    // Behaviors -- rather than after what a row of each is. A teacher choosing what to read
    // is choosing between the same four things the charts are grouped under, and calling
    // them "Scores" and "Behavior records" here made the picker read as a different set.
    //
    // Each grain states what one row of that dataset is.
    scores: {
      title: 'Grades',
      grain: 'One row per student per assignment.',
    },
    standardLevels: {
      title: 'Standards',
      grain: 'One row per standard on each assignment.',
    },
    benchmarkResults: {
      title: 'Benchmarks',
      grain: 'One row per student per session.',
      // No note. It said that grading periods do not narrow a benchmark, which was worth
      // saying while the rail carried a shared date control that narrowed everything else.
      // The table is built over the whole year now and narrowed only by a Date filter a
      // teacher adds themselves, so there is no longer a hidden narrowing to warn about --
      // and the same sentence still stands on the benchmarks chart, where it still applies.
    },
    behaviorRecords: {
      title: 'Behaviors',
      grain: 'One row per record.',
    },
    // The same tab counted in episodes. Not a tab of its own: the Behaviors tab shows this
    // when the count is set to episodes.
    behaviorEpisodes: {
      title: 'Behaviors',
      grain: 'One row per episode.',
    },
    scheduledBlocks: {
      // The dataset of the class's schedule, one row per block per day.
      title: 'Scheduled time',
      grain: 'One row per block per school day.',
      // The note in the summary line under this table. The dataset has no student column,
      // so choosing a student does not narrow it.
      note: 'Same for every student.',
    },
    serviceWeeks: {
      // The dataset behind the required-minutes card on the Time charts, under the same
      // title as the card. See trends.schedule.services.
      title: 'Required minutes',
      grain: 'One row per student per activity per week.',
    },
    minutesMissed: {
      title: 'Teaching missed',
      grain: 'One row per student per subject missed.',
    },
  },

  // The columns, where the word is not already one the app uses elsewhere. Anything a
  // teacher already reads on another tab is taken from there instead: common.student,
  // common.assignment, common.score, common.behavior, common.records and the rest.
  column: {
    // A percent the class's own rounding has been applied to, over work that was marked.
    // Late penalties are in it, and work nobody has marked is not -- the same figure the
    // chart on the card shows, so the table agrees with what it was opened from.
    score: common.score,
    // Whether the work was marked, is missing, or was excused. Its own column rather than
    // folded into the score, because a missing piece of work and a piece of work nobody
    // has looked at yet are different facts about different people.
    status: 'Status',
    marked: 'Marked',
    missing: 'Missing',
    excused: 'Excused',
    notMarked: 'Not marked',
    late: 'Late',
    yes: 'Yes',
    no: 'No',
    // Worked out from the date rather than stored on the row, which is why it can be shown
    // for every source at once.
    gradingPeriod: 'Grading period',
    dayOfWeek: 'Day of the week',
    weekOf: 'Week of',
    hour: 'Time of day',
    // A record with no time on it cannot sit in an hour, so it sits here instead of being
    // dropped.
    noTime: 'No time recorded',
    date: 'Date',
    // The figure the chart's line draws: where a child stands once this piece of work is
    // counted in, rather than what this piece of work got on its own.
    //
    // "Running", on the model of a running total, which is language a teacher already has.
    // It was "Level after this" -- accurate, and reading like an instruction, three words
    // to say what one adjective says. In a summary it combines by taking the latest, so the
    // cell reads "Running score, latest".
    //
    // Two of each, because a class in standards mode calls a mark a level and every other
    // class calls it a score, and the pair has to agree: a table headed Score beside one
    // headed Running level reads as two different quantities when it is one quantity
    // measured twice. See src/domain/explore/builders/marks.ts, which chooses.
    runningLevel: 'Running level',
    runningScore: 'Running score',
    level: 'Level',
    // The columns that count rows rather than measure them.
    //
    // Each holds a 1 in every row and is only ever read in a summary cell, where it answers
    // "how many". Named as the plural of the thing being counted: "Assignments, count".
    piecesOfWork: 'Assignments',
    blocks: 'Blocks',

    // One time a benchmark was given, which is the word the benchmarks tab uses for it.
    sitting: 'Session',
    // How many results, as something to count in a cell. Its own word rather than the
    // session's, because a column headed Session twice in one table is a table nobody can
    // read.
    results: 'Results',
    range: 'Range',
    // The schedule.
    activity: 'Activity',
    // The column saying where the class was for a block, and its two values.
    place: 'Place',
    inTheRoom: 'In class',
    away: 'Out of class',
    // The column saying whether the teacher was with the class for a block, and its two
    // values. A different question from where the class was: the column above says the
    // class went to Art, and this says whether the teacher went too.
    teacher: 'Teacher',
    withThem: 'With class',
    notWithThem: 'Elsewhere',
    // The other adults named on the block, together in one cell rather than one row each:
    // the table counts minutes, and a block with two adults on it must not count twice.
    adults: 'Other adults',
    // The value of that column for a block that names no other adult.
    nobodyElse: 'None',
    minutes: 'Minutes',
    scheduled: 'Scheduled',
    required: 'Required',
    difference: 'Difference',
    // A week that could not be measured against a weekly requirement, and why.
    weeksMet: 'Weeks met',
    weeksJudged: 'Full weeks',
    setAside: 'Set aside',
    // The column saying which kind of week a row is: full, or one of the three set aside.
    why: 'Reason',
    partWeek: 'Part week',
    closed: 'School closed',
    notEnrolled: 'Not enrolled',
    fullWeek: 'Full week',
  },
}
