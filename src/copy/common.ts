// The words the app says in more than one place.
//
// This file exists because they were retyped. "All" was written thirty-four times, "Grading
// period" sixteen, "Cancel" sixteen: not a shared decision each time, just the same word
// arrived at again, which is how one of them silently becomes something else.
//
// A word earns a place here by being the same idea in every use. A word that only looks
// the same belongs to its own area: "Score" as a column heading and "Score" as a verb are
// two entries, not one, and merging them would make a locale that distinguishes them
// impossible to write.
//
// See docs/copy.md for the vocabulary these follow: choose over pick, add as the verb and
// new as the adjective, edit over change, and delete, remove, clear and erase told apart
// by what actually happens.
export const common = {
  // What a filter says when it is not filtering.
  all: 'All',

  // What a filter says once several things are chosen: the number and the thing, "2
  // subjects". The forms go to `count`, which supplies the number.
  //
  // Lower case, because these land inside a phrase while the entries below are headings
  // and labels -- see docs/copy.md on the catalog offering both forms rather than the call
  // site transforming case. Shared rather than kept per tab because the same filter
  // appears on several: subject on Grades and on the Benchmarks list, student on Behaviors
  // and on Contacts.
  counted: {
    subjects: { one: 'subject', other: 'subjects' },
    standards: { one: 'standard', other: 'standards' },
    categories: { one: 'category', other: 'categories' },
    students: { one: 'student', other: 'students' },
    behaviors: { one: 'behavior', other: 'behaviors' },
    assignments: { one: 'assignment', other: 'assignments' },
    antecedents: { one: 'antecedent', other: 'antecedents' },
    consequences: { one: 'consequence', other: 'consequences' },
    contactMethods: { one: 'contact method', other: 'contact methods' },
    // Interfering and desired, on the behavior log and on the calendar both.
    kinds: { one: 'kind', other: 'kinds' },
  },

  // The things a gradebook is made of, as headings and as labels.
  student: 'Student',
  students: 'Students',
  subject: 'Subject',
  standard: 'Standard',
  standards: 'Standards',
  category: 'Category',
  // The label on the control that says which classes hold one piece of work. Plural and
  // in common, because the assignment panel, the benchmark panel and the session panel
  // all ask it.
  classes: 'Classes',
  assignment: 'Assignment',
  score: 'Score',
  comment: 'Comment',
  gradingPeriod: 'Grading period',

  // The date filter every data tab has, and the words it says.
  //
  // Here rather than in each tab's own table because every tab reads the same stored
  // filter, and one that said "All dates" on one screen and something else on the next
  // read as two different settings -- which is what happened when each tab assembled its
  // own grading-period dropdown.
  dates: 'Dates',
  allDates: 'All dates',
  customRange: 'Custom range',
  // The two halves of a custom range, as the boxes a teacher fills in. Either may be left
  // empty, which is what the two open-ended labels below are for.
  from: 'From',
  to: 'To',
  // A range with only one end set.
  since: (date: string) => `Since ${date}`,
  upTo: (date: string) => `Up to ${date}`,

  // How a list is ordered. Here because every data tab's sort control is the same one, and
  // a label that read "Sort by" on one tab and "Order" on the next would read as two
  // settings.
  sortBy: 'Sort by',

  behavior: 'Behavior',
  behaviors: 'Behaviors',
  benchmark: 'Benchmark',
  benchmarks: 'Benchmarks',
  antecedent: 'Antecedent',
  antecedents: 'Antecedents',
  consequence: 'Consequence',
  consequences: 'Consequences',
  contact: 'Contact',
  contacts: 'Contacts',
  // The label on the contact method field in the contact panel and on the contact method
  // filter over the contact log.
  contactMethod: 'Contact method',
  // What the tab is called, and what Setup's row for it is called with it. Not "Schedule":
  // a schedule is the timetable a class keeps -- its blocks, its rotation, the minutes it
  // meets for -- and arranging one is a small part of what this is for. What a teacher
  // opens it to do is read a day, a week or a month, holidays and term starts and what
  // happened included, which is a calendar. The word is left free for the timetable, which
  // is what the schema and the compute layer go on calling themselves.
  calendar: 'Calendar',
  // The columns a class keeps for itself. Shared because the tab, the Setup panel and the
  // tour stop all name it, and a tab called one thing in the bar and another in Setup reads
  // as two features.
  lists: 'Lists',
  records: 'Records',
  name: 'Name',
  kind: 'Kind',

  // How a log is ordered, as the options a teacher chooses between. Shared by the behavior
  // log and the contact log, which order the same three ways.
  log: {
    newest: 'Newest first',
    oldest: 'Oldest first',
  },

  // Nothing chosen, as an option a teacher can pick.
  none: 'None',

  // The buttons. Every dialog in the app draws from these, so a teacher meets the same
  // word for the same act wherever they are.
  add: 'Add',
  edit: 'Edit',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  choose: 'Choose',
  importAction: 'Import',
  // Putting what is on screen on paper. One word on every tab that offers it: the toolbar
  // already says which class, which span and which table are showing.
  print: 'Print',
  back: 'Back',
  next: 'Next',
  done: 'Done',

  // The four ways a thing stops being where it was, told apart by what happens to it.
  // docs/copy.md sets these out; the short forms are here and the sentences are in the
  // area that says them.
  delete: 'Delete',
  remove: 'Remove',
  clear: 'Clear',
  erase: 'Erase',

  // The same acts with the thing named, for a control that repeats down a list and needs
  // to say which row it belongs to.
  editThing: (what: string) => `Edit ${what}`,
  removeThing: (what: string) => `Remove ${what}`,
  deleteThing: (what: string) => `Delete ${what}`,

  // "3 of 40", a count against a total.
  ofTotal: (shown: string, total: string) => `${shown} of ${total}`,

  // The name of the help button in each tab's toolbar and on the Settings screen. It opens
  // the tour stop for that tab.
  whatThisTabIsFor: 'About this tab',
  // The button on an empty state that opens Setup.
  goToSetup: 'Go to Setup',

  // Taking back the last change. Offered on the toast that follows it, everywhere.
  undo: 'Undo',
  // Putting back a change that was taken back. Only ever reachable after an undo, so it
  // is never the first thing a teacher meets.
  redo: 'Redo',

  // What a control says when it is switched off because this is the free version.
  //
  // Shown to every teacher and working only for one who has bought it, so a teacher
  // learns the feature is there rather than never meeting it. Keeping a copy in Google
  // Drive is the one it is said beside: Google Classroom import was the other, until
  // getting a class in stopped being something to charge for.
  //
  // Names the feature rather than what it belongs to. "Part of the premium version" left
  // a teacher to work out that a version they do not have is why a button will not press;
  // this says it outright. See copy/license for the three words and the jobs they do.
  paidOnly: 'A premium feature.',

  // The shared controls in src/ui/components, which have no area of their own because
  // every area uses them. A word here is read in a dozen places at once, so this is the
  // part of the catalog where a change is felt furthest.
  colorLabel: 'Color',
  // The accessible name of the color wheel in the color picker, which sets a color outside
  // the swatches.
  pickAnyColor: 'Custom color',
  hexCode: 'Hex code',

  // The symbol picker: a subject or a behavior can carry an emoji, and this is how one
  // is found. Its button reads `choose` until a symbol is set.
  symbol: 'Symbol',
  search: 'Search',
  searchEmoji: 'Search emoji',
  // What a searchable list says when the typed text matches none of its options: the
  // symbol picker, the filter pickers, the name picker and the Lists tab.
  nothingMatches: 'No matches.',

  // The two shapes a tab can be read in.
  layout: {
    grid: 'Grid',
    list: 'List',
  },

  // The one control that both chooses from a list and adds to it. Shared, because three
  // fields in two tabs use it and a teacher should meet the same sentence in each.
  picker: {
    // What the list says when it has no options and the control can add one.
    typeToAdd: 'Type to add.',

    // The option that adds the typed text, which is repeated back in it. The button beside
    // the option reads `add`.
    addTyped: (typed: string) => `Add "${typed}"`,

    // On an assignment and on the Classroom import, where a category is chosen. The same
    // words the behavior and contact method pickers open with.
    chooseCategory: 'Choose or add a category',
  },

  // Something that can be dragged. The sentence names both ways of moving it, because the
  // drag handle is invisible to anyone working from the keyboard. There are two because
  // the keys differ: a column moves sideways, and being told to press up and down on one
  // is worse than being told nothing.
  moveRow: (name: string) => `Move ${name}. Drag it, or press the up and down arrows.`,
  moveColumn: (name: string) => `Move ${name}. Drag it, or press the left and right arrows.`,

  // The one row action that is not a plain verb on a thing.
  addStandardUnder: (what: string) => `Add a standard under ${what}`,

  // The empty states more than one tab shows.
  empty: {
    // The title and body of the empty state for a class with no students, shown on the
    // grid, Benchmarks, Behaviors and Contacts. The body names the screen where students
    // are added.
    noStudents: 'No students yet',
    noStudentsBody: 'Add them in Setup.',
    noGradingPeriods: 'No grading periods yet',
  },
}
