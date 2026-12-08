import { common } from './common'
import { count, list, present } from './format'

// The two kinds a behavior can be, written out rather than imported for the reason
// settings.ts gives about the places a copy is kept: copy depends on nothing, and a union
// this small is cheaper to repeat than an edge from the catalog to the domain.
type BehaviorKind = 'interfering' | 'desired'

// The two kinds of thing a record can be, in the middle of a sentence rather than at the
// start of one. Kept as their own table rather than lowercased at the call site, because
// a locale that capitalises differently cannot be served by toLowerCase.
const kindLower: Record<BehaviorKind, string> = { interfering: 'interfering', desired: 'desired' }

// The initials down the grid's column headers. These belong with the weekday names in
// dates.ts and are here only because the behaviors grid is the one thing that says them;
// the second Sunday-first array is the price of that.
const weekdayInitials = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// What happened, and when: the term at a glance, the log read before a meeting, and the
// day panel a record is actually written in.
//
// The grid and the list are the same records twice, so the words that name a record are
// shared between them and the ones that describe a layout are not.
export const behaviors = {
  // The button that opens today's panel, the name a screen reader gives the layout
  // switch, and the tab's own help. The last two are said on other tabs as well and are
  // repeated here rather than shared, because src/copy/common.ts holds only words that
  // have been agreed as one idea everywhere.
  record: 'Record behavior',
  showAs: 'Show behaviors as',

  // Taking a record back out. The behavior is named because a teacher pressing this on a
  // busy day has several rows in front of them and needs to know which one went.
  removed: (name: string) => `Removed ${name}`,

  // The two kinds, named. The color alone says nothing to anyone who cannot see it, and
  // nothing to anyone meeting the tab for the first time, so the key spells both out.
  kind: {
    interfering: 'Interfering',
    desired: 'Desired',
  },
  kindLower,

  grid: {
    // The row's total, beside the name and sticky with it. What it counts is the grading
    // period on show rather than the year, which the grid's own period filter already
    // says, so the column needs no word of its own for it.
    total: 'Total',

    weekdayInitial: (index: number) => weekdayInitials[index] ?? '',

    // The accessible name of one cell in the grid: the student, the day, and the count of
    // each kind recorded that day. A cell with no records says "no records". Read by a
    // screen reader only.
    cell: (name: string, date: string, interfering: number, desired: number) => {
      const parts = present([
        interfering > 0 ? `${String(interfering)} ${kindLower.interfering}` : undefined,
        desired > 0 ? `${String(desired)} ${kindLower.desired}` : undefined,
      ])
      if (parts.length === 0) return `${name}, ${date}, no records`
      return `${name}, ${date}, ${list(parts)}`
    },
  },

  log: {
    label: 'Behavior records',

    // How often a behavior was recorded, for a report card that tallies rather than lists
    // the log. A parent reading a card wants "four times", not four dated lines.
    timesRecorded: (n: number) => count(n, { one: 'time', other: 'times' }),

    // The name shown on a row of the log whose student is no longer in the gradebook.
    departed: 'Former student',

    // The time column on a record that has none. A dash rather than nothing, so the column
    // reads as a column a teacher left blank instead of one the app forgot to fill.
    noTime: '--',

    // Between two behaviors on one row. Not the list() above, which builds a sentence: a
    // row puts a colored dot before each name, so the parts cannot be joined as text.
    betweenNames: ', ',

    // The details that follow the behavior's name on a row. The separator leads rather
    // than joins because either part can be absent, and it is part of what the row says
    // rather than something the markup adds around it.
    // Takes a length already written out rather than a count of minutes, the way every
    // duration in the app now does. See formatDuration.
    lasted: (howLong: string) => ` · ${howLong}`,

    // Both take every name at once rather than being said once per name, so a record with
    // two of either says the word once. The word is the one the form and Setup use,
    // Antecedent and Consequence, and not "before" and "after".
    withAntecedents: (names: readonly string[]) =>
      ` · ${names.length === 1 ? common.antecedent : common.antecedents}: ${list(names)}`,
    withConsequences: (names: readonly string[]) =>
      ` · ${names.length === 1 ? common.consequence : common.consequences}: ${list(names)}`,

    // Which record a row's edit and remove buttons act on. Two names, because the log
    // runs across every child in the class and the behavior alone would not say whose.
    recordFor: (behavior: string, student: string) => `${behavior} for ${student}`,

    // The log with no records in it, in the list layout.
    empty: {
      title: 'No records yet',
    },
  },

  panel: {
    // The panel is one of two screens at a time: a child's day, which is read, and one
    // record, which is written.
    //
    // The name of the list on the day screen: the records down for this child on this day.
    recorded: 'Already recorded',
    // The day screen with nothing on it, which is what is left when its last record is
    // removed.
    nothing: 'Nothing recorded on this day.',
    // The day screen's button for a new record on a day that already has some. A day with
    // none says addTitle instead.
    another: 'Record another',
    // Under the record screen's heading: who the record is about and the day it is on,
    // which follow the two boxes below it as they are changed.
    about: (student: string, day: string) => `${student} · ${day}`,
    // The label beside how long a record lasted, on a row of the day screen. The other
    // labels on that row are the form's own: Time, Antecedents, Consequences, Note.
    lasted: 'Lasted',

    // The record screen's heading. One form adds a record and edits one, and the heading
    // says which. addTitle is the same words as `record`, the button that opens the panel.
    addTitle: 'Record behavior',
    editTitle: 'Edit record',
    // The second of a new record's two finishing buttons. Save closes the panel; this one
    // saves and leaves the panel open for the next record.
    addAndContinue: 'Save and record another',

    // The pickers say what to do rather than naming the field again, because the field
    // is already labeled beside them. Both offer adding, since a teacher meets a new
    // behavior in the middle of writing one up rather than before they start.
    chooseBehavior: 'Choose or add a behavior',
    chooseAntecedent: 'Choose or add an antecedent',
    chooseConsequence: 'Choose or add a consequence',

    // The student picker and the date field at the top of the record screen. Both belong
    // to the record, so changing either on a record that exists moves it.
    chooseStudent: 'Choose a student',
    date: 'Date',

    // What is on the record already, and the way to take one of them off again. The name
    // is repeated because a teacher may have several down and the control alone would not
    // say which it removes.
    remove: (name: string) => `Remove ${name}`,

    // "Lasted" rather than "Duration": it is what a teacher would say out loud, and the
    // unit is named because the box takes a bare number.
    time: 'Time',
    minutes: 'Lasted (minutes)',
    note: 'Note',
  },

  picker: {
    // A new behavior needs its kind before it can exist, so the one add row the shared
    // picker offers becomes two. The rest of what that control says is in common.picker,
    // since an antecedent, a consequence and a contact method say it too.
    asKind: (kind: BehaviorKind) => `as ${kindLower[kind]}`,
  },

  empty: {
    noStudents: {
      title: common.empty.noStudents,
      body: common.empty.noStudentsBody,
    },
    // The tab for a class with no grading periods. The body follows the title, which
    // names what "them" refers to.
    noGradingPeriods: {
      title: common.empty.noGradingPeriods,
      body: 'Add them in Setup.',
    },
  },
}
