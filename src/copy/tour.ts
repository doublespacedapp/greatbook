import { common } from './common'
import { calendar } from './calendar'

// The guided tour: the offer that raises it, the card that walks it, the strip above the
// sample class it sometimes runs on, and the words of every stop.
//
// The wording follows docs/copy.md: a card's title is the name of the control it points
// at, and its body says what the control does, in the words a teacher already uses. The
// title names the control in words because the ring around it is not read out by a
// screen reader.
//
// The stops are keyed by their id rather than listed in order, because the order lives in
// src/ui/tour/tours.ts along with the rest of the structure: which tab a stop is about,
// what it points at, and what has to be true for it to be worth showing. Keying by id is
// what keeps reordering that list from handing one stop another's words. Several stops
// share a title, so the id is also the only thing that tells them apart.
export const tour = {
  // The card the tour itself is read in. Back, Next and Done are the same buttons every
  // dialog in the app uses, so they come from common; Skip is only said here.
  card: {
    // "Step 3 of 12". The total is the stops this class can show, counted when the tour
    // starts, so both halves are numbers the runner has and neither is written down.
    stepOf: (step: number, of: number) => `Step ${String(step)} of ${String(of)}`,
    // Leaving early. Not "Cancel": nothing is undone by stopping, and the honest reading
    // is that the rest is not wanted now.
    skip: 'Skip',
  },

  // The offer, which is made once and answered either way.
  offer: {
    // The heading of the offer card: the whole tour for a teacher who has seen none of
    // it, and the stops added since for one who has.
    title: (firstTime: boolean) => (firstTime ? 'Guided tour' : 'New features'),
    // The line under the heading. When the tour runs on the sample class, a second
    // sentence names it, in the same paragraph.
    body: (firstTime: boolean, sample: boolean) =>
      (firstTime ? 'A short tour of each tab.' : 'A short tour of what is new.') +
      (sample ? ' Uses Room 14, a sample class.' : ''),
    // The button that starts the tour, the same for both offers.
    start: 'Take a tour',
    // An answer rather than a delay, which is why it is not "Later".
    notNow: 'Not now',
  },

  // The strip along the top of the sample class.
  sandbox: {
    // The sentence in the strip, on screen for as long as the sample class is.
    strip: 'Room 14, a sample class. Nothing here is saved.',
    // The way out, for whoever opened the sandbox without saying otherwise. First run
    // words its own, because there the sample is being looked at rather than toured.
    leave: 'Leave the tour',
  },

  // The tour of the tabs, stop by stop. `name` sits beside the stops and is not one of
  // them: no stop is called that.
  //
  // The ids ending in -tab are the stops that open each tab: one sentence saying what the
  // tab is for, read against the tab's own button in the strip with its contents faded
  // below. They are what the question mark on a tab starts with, so each is written to
  // stand on its own rather than as a link between the stop before and the stop after.
  //
  // Most of the rest are marked as details in tours.ts and are read only when a teacher
  // asks about the tab they are on. Each names the control it points at and says what
  // the control does.
  tabs: {
    // The tour's own name, held by tours.ts.
    name: 'Tour of the tabs',

    // The first card, which points at nothing.
    welcome: {
      title: 'Tour',
      body: 'A short tour of each tab.',
    },

    // The class picker.
    classes: {
      title: common.classes,
      body: 'Switches the class every tab shows.',
    },

    // The row of tabs. The scrolling is said because the row hides its scrollbar: a
    // class with every optional tab on runs off the end of a narrow window.
    tabs: {
      title: 'Tabs',
      body: 'Setup builds the class, Grades takes scores, and the rest report on them. Scroll sideways if they do not all fit.',
    },

    // The save line, Undo, Redo and Back up in the top bar, as one stop.
    saving: {
      title: 'Save, undo, back up',
      body: 'Changes save as you make them. Undo reverses the last one, and Back up writes a copy.',
    },

    'grades-tab': {
      title: 'Grades',
      body: 'Scores are entered here.',
    },

    // The cells of the grid.
    'entering-scores': {
      title: 'Scores',
      body: 'Type a score and press Enter to move down the column.',
    },

    // The cells of the grid again, for the three codes. Late is a letter added to a
    // score rather than a code of its own, so it is given with an example.
    'score-codes': {
      title: 'Missing, excused, late',
      body: 'Type m for missing, x for excused, or l after a score for late: 8l.',
    },

    // The student column of the grid.
    'grid-students': {
      title: common.students,
      body: 'The roster stays in place as you scroll.',
    },

    // The heading row of the grid.
    'grid-headers': {
      title: 'Assignments',
      body: 'One column per assignment. Click a heading to edit it.',
    },

    // The grade column of the grid.
    'grid-grade': {
      title: 'Grade',
      body: "Each student's current grade for the filters showing.",
    },

    // The class average row of the grid.
    'grid-average': {
      title: 'Class average',
      body: 'The class average on each assignment.',
    },

    // The stop covers every filter in the row at once, because they are one control in
    // the teacher's mind and pointing at the first of four would say otherwise. The first
    // of them takes all dates, one grading period, or any range typed in.
    'grid-filters': {
      title: 'Filters',
      body: 'Show one date range, subject, standard, or category.',
    },

    // The Display menu of the grid.
    'grid-display': {
      title: 'Display',
      body: 'Color settings and the shading key.',
    },

    // The Add assignment button.
    'add-assignment': {
      title: 'Add assignment',
      body: 'Set its name, points, and standards.',
    },

    // The switch between the two layouts of the Grades tab.
    'grades-layout': {
      title: 'Grid and list',
      body: 'The grid is for entering scores; the list is for editing assignments.',
    },

    // The rows of the list layout.
    'assignment-list': {
      title: 'Assignment list',
      body: 'One row per assignment. Click one to edit it.',
    },

    // The search box of the list layout.
    'assignment-find': {
      title: common.search,
      body: 'Search by title. The filters beside it narrow the list.',
    },

    'benchmarks-tab': {
      title: common.benchmarks,
      body: 'Tests given a few times a year.',
    },

    // The grid of the Benchmarks tab.
    'benchmark-scores': {
      title: 'Scores',
      body: 'One row per student, one column per session.',
    },

    // The key to the ranges.
    benchmarks: {
      title: 'Ranges',
      body: 'What each score range covers.',
    },

    // The rows of the list layout.
    'benchmark-list': {
      title: 'Benchmark list',
      body: 'Each benchmark with its sessions. Ranges are edited here.',
    },

    // The picker that chooses one benchmark.
    'benchmark-which': {
      title: common.benchmark,
      body: 'Chooses the benchmark shown. Each has its own ranges and sessions.',
    },

    // The Add session button.
    'benchmark-sittings': {
      title: 'Add session',
      body: 'A session is one date the benchmark was given, and one column of scores.',
    },

    // The Add benchmark button.
    'benchmark-new': {
      title: 'Add benchmark',
      body: 'Set its name, maximum, and ranges.',
    },

    // The switch between the two layouts of the Benchmarks tab.
    'benchmarks-layout': {
      title: 'Grid and list',
      body: 'The grid is for entering scores; the list is for editing benchmarks.',
    },

    'behaviors-tab': {
      title: common.behaviors,
      body: 'A dated record of behaviors, for conferences and referrals.',
    },

    // The grid of the Behaviors tab.
    behaviors: {
      title: 'Behavior log',
      body: 'One row per student, one column per school day.',
    },

    // The button that records a behavior.
    'behaviors-record': {
      title: 'Record behavior',
      body: 'Choose the student, the date, and the behavior.',
    },

    // The key to the two kinds of dot in the grid.
    'behaviors-key': {
      title: 'Key',
      body: 'Interfering and desired. Behavior names are set in Setup.',
    },

    // The switch between the two layouts of the Behaviors tab.
    'behaviors-layout': {
      title: 'Grid and list',
      body: 'The grid shows the whole date range; the list shows notes.',
    },

    'contacts-tab': {
      title: common.contacts,
      body: 'A record of contacts with families.',
    },

    'calendar-tab': {
      title: common.calendar,
      body: 'The class schedule, lesson plans, and students out of class.',
    },
    // The week grid of the Calendar tab.
    'calendar-week': {
      title: 'Week',
      body: 'Drag a block to move it, or its edge to resize it. Drag across the grid to select several.',
    },
    // Lists. Two stops: the tab, and the groups a name is dragged between.
    'lists-tab': {
      title: common.lists,
      body: 'Other things kept per student: seating groups, forms returned.',
    },
    'lists-groups': {
      title: 'Groups',
      body: 'Drag a name to another group to move it.',
    },
    // The bar down the edge of each day's column.
    'calendar-all-in-class': {
      title: calendar.allInClass,
      body: 'Times when no student is out of class, with their lengths.',
    },
    // The rail of students out of class.
    'calendar-out-of-class': {
      title: calendar.outOfClass,
      body: 'Students out of class, and what they miss.',
    },
    // The switch between the calendar's two modes, named for the second of them.
    'calendar-plan': {
      title: 'Plan',
      body: 'Plan holds what each block covers and the assignments set from it.',
    },
    // The switch between day, week and month.
    'calendar-span': {
      title: 'Day, week or month',
      body: 'Day shows what is on now. Days off are marked in Month.',
    },
    // The Calendar panel in Setup.
    'setup-calendar': {
      title: common.calendar,
      body: 'Activities, other adults, and the rotation.',
    },

    // The grid of the Contacts tab.
    contacts: {
      title: 'Contact log',
      body: 'One row per student. Last is the most recent contact.',
    },

    // The button that records a contact.
    'contacts-record': {
      title: 'Record contact',
      body: 'Record who was reached, how, and what was said.',
    },

    // The switch between the two layouts of the Contacts tab.
    'contacts-layout': {
      title: 'Grid and list',
      body: 'The grid shows who has been reached; the list shows notes.',
    },

    'trends-tab': {
      // Follows the tab's own word.
      title: 'Data',
      body: 'Charts and tables of everything recorded.',
    },

    // The switch between one student and the whole class.
    trends: {
      title: 'Student or class',
      body: 'Charts one student or the whole class.',
    },

    // The side panel of choices the chart is drawn from.
    'trends-picks': {
      title: 'Chart options',
      body: 'Choose the student, subject, dates, and standards.',
    },

    // The standards drawn on the chart. The search is said because a class can have more
    // standards than the four shown.
    'trends-standards': {
      title: common.standards,
      body: 'The standards on the chart, four at most. Search to add one.',
    },

    'trends-chart': {
      title: 'Chart',
      body: 'One line per standard.',
    },

    // The table of the Data tab.
    'trends-table': {
      title: 'Table',
      body: 'The same figures as a table to sort, filter, and download.',
    },

    // The tabs that choose what the chart draws.
    'trends-source': {
      title: 'Data',
      body: 'Chooses what is charted.',
    },

    'reports-tab': {
      title: 'Reports',
      body: 'Report cards, built from the scores entered.',
    },

    // The list of students.
    'report-cards': {
      title: common.students,
      body: 'Chooses whose card is shown. A lock marks a finalized card.',
    },

    // Keyed by the stop's id, which never changes; what it is about did. A report is its
    // own thing now, with its own dates and its own choice of what its cards show.
    'report-card-period': {
      title: 'Report',
      body: 'A report covers a date range. The box below searches students.',
    },

    // The card.
    'report-card-body': {
      title: 'Report card',
      body: 'One section per subject, with the grade and a comment.',
    },

    // The toolbar over the card.
    finalize: {
      title: 'Finalize and print',
      body: 'Finalize locks the grades as they stand. A card can be reopened.',
    },

    'setup-tab': {
      title: 'Setup',
      body: 'The class, its students, and how it is graded.',
    },

    // The rail of panels in Setup.
    setup: {
      title: 'Panels',
      body: 'One panel for each part of the class.',
    },

    'setup-students': {
      title: 'Students',
      body: 'Add students, edit names, and mark students who have left.',
    },

    'setup-subjects': {
      title: 'Subjects',
      body: 'Each subject has a color, used on its grid columns.',
    },

    'setup-standards': {
      title: 'Standards',
      body: 'Type standards in, or import them from a file.',
    },

    'setup-categories': {
      title: 'Categories',
      body: 'Homework, quizzes, tests, with a weight for each.',
    },

    'setup-grading': {
      title: 'Grading',
      body: 'Category weighting, missing and late work, rounding, and grade scales.',
    },

    'setup-class': {
      title: 'Class',
      body: 'Name, grade level, grading periods, and optional tabs.',
    },

    // The last rows of the rail, drawn only for a class that has turned those tabs on.
    'setup-behaviors': {
      title: common.behaviors,
      body: 'Behaviors, antecedents, and consequences for this class.',
    },

    'setup-contacts': {
      title: 'Contact methods',
      body: 'Ways a family is reached: call, email, note home.',
    },
    'setup-lists': {
      title: common.lists,
      body: 'Lists are set up here and filled in on the Lists tab.',
    },

    // The Settings button.
    settings: {
      title: 'Settings',
      body: 'Copies of the gradebook, backups, and updates.',
    },

    // The Sync section of Settings.
    'settings-copies': {
      title: 'Sync',
      body: 'Names the gradebook and turns on the places a copy is kept.',
    },

    'settings-backups': {
      title: 'Backups',
      body: 'Dated copies in a folder you choose.',
    },

    // The restore section of Settings.
    'settings-restore': {
      title: 'Restore from a file',
      body: 'Replaces the open gradebook with a file you choose.',
    },

    // The tour section of Settings.
    'settings-tour': {
      title: 'Tour',
      body: 'Runs the tour again, or resets it.',
    },

    // The last card, which points at nothing.
    finish: {
      title: 'End of tour',
      body: 'The question mark on a tab explains that tab.',
    },
  },
}
