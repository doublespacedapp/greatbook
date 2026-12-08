import { tour } from '@/copy'

import {
  type Tour,
  hasBehaviors,
  hasBenchmarks,
  hasContacts,
  hasPullouts,
  hasGroupableList,
  hasLists,
  hasSchedule,
  hasOtherTrendSources,
  hasScoreGrid,
  hasSeveralBenchmarks,
  hasStudents,
  isOwnGradebook,
} from './steps'

// The tour of the tabs.
//
// The structure is here: adding a stop for a feature is one object in this list, and a
// second flow later is one more Tour beside this one. Nothing in the runner knows what any
// of these say. The words are in src/copy/tour.ts, keyed by the same stop ids, so
// reordering this list cannot hand a stop another stop's card.
//
// The shape is a group per tab, in the order the bar draws them. Each group opens with the
// stop marked `intro`, which points at that tab's own button in the strip while the tab it
// belongs to is already showing behind the dimming -- so the teacher is told which tab they
// have arrived on and sees its contents faded below before anything on it is pointed at.
// Then the stops about what is on it. Without that, the tour changed tabs between one stop
// and the next with nothing to say it had.
//
// Within a group, after the intro, the stops run in the order the tab reads: left to
// right, top to bottom, which for every tab means the toolbar strip and then whatever is
// under it. tests/ui/tour-reading-order.test.tsx holds the list to that by rendering each
// screen and comparing the stops against the document, so a control that moves in a layout
// change fails here rather than sending a teacher back up the screen.
//
// The one exception is the stop, or the pair of them, that says what the tab is actually
// for: those lead their group, ahead of the toolbar above them. A teacher arriving on
// Grades is told to type a score before they are told about the grid/list switch, and
// everything after that reads down the screen. The exception is deliberate and small --
// only the four tabs scores are typed into have such a stop, and each is marked `leads`
// below.
//
// Within a group, the stops marked `detail` are the ones the walk through the app leaves
// out and the question mark on that tab puts in. The tour is meant to be taken in one
// sitting; what a teacher wants when they stop on a tab and ask about it is everything.
// They are read in the same reading order as the walk, so the walk is what is left when
// the details are taken out rather than a separate list.
//
// A group's intro carries the same `when` as the stops under it, so a tab is never
// introduced and then found to have nothing to show.
export const tabsTour: Tour = {
  id: 'tabs',
  name: tour.tabs.name,
  stops: [
    {
      id: 'welcome',
      view: null,
      anchor: null,
      title: tour.tabs.welcome.title,
      body: tour.tabs.welcome.body,
    },
    // These three point at the shell rather than at anything on a tab, so none of them
    // names one: the class picker, the strip and the buttons at the far end are there
    // whichever tab is showing, and belonging to Grades would put them at the front of
    // the question mark on Grades, which asks about the spreadsheet.
    //
    // They are in the order the bar holds them, which is the order everything below is
    // in too: the picker, then the strip, then the buttons at the far end.
    {
      id: 'classes',
      view: null,
      anchor: 'class-picker',
      title: tour.tabs.classes.title,
      body: tour.tabs.classes.body,
      prefer: 'below',
    },
    {
      id: 'tabs',
      view: null,
      anchor: 'tab-strip',
      title: tour.tabs.tabs.title,
      body: tour.tabs.tabs.body,
      prefer: 'below',
    },
    {
      id: 'saving',
      view: null,
      anchor: 'top-bar-save',
      title: tour.tabs.saving.title,
      body: tour.tabs.saving.body,
      prefer: 'below',
    },

    // Setup, which the bar now draws first: a class has to exist before anything else on
    // the bar has something to show. The details are one per row of the rail, in the order
    // the rail draws them: each says what is behind a row rather than opening it, because
    // a teacher reading about the roster is being told where the roster is, and pushing
    // them through eight panels to hear it would be a worse way to say the same thing.
    {
      id: 'setup-tab',
      view: 'setup',
      anchor: 'tab-setup',
      intro: true,
      title: tour.tabs['setup-tab'].title,
      body: tour.tabs['setup-tab'].body,
      prefer: 'below',
    },
    {
      id: 'setup',
      view: 'setup',
      anchor: 'setup-rail',
      // The whole rail, so the group has to be open for it to be the rail a teacher will
      // meet rather than a collapsed half of one.
      layout: 'class',
      title: tour.tabs.setup.title,
      body: tour.tabs.setup.body,
      prefer: 'right',
    },
    {
      id: 'setup-class',
      view: 'setup',
      anchor: 'setup-class',
      layout: 'class',
      detail: true,
      title: tour.tabs['setup-class'].title,
      body: tour.tabs['setup-class'].body,
      prefer: 'right',
    },
    {
      id: 'setup-students',
      view: 'setup',
      anchor: 'setup-students',
      layout: 'students',
      detail: true,
      title: tour.tabs['setup-students'].title,
      body: tour.tabs['setup-students'].body,
      prefer: 'right',
    },
    {
      id: 'setup-subjects',
      view: 'setup',
      anchor: 'setup-subjects',
      layout: 'subjects',
      detail: true,
      title: tour.tabs['setup-subjects'].title,
      body: tour.tabs['setup-subjects'].body,
      prefer: 'right',
    },
    {
      id: 'setup-grading',
      view: 'setup',
      anchor: 'setup-grading',
      layout: 'grading',
      detail: true,
      title: tour.tabs['setup-grading'].title,
      body: tour.tabs['setup-grading'].body,
      prefer: 'right',
    },
    {
      id: 'setup-categories',
      view: 'setup',
      anchor: 'setup-categories',
      layout: 'categories',
      detail: true,
      title: tour.tabs['setup-categories'].title,
      body: tour.tabs['setup-categories'].body,
      prefer: 'right',
    },
    {
      id: 'setup-standards',
      view: 'setup',
      anchor: 'setup-standards',
      layout: 'standards',
      detail: true,
      title: tour.tabs['setup-standards'].title,
      body: tour.tabs['setup-standards'].body,
      prefer: 'right',
    },
    // The last two rows are drawn only for a class that has turned those tabs on, which
    // is the same thing their stops wait for. Without these two the rail had rows the
    // tour walked past without a word.
    {
      id: 'setup-behaviors',
      view: 'setup',
      anchor: 'setup-behaviors',
      layout: 'behaviors',
      detail: true,
      title: tour.tabs['setup-behaviors'].title,
      body: tour.tabs['setup-behaviors'].body,
      prefer: 'right',
      when: hasBehaviors,
    },
    {
      id: 'setup-contacts',
      view: 'setup',
      anchor: 'setup-contacts',
      layout: 'contacts',
      detail: true,
      title: tour.tabs['setup-contacts'].title,
      body: tour.tabs['setup-contacts'].body,
      prefer: 'right',
      when: hasContacts,
    },

    // Grades.
    {
      id: 'grades-tab',
      view: 'grid',
      anchor: 'tab-grid',
      intro: true,
      title: tour.tabs['grades-tab'].title,
      body: tour.tabs['grades-tab'].body,
      prefer: 'below',
    },
    // The two that say what the tab is for, ahead of the toolbar above them. Everything
    // after these reads down the screen.
    {
      id: 'entering-scores',
      view: 'grid',
      // The spreadsheet, not the list: Grades remembers which of the two it was left in,
      // and a stop about typing a score into a cell has nothing to point at in the other
      // one. Every stop below that points into the spreadsheet says the same.
      layout: 'grid',
      anchor: 'grid-body',
      leads: true,
      title: tour.tabs['entering-scores'].title,
      body: tour.tabs['entering-scores'].body,
      prefer: 'above',
      when: hasScoreGrid,
    },
    {
      id: 'score-codes',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-body',
      leads: true,
      title: tour.tabs['score-codes'].title,
      body: tour.tabs['score-codes'].body,
      prefer: 'above',
      when: hasScoreGrid,
    },
    // The toolbar, left to right.
    {
      id: 'grades-layout',
      view: 'grid',
      // The switch sits in both layouts' toolbars, so this is the one Grades stop that
      // would find its anchor either way. Named anyway, so that the stop about switching
      // is read from the side the tour has been on.
      layout: 'grid',
      anchor: 'grades-layout-switch',
      title: tour.tabs['grades-layout'].title,
      body: tour.tabs['grades-layout'].body,
      prefer: 'below',
    },
    {
      id: 'grid-filters',
      view: 'grid',
      layout: 'grid',
      // Every filter in the row carries this name and the spotlight covers all of them
      // at once, because they are one control in the teacher's mind and pointing at the
      // first of four would say otherwise.
      anchor: 'grid-filters',
      title: tour.tabs['grid-filters'].title,
      body: tour.tabs['grid-filters'].body,
      prefer: 'below',
    },
    {
      id: 'grid-display',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-display',
      title: tour.tabs['grid-display'].title,
      body: tour.tabs['grid-display'].body,
      prefer: 'below',
    },
    {
      id: 'add-assignment',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-add-assignment',
      title: tour.tabs['add-assignment'].title,
      body: tour.tabs['add-assignment'].body,
      prefer: 'below',
    },
    // The spreadsheet under it: the row across the top, the column down the side, then
    // the two the grid works out for itself.
    {
      id: 'grid-headers',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-header-row',
      detail: true,
      title: tour.tabs['grid-headers'].title,
      body: tour.tabs['grid-headers'].body,
      prefer: 'below',
      when: hasScoreGrid,
    },
    {
      id: 'grid-students',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-student-column',
      detail: true,
      title: tour.tabs['grid-students'].title,
      body: tour.tabs['grid-students'].body,
      prefer: 'right',
      when: hasScoreGrid,
    },
    {
      id: 'grid-grade',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-grade-column',
      detail: true,
      title: tour.tabs['grid-grade'].title,
      body: tour.tabs['grid-grade'].body,
      prefer: 'below',
      when: hasScoreGrid,
    },
    {
      id: 'grid-average',
      view: 'grid',
      layout: 'grid',
      anchor: 'grid-class-average',
      detail: true,
      title: tour.tabs['grid-average'].title,
      body: tour.tabs['grid-average'].body,
      prefer: 'above',
      when: hasScoreGrid,
    },
    // The other side of the tab, which the walk names and does not open. These two do,
    // which is why they say the layout they need -- and they read in that layout's own
    // order: the box in its toolbar, then the rows under it.
    {
      id: 'assignment-find',
      view: 'grid',
      layout: 'list',
      anchor: 'assignment-search',
      detail: true,
      title: tour.tabs['assignment-find'].title,
      body: tour.tabs['assignment-find'].body,
      prefer: 'below',
    },
    {
      id: 'assignment-list',
      view: 'grid',
      layout: 'list',
      anchor: 'assignment-rows',
      detail: true,
      title: tour.tabs['assignment-list'].title,
      body: tour.tabs['assignment-list'].body,
      prefer: 'right',
    },

    // Benchmarks, which reads the way Grades does: what the tab is for, then the toolbar
    // left to right, then the list on the other side of the layout switch.
    //
    // Nothing here is a detail any more. Screeners are the part of the app a teacher is
    // least likely to have met before, and a walk that named the tab and then said one
    // sentence about the color bands left the grid they are typed into, and the list
    // where they are set up, entirely unmentioned.
    {
      id: 'benchmarks-tab',
      view: 'benchmarks',
      anchor: 'tab-benchmarks',
      intro: true,
      title: tour.tabs['benchmarks-tab'].title,
      body: tour.tabs['benchmarks-tab'].body,
      prefer: 'below',
      when: hasBenchmarks,
    },
    // What the tab is for, ahead of the toolbar over it, which is what Grades, Behaviors
    // and Contacts all do with the thing their scores go into.
    {
      id: 'benchmark-scores',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmarks-grid',
      leads: true,
      title: tour.tabs['benchmark-scores'].title,
      body: tour.tabs['benchmark-scores'].body,
      prefer: 'above',
      when: hasBenchmarks,
    },
    {
      id: 'benchmarks-layout',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmarks-layout-switch',
      title: tour.tabs['benchmarks-layout'].title,
      body: tour.tabs['benchmarks-layout'].body,
      prefer: 'below',
      when: hasBenchmarks,
    },
    {
      id: 'benchmark-which',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmark-picker',
      title: tour.tabs['benchmark-which'].title,
      body: tour.tabs['benchmark-which'].body,
      prefer: 'below',
      when: hasSeveralBenchmarks,
    },
    {
      id: 'benchmarks',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmark-band-key',
      title: tour.tabs.benchmarks.title,
      body: tour.tabs.benchmarks.body,
      prefer: 'below',
      when: hasBenchmarks,
    },
    {
      // The id is what "already read" is recorded against and so never changes; the
      // words it is read in say "session", which is what the button says.
      id: 'benchmark-sittings',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmark-sitting',
      title: tour.tabs['benchmark-sittings'].title,
      body: tour.tabs['benchmark-sittings'].body,
      prefer: 'below',
      when: hasBenchmarks,
    },
    {
      id: 'benchmark-new',
      view: 'benchmarks',
      layout: 'grid',
      anchor: 'benchmark-add',
      title: tour.tabs['benchmark-new'].title,
      body: tour.tabs['benchmark-new'].body,
      prefer: 'below',
      when: hasBenchmarks,
    },
    // The other side of the switch, which the stop above names and does not open. The
    // counterpart of assignment-list on Grades, and there for the same reason: this is
    // where a benchmark's ranges are changed, and the grid has no way in.
    {
      id: 'benchmark-list',
      view: 'benchmarks',
      layout: 'list',
      anchor: 'benchmark-rows',
      title: tour.tabs['benchmark-list'].title,
      body: tour.tabs['benchmark-list'].body,
      prefer: 'right',
      when: hasBenchmarks,
    },

    // Behaviors: what the log is, then the toolbar over it left to right.
    {
      id: 'behaviors-tab',
      view: 'behaviors',
      anchor: 'tab-behaviors',
      intro: true,
      title: tour.tabs['behaviors-tab'].title,
      body: tour.tabs['behaviors-tab'].body,
      prefer: 'below',
      when: hasBehaviors,
    },
    {
      id: 'behaviors',
      view: 'behaviors',
      layout: 'grid',
      anchor: 'behaviors-grid',
      leads: true,
      title: tour.tabs.behaviors.title,
      body: tour.tabs.behaviors.body,
      prefer: 'above',
      when: hasBehaviors,
    },
    {
      id: 'behaviors-layout',
      view: 'behaviors',
      layout: 'grid',
      anchor: 'behaviors-layout-switch',
      detail: true,
      title: tour.tabs['behaviors-layout'].title,
      body: tour.tabs['behaviors-layout'].body,
      prefer: 'below',
      when: hasBehaviors,
    },
    {
      id: 'behaviors-key',
      view: 'behaviors',
      layout: 'grid',
      anchor: 'behaviors-key',
      detail: true,
      title: tour.tabs['behaviors-key'].title,
      body: tour.tabs['behaviors-key'].body,
      prefer: 'below',
      when: hasBehaviors,
    },
    {
      id: 'behaviors-record',
      view: 'behaviors',
      layout: 'grid',
      anchor: 'behaviors-record',
      detail: true,
      title: tour.tabs['behaviors-record'].title,
      body: tour.tabs['behaviors-record'].body,
      prefer: 'below',
      when: hasBehaviors,
    },

    // Contacts, which reads the same way Behaviors does.
    {
      id: 'contacts-tab',
      view: 'contacts',
      anchor: 'tab-contacts',
      intro: true,
      title: tour.tabs['contacts-tab'].title,
      body: tour.tabs['contacts-tab'].body,
      prefer: 'below',
      when: hasContacts,
    },
    {
      id: 'contacts',
      view: 'contacts',
      layout: 'grid',
      anchor: 'contacts-grid',
      leads: true,
      title: tour.tabs.contacts.title,
      body: tour.tabs.contacts.body,
      prefer: 'above',
      when: hasContacts,
    },
    {
      id: 'contacts-layout',
      view: 'contacts',
      layout: 'grid',
      anchor: 'contacts-layout-switch',
      detail: true,
      title: tour.tabs['contacts-layout'].title,
      body: tour.tabs['contacts-layout'].body,
      prefer: 'below',
      when: hasContacts,
    },
    {
      id: 'contacts-record',
      view: 'contacts',
      layout: 'grid',
      anchor: 'contacts-record',
      detail: true,
      title: tour.tabs['contacts-record'].title,
      body: tour.tabs['contacts-record'].body,
      prefer: 'below',
      when: hasContacts,
    },

    // Schedule. Four stops, and three of them are about the three tracks in one day
    // column, which is the thing a teacher will not work out by looking.
    {
      id: 'calendar-tab',
      view: 'calendar',
      anchor: 'tab-calendar',
      intro: true,
      title: tour.tabs['calendar-tab'].title,
      body: tour.tabs['calendar-tab'].body,
      prefer: 'below',
      when: hasSchedule,
    },
    {
      id: 'calendar-week',
      view: 'calendar',
      layout: 'week',
      anchor: 'calendar-week',
      leads: true,
      title: tour.tabs['calendar-week'].title,
      body: tour.tabs['calendar-week'].body,
      prefer: 'above',
      when: hasSchedule,
    },
    // The rail that is the reason the tab is worth having, and the one nothing on screen
    // explains: a blue bar down the edge of a column says nothing on its own.
    {
      id: 'calendar-all-in-class',
      view: 'calendar',
      layout: 'week',
      anchor: 'calendar-here-track',
      leads: true,
      title: tour.tabs['calendar-all-in-class'].title,
      body: tour.tabs['calendar-all-in-class'].body,
      prefer: 'right',
      when: hasSchedule,
    },
    {
      id: 'calendar-out-of-class',
      view: 'calendar',
      layout: 'week',
      anchor: 'calendar-out-rail',
      detail: true,
      title: tour.tabs['calendar-out-of-class'].title,
      body: tour.tabs['calendar-out-of-class'].body,
      prefer: 'left',
      when: hasPullouts,
    },
    {
      id: 'calendar-plan',
      view: 'calendar',
      anchor: 'calendar-mode-switch',
      title: tour.tabs['calendar-plan'].title,
      body: tour.tabs['calendar-plan'].body,
      prefer: 'below',
      when: hasSchedule,
    },
    {
      id: 'calendar-span',
      view: 'calendar',
      anchor: 'calendar-span-switch',
      detail: true,
      title: tour.tabs['calendar-span'].title,
      body: tour.tabs['calendar-span'].body,
      prefer: 'below',
      when: hasSchedule,
    },
    {
      id: 'setup-calendar',
      view: 'setup',
      anchor: 'setup-calendar',
      layout: 'calendar',
      detail: true,
      title: tour.tabs['setup-calendar'].title,
      body: tour.tabs['setup-calendar'].body,
      prefer: 'right',
      when: hasSchedule,
    },

    // Lists. Two stops: what the tab is for, and the grouped view, which is the one thing
    // about it a teacher will not work out by looking -- a column of names with no handle on
    // it does not say that the names can be dragged.
    {
      id: 'lists-tab',
      view: 'lists',
      anchor: 'tab-lists',
      intro: true,
      title: tour.tabs['lists-tab'].title,
      body: tour.tabs['lists-tab'].body,
      prefer: 'below',
      when: hasLists,
    },
    {
      id: 'lists-groups',
      view: 'lists',
      layout: 'list',
      anchor: 'lists-groups',
      leads: true,
      title: tour.tabs['lists-groups'].title,
      body: tour.tabs['lists-groups'].body,
      prefer: 'above',
      // Only where a column actually groups: a number or a date column draws a sorted row
      // per student, and this stop would be describing a gesture it does not offer.
      when: hasGroupableList,
    },
    // The Setup row, in this group rather than with the other Setup details, which is where
    // Schedule keeps its own -- and the Setup screen reads Schedule then Lists, so a stop
    // filed above would send a teacher back up the rail. tour-reading-order holds this.
    {
      id: 'setup-lists',
      view: 'setup',
      anchor: 'setup-lists',
      layout: 'lists',
      detail: true,
      title: tour.tabs['setup-lists'].title,
      body: tour.tabs['setup-lists'].body,
      prefer: 'right',
      when: hasLists,
    },

    // Trends: the strip along the top, then the rail down the left, then the chart it
    // draws on the right.
    {
      id: 'trends-tab',
      view: 'trends',
      anchor: 'tab-trends',
      intro: true,
      title: tour.tabs['trends-tab'].title,
      body: tour.tabs['trends-tab'].body,
      prefer: 'below',
    },
    {
      // First among this tab's stops, because the switch it points at is first in its
      // toolbar -- and the tour walks a screen the way the screen is read.
      id: 'trends-table',
      view: 'trends',
      anchor: 'trends-table',
      title: tour.tabs['trends-table'].title,
      body: tour.tabs['trends-table'].body,
      prefer: 'below',
    },
    {
      id: 'trends-source',
      view: 'trends',
      anchor: 'trends-source',
      title: tour.tabs['trends-source'].title,
      body: tour.tabs['trends-source'].body,
      prefer: 'below',
      when: hasOtherTrendSources,
    },
    {
      id: 'trends-picks',
      view: 'trends',
      anchor: 'trends-picks',
      title: tour.tabs['trends-picks'].title,
      body: tour.tabs['trends-picks'].body,
      prefer: 'right',
    },
    {
      // Inside the rail the stop above points at, and at the top of it, which is where
      // this sits in the reading order rather than beside it.
      id: 'trends',
      view: 'trends',
      anchor: 'trends-mode',
      title: tour.tabs.trends.title,
      body: tour.tabs.trends.body,
      prefer: 'right',
    },
    // Further down the same rail. Which standards are drawn is the choice this tab is
    // really about, and the walk used to pass it without a word.
    {
      id: 'trends-standards',
      view: 'trends',
      anchor: 'trends-standards',
      title: tour.tabs['trends-standards'].title,
      body: tour.tabs['trends-standards'].body,
      prefer: 'right',
    },
    {
      id: 'trends-chart',
      view: 'trends',
      anchor: 'trends-chart',
      title: tour.tabs['trends-chart'].title,
      body: tour.tabs['trends-chart'].body,
      prefer: 'left',
    },

    // Reports: the panel down the left, which reports and then which child, and then the
    // buttons over the card and the card itself.
    {
      id: 'reports-tab',
      view: 'reportCards',
      anchor: 'tab-reportCards',
      intro: true,
      title: tour.tabs['reports-tab'].title,
      body: tour.tabs['reports-tab'].body,
      prefer: 'below',
      when: hasStudents,
    },
    {
      // The id is what "already read" is recorded against and so never changes. What it
      // points at is the report picker: a report is its own thing now, with its own dates
      // and its own choice of what the cards show, rather than a grading period.
      id: 'report-card-period',
      view: 'reportCards',
      anchor: 'report-card-report',
      detail: true,
      title: tour.tabs['report-card-period'].title,
      body: tour.tabs['report-card-period'].body,
      prefer: 'right',
      when: hasStudents,
    },
    {
      id: 'report-cards',
      view: 'reportCards',
      anchor: 'report-card-students',
      title: tour.tabs['report-cards'].title,
      body: tour.tabs['report-cards'].body,
      prefer: 'right',
      when: hasStudents,
    },
    {
      id: 'finalize',
      view: 'reportCards',
      anchor: 'report-card-actions',
      title: tour.tabs.finalize.title,
      body: tour.tabs.finalize.body,
      prefer: 'below',
      when: hasStudents,
    },
    {
      id: 'report-card-body',
      view: 'reportCards',
      anchor: 'report-card-body',
      detail: true,
      title: tour.tabs['report-card-body'].title,
      body: tour.tabs['report-card-body'].body,
      prefer: 'left',
      when: hasStudents,
    },

    // Settings, which is not a tab in the strip but is a screen of its own, reached from
    // its own button in the same bar. That button is what opens it here, and the blocks
    // below are in the order the page stacks them.
    {
      id: 'settings',
      view: 'settings',
      anchor: 'settings-button',
      intro: true,
      title: tour.tabs.settings.title,
      body: tour.tabs.settings.body,
      prefer: 'below',
    },
    {
      id: 'settings-tour',
      view: 'settings',
      anchor: 'settings-tour',
      detail: true,
      title: tour.tabs['settings-tour'].title,
      body: tour.tabs['settings-tour'].body,
      prefer: 'below',
      when: isOwnGradebook,
    },
    {
      id: 'settings-copies',
      view: 'settings',
      anchor: 'settings-copies',
      detail: true,
      title: tour.tabs['settings-copies'].title,
      body: tour.tabs['settings-copies'].body,
      prefer: 'below',
      when: isOwnGradebook,
    },
    {
      id: 'settings-backups',
      view: 'settings',
      anchor: 'settings-backups',
      detail: true,
      title: tour.tabs['settings-backups'].title,
      body: tour.tabs['settings-backups'].body,
      prefer: 'above',
      when: isOwnGradebook,
    },
    {
      id: 'settings-restore',
      view: 'settings',
      anchor: 'settings-restore',
      detail: true,
      title: tour.tabs['settings-restore'].title,
      body: tour.tabs['settings-restore'].body,
      prefer: 'above',
      when: isOwnGradebook,
    },

    {
      id: 'finish',
      view: null,
      anchor: null,
      title: tour.tabs.finish.title,
      body: tour.tabs.finish.body,
    },
  ],
}

export const tours: readonly Tour[] = [tabsTour]

export function tourById(id: string): Tour | undefined {
  return tours.find((t) => t.id === id)
}
